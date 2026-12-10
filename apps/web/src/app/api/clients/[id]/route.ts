import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@ai-workforce/db'
import { audit, dollarsCents, invoiceState, owingCents, recordsSession } from '../../../../lib/records'

export const dynamic = 'force-dynamic'

/** What agents did for this client: their practice-records tool calls naming them (newest first). */
async function agentActivity(tenantId: string, clientId: string) {
  const rows = await prisma.auditLog.findMany({
    where: { tenantId, action: { in: ['AGENT_TOOL_CALL', 'AGENT_TOOL_CALL_SIMULATED'] }, newData: { path: ['input', 'clientId'], equals: clientId } },
    orderBy: { createdAt: 'desc' },
    take: 20,
    select: { createdAt: true, entityId: true, newData: true },
  })
  const agents = await prisma.agent.findMany({ where: { id: { in: Array.from(new Set(rows.map((r) => r.entityId).filter((x): x is string => Boolean(x)))) } }, select: { id: true, name: true } })
  const names = new Map(agents.map((a) => [a.id, a.name]))
  return rows.map((r) => ({ at: r.createdAt, agentId: r.entityId, agentName: names.get(r.entityId ?? '') ?? 'An agent', tool: String((r.newData as { tool?: string } | null)?.tool ?? '').replace(/^practice-records__/, '') }))
}

/** GET /api/clients/[id] — one client's record: details, appointments, account, notes, what the AI team did. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const s = await recordsSession(request)
  if (s instanceof NextResponse) return s
  const { id } = await params
  const client = await prisma.client.findFirst({
    where: { id, tenantId: s.tenantId },
    include: {
      appointments: { orderBy: { startsAt: 'desc' }, take: 30 },
      invoices: { orderBy: { issuedAt: 'desc' }, include: { payments: { orderBy: { paidAt: 'desc' } } } },
      notes: { orderBy: { createdAt: 'desc' }, take: 50 },
    },
  })
  if (!client) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const [users, agents, activity] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: client.notes.map((n) => n.userId).filter((x): x is string => Boolean(x)) } }, select: { id: true, name: true, email: true } }),
    prisma.agent.findMany({ where: { tenantId: s.tenantId, id: { in: client.notes.map((n) => n.agentId).filter((x): x is string => Boolean(x)) } }, select: { id: true, name: true } }),
    agentActivity(s.tenantId, client.id),
  ])
  const userName = new Map(users.map((u) => [u.id, u.name || u.email]))
  const agentName = new Map(agents.map((a) => [a.id, a.name]))
  const now = Date.now()
  return NextResponse.json({
    ...client,
    owing: dollarsCents(client.invoices.reduce((sum, i) => sum + owingCents(i), 0)),
    invoices: client.invoices.map((i) => ({ ...i, owing: dollarsCents(owingCents(i)), state: invoiceState(i, now) })),
    notes: client.notes.map((n) => ({ ...n, author: n.agentId ? agentName.get(n.agentId) ?? 'An agent' : n.userId ? userName.get(n.userId) ?? 'Staff' : 'Staff', byAgent: Boolean(n.agentId) })),
    activity,
  })
}

const updateSchema = z.object({
  firstName: z.string().trim().min(1).max(100).optional(),
  lastName: z.string().trim().min(1).max(100).optional(),
  email: z.string().trim().email('That email address doesn’t look right').max(200).nullable().optional().or(z.literal('')),
  phone: z.string().trim().max(40).nullable().optional(),
  fund: z.string().trim().max(100).nullable().optional(),
  summary: z.string().trim().max(2000).nullable().optional(),
  status: z.enum(['lead', 'active', 'inactive']).optional(),
  nextDueAt: z.string().nullable().optional(),
})

/** PUT /api/clients/[id] — edit details. */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const s = await recordsSession(request)
  if (s instanceof NextResponse) return s
  const { id } = await params
  const found = await prisma.client.findFirst({ where: { id, tenantId: s.tenantId }, select: { id: true } })
  if (!found) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const parsed = updateSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Check the details' }, { status: 400 })
  const d = parsed.data
  const nextDue = d.nextDueAt === undefined ? undefined : d.nextDueAt ? new Date(`${d.nextDueAt.slice(0, 10)}T00:00:00Z`) : null
  if (nextDue && Number.isNaN(nextDue.getTime())) return NextResponse.json({ error: 'Check the date' }, { status: 400 })
  const client = await prisma.client.update({
    where: { id: found.id },
    data: {
      ...(d.firstName !== undefined ? { firstName: d.firstName } : {}),
      ...(d.lastName !== undefined ? { lastName: d.lastName } : {}),
      ...(d.email !== undefined ? { email: d.email || null } : {}),
      ...(d.phone !== undefined ? { phone: d.phone || null } : {}),
      ...(d.fund !== undefined ? { fund: d.fund || null } : {}),
      ...(d.summary !== undefined ? { summary: d.summary || null } : {}),
      ...(d.status !== undefined ? { status: d.status } : {}),
      ...(nextDue !== undefined ? { nextDueAt: nextDue } : {}),
    },
  })
  await audit(s, 'CLIENT_UPDATED', 'Client', client.id, { fields: Object.keys(d) })
  return NextResponse.json(client)
}

/**
 * DELETE /api/clients/[id] — remove someone completely: their details, appointments, notes,
 * invoices and payments. Practice managers only. If they still owe money it asks first
 * (?confirm=owing). The audit row keeps who removed whom and when, not their details.
 */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const s = await recordsSession(request)
  if (s instanceof NextResponse) return s
  if (!s.isManager) return NextResponse.json({ error: 'Only a practice manager can remove someone.' }, { status: 403 })
  const { id } = await params
  const client = await prisma.client.findFirst({ where: { id, tenantId: s.tenantId }, include: { invoices: { select: { amountCents: true, paidCents: true, status: true } } } })
  if (!client) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const owing = client.invoices.reduce((sum, i) => sum + owingCents(i), 0)
  if (owing > 0 && request.nextUrl.searchParams.get('confirm') !== 'owing') {
    return NextResponse.json({ error: `${client.firstName} still owes $${(owing / 100).toFixed(2)}. Remove them anyway?`, owing: dollarsCents(owing), needsConfirm: true }, { status: 409 })
  }
  await prisma.client.delete({ where: { id: client.id } })
  await audit(s, 'CLIENT_REMOVED', 'Client', client.id, { invoices: client.invoices.length, owingCents: owing })
  return NextResponse.json({ removed: true })
}
