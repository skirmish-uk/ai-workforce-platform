import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@ai-workforce/db'
import { recordsSession } from '../../../lib/records'

export const dynamic = 'force-dynamic'

/** Midnight at the start of a day in a time zone, as a Date (UTC instant). */
function startOfDay(timeZone: string, at: Date, addDays = 0): Date {
  const local = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
  const [y, m, d] = local.split('-').map(Number)
  const guess = new Date(Date.UTC(y, m - 1, d + addDays))
  const offset = new Intl.DateTimeFormat('en-AU', { timeZone, timeZoneName: 'longOffset' }).formatToParts(guess).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT'
  const match = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(offset)
  const minutes = match ? (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3] ?? 0)) : 0
  return new Date(guess.getTime() - minutes * 60_000)
}

/**
 * GET /api/appointments?day=today|tomorrow|upcoming — that day's appointments (or the next six) in the business's time zone,
 * earliest first, with who they're for (Home's "Today" list).
 */
export async function GET(request: NextRequest) {
  const s = await recordsSession(request)
  if (s instanceof NextResponse) return s
  const tenant = await prisma.tenant.findUnique({ where: { id: s.tenantId }, select: { settings: true } })
  const timeZone = ((tenant?.settings ?? {}) as { timeZone?: string }).timeZone || 'UTC'
  const day = request.nextUrl.searchParams.get('day')
  const now = new Date()
  // "upcoming": the next appointments from now on, whatever the day (Home's "Coming up").
  const window = day === 'upcoming'
    ? { gte: now }
    : { gte: startOfDay(timeZone, now, day === 'tomorrow' ? 1 : 0), lt: startOfDay(timeZone, now, day === 'tomorrow' ? 2 : 1) }
  const appointments = await prisma.clientAppointment.findMany({
    where: { tenantId: s.tenantId, startsAt: window, status: day === 'upcoming' ? 'booked' : { not: 'cancelled' } },
    orderBy: { startsAt: 'asc' },
    include: { client: { select: { id: true, firstName: true, lastName: true, phone: true } } },
    take: day === 'upcoming' ? 6 : 50,
  })
  return NextResponse.json({ timeZone, data: appointments })
}
