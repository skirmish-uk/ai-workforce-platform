import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@ai-workforce/db'
import { dollarsCents, owingCents, recordsSession } from '../../../lib/records'

export const dynamic = 'force-dynamic'

/**
 * GET /api/reports?month=YYYY-MM — one month in plain numbers: appointments, money in, invoiced,
 * what's still owed, new clients, and the AI team's calls and finished jobs. Months are calendar
 * months in UTC (close enough for a monthly summary).
 */
export async function GET(request: NextRequest) {
  const s = await recordsSession(request)
  if (s instanceof NextResponse) return s
  const asked = request.nextUrl.searchParams.get('month')
  const now = new Date()
  const [y, m] = asked && /^\d{4}-\d{2}$/.test(asked) ? asked.split('-').map(Number) : [now.getUTCFullYear(), now.getUTCMonth() + 1]
  const from = new Date(Date.UTC(y, m - 1, 1))
  const to = new Date(Date.UTC(y, m, 1))
  const tenantId = s.tenantId
  const inMonth = { gte: from, lt: to }
  const [appointments, payments, invoiced, open, newClients, calls, jobs, byMethod] = await Promise.all([
    prisma.clientAppointment.groupBy({ by: ['status'], where: { tenantId, startsAt: inMonth }, _count: true }),
    prisma.clientPayment.aggregate({ where: { tenantId, paidAt: inMonth }, _sum: { amountCents: true } }),
    prisma.clientInvoice.aggregate({ where: { tenantId, issuedAt: inMonth, status: { not: 'void' } }, _sum: { amountCents: true }, _count: true }),
    prisma.clientInvoice.findMany({ where: { tenantId, status: 'open' }, select: { amountCents: true, paidCents: true, status: true, dueAt: true } }),
    prisma.client.count({ where: { tenantId, createdAt: inMonth } }),
    // Calls answered, counted like Home's (one per call, from the turns the agent answered), not calls started.
    prisma.auditLog.findMany({ where: { tenantId, action: { startsWith: 'AGENT_RUN_' }, createdAt: inMonth, newData: { path: ['trigger'], equals: 'voice' } }, select: { entityId: true, newData: true } })
      .then((rows) => new Set(rows.map((r) => `${r.entityId}:${(r.newData as { conversationId?: string; runId?: string } | null)?.conversationId ?? (r.newData as { runId?: string } | null)?.runId}`)).size),
    prisma.auditLog.count({ where: { tenantId, action: 'AGENT_RUN_COMPLETED', createdAt: inMonth } }),
    prisma.clientPayment.groupBy({ by: ['method'], where: { tenantId, paidAt: inMonth }, _sum: { amountCents: true } }),
  ])
  const count = (status: string) => appointments.find((a) => a.status === status)?._count ?? 0
  return NextResponse.json({
    month: `${y}-${String(m).padStart(2, '0')}`,
    appointments: { total: appointments.reduce((sum, a) => sum + a._count, 0), completed: count('completed'), booked: count('booked'), cancelled: count('cancelled'), noShows: count('no_show') },
    money: {
      received: dollarsCents(payments._sum.amountCents ?? 0),
      invoiced: dollarsCents(invoiced._sum.amountCents ?? 0),
      invoices: invoiced._count,
      byMethod: byMethod.map((b) => ({ method: b.method, amount: dollarsCents(b._sum.amountCents ?? 0) })),
      owingNow: dollarsCents(open.reduce((sum, i) => sum + owingCents(i), 0)),
      overdueNow: dollarsCents(open.filter((i) => i.dueAt < now).reduce((sum, i) => sum + owingCents(i), 0)),
    },
    newClients,
    aiTeam: { calls, jobsDone: jobs },
  })
}
