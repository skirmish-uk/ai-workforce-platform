import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@ai-workforce/db'
import { clientTerms, recordsSession } from '../../../lib/records'

export const dynamic = 'force-dynamic'

/** GET /api/records — what the business calls its clients, and counts for the menu. */
export async function GET(request: NextRequest) {
  const s = await recordsSession(request)
  if (s instanceof NextResponse) return s
  const [terms, overdue, tenant] = await Promise.all([
    clientTerms(s.tenantId),
    prisma.clientInvoice.count({ where: { tenantId: s.tenantId, status: 'open', dueAt: { lt: new Date() } } }),
    prisma.tenant.findUnique({ where: { id: s.tenantId }, select: { settings: true } }),
  ])
  // Dates and times on the records pages are shown in the business's own time zone.
  const timeZone = ((tenant?.settings ?? {}) as { timeZone?: string }).timeZone || 'UTC'
  return NextResponse.json({ terms, overdueInvoices: overdue, isManager: s.isManager, timeZone })
}
