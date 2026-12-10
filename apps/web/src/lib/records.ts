import { NextResponse, type NextRequest } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@ai-workforce/auth'
import { prisma } from '@ai-workforce/db'
import { tenantFor } from './tenant'

/**
 * Shared by the practice-records API routes (patients, accounts, reports): who's asking, which
 * business, and what the business calls the people it serves. Every member of the business's team
 * (practice managers and reception) can see and work with the records; only practice managers
 * manage staff (the users API). docs/PRACTICE_RECORDS.md.
 */
export type RecordsSession = { userId: string; role: string; tenantId: string; isManager: boolean }

const TEAM_ROLES = ['CUSTOMER_ADMIN', 'CUSTOMER_STAFF', 'PLATFORM_ADMIN', 'PLATFORM_OPERATOR']

export async function recordsSession(request: NextRequest): Promise<RecordsSession | NextResponse> {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!TEAM_ROLES.includes(session.user.role)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  return {
    userId: session.user.id,
    role: session.user.role,
    tenantId: tenantFor(session, request),
    isManager: session.user.role !== 'CUSTOMER_STAFF',
  }
}

/** "patient"/"patients" for a clinic; "client"/"clients" unless the business says otherwise. */
export async function clientTerms(tenantId: string): Promise<{ one: string; many: string }> {
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { settings: true } })
  const terms = ((tenant?.settings ?? {}) as { terms?: { client?: string; clients?: string } }).terms
  const one = terms?.client?.trim() || 'client'
  return { one, many: terms?.clients?.trim() || `${one}s` }
}

/** What's still owed on an invoice, in cents (open invoices only). */
export function owingCents(i: { amountCents: number; paidCents: number; status: string }): number {
  return i.status === 'open' ? Math.max(0, i.amountCents - i.paidCents) : 0
}

export function invoiceState(i: { amountCents: number; paidCents: number; status: string; dueAt: Date }, now = Date.now()): 'paid' | 'overdue' | 'open' | 'void' {
  if (i.status === 'void') return 'void'
  if (i.status === 'paid' || owingCents(i) === 0) return 'paid'
  return i.dueAt.getTime() < now ? 'overdue' : 'open'
}

/** "$1,234.50" from cents. */
export function dollarsCents(cents: number): number {
  return Math.round(cents) / 100
}

export function audit(s: RecordsSession, action: string, entityType: string, entityId: string, newData: Record<string, unknown>) {
  return prisma.auditLog.create({ data: { action, entityType, entityId, tenantId: s.tenantId, userId: s.userId, newData: newData as never } })
}
