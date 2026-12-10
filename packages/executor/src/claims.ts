import { prisma } from '@ai-workforce/db'
import { IDEMPOTENCY_WINDOW_MS } from './safety'

/**
 * Atomic claims for non-idempotent tool calls (ToolCallClaim). Before such a call runs, its run
 * claims the call's idempotency key; the database's unique index means only one claim succeeds,
 * so two runs racing on the identical call can't both send the email. The audit-log check that
 * came before this (findPriorToolExecution) could: both looked, found nothing, both executed.
 *
 * - A claim older than the idempotency window (24 h) can be taken again, as before.
 * - A failed call releases its claim (status "failed"), so it may be retried.
 * - A claim left "running" longer than STALE_RUNNING_MS (the process died mid-call) counts as an
 *   unknown outcome: a person checks before it is repeated, like a timeout.
 */
export const STALE_RUNNING_MS = 10 * 60_000

export type ClaimResult =
  | { claimed: true; id: string }
  | { claimed: false; state: 'running' | 'done' | 'unknown'; runId: string | null; at: Date }

const isUniqueViolation = (e: unknown) => (e as { code?: string })?.code === 'P2002'

export async function claimToolCall(tenantId: string, idempotencyKey: string, runId: string | undefined, now = new Date()): Promise<ClaimResult> {
  try {
    const row = await prisma.toolCallClaim.create({ data: { tenantId, idempotencyKey, runId: runId ?? null, claimedAt: now } })
    return { claimed: true, id: row.id }
  } catch (error) {
    if (!isUniqueViolation(error)) throw error
  }
  const existing = await prisma.toolCallClaim.findUnique({ where: { tenantId_idempotencyKey: { tenantId, idempotencyKey } } })
  if (!existing) return claimToolCall(tenantId, idempotencyKey, runId, now) // released meanwhile: try once more
  const expired = now.getTime() - existing.claimedAt.getTime() >= IDEMPOTENCY_WINDOW_MS
  if (existing.status === 'failed' || expired) {
    // Take it over only if nobody else did first: the update matches the row as it was read.
    const taken = await prisma.toolCallClaim.updateMany({
      where: { id: existing.id, status: existing.status, claimedAt: existing.claimedAt },
      data: { status: 'running', runId: runId ?? null, claimedAt: now },
    })
    if (taken.count === 1) return { claimed: true, id: existing.id }
    const now2 = await prisma.toolCallClaim.findUnique({ where: { id: existing.id } })
    return { claimed: false, state: now2?.status === 'done' ? 'done' : now2?.status === 'unknown' ? 'unknown' : 'running', runId: now2?.runId ?? null, at: now2?.claimedAt ?? now }
  }
  if (existing.status === 'running' && now.getTime() - existing.updatedAt.getTime() > STALE_RUNNING_MS) {
    return { claimed: false, state: 'unknown', runId: existing.runId, at: existing.claimedAt }
  }
  return { claimed: false, state: existing.status === 'done' ? 'done' : existing.status === 'unknown' ? 'unknown' : 'running', runId: existing.runId, at: existing.claimedAt }
}

export async function settleToolCall(id: string, status: 'done' | 'failed' | 'unknown'): Promise<void> {
  await prisma.toolCallClaim.update({ where: { id }, data: { status } }).catch(() => undefined)
}
