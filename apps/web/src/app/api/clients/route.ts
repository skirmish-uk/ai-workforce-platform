import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@ai-workforce/db'
import { audit, dollarsCents, owingCents, recordsSession } from '../../../lib/records'

export const dynamic = 'force-dynamic'

/** GET /api/clients?search=&status=&page= — the business's clients (patients), with what each owes. */
export async function GET(request: NextRequest) {
  const s = await recordsSession(request)
  if (s instanceof NextResponse) return s
  const params = request.nextUrl.searchParams
  const page = Math.max(1, Number(params.get('page')) || 1)
  const pageSize = 25
  const words = (params.get('search') ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 4)
  const status = params.get('status')
  const where = {
    tenantId: s.tenantId,
    ...(status && ['lead', 'active', 'inactive'].includes(status) ? { status } : {}),
    AND: words.map((w) => ({ OR: [{ firstName: { contains: w, mode: 'insensitive' as const } }, { lastName: { contains: w, mode: 'insensitive' as const } }, { email: { contains: w, mode: 'insensitive' as const } }, { phone: { contains: w } }] })),
  }
  const [clients, total] = await Promise.all([
    prisma.client.findMany({
      where,
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        invoices: { where: { status: 'open' }, select: { amountCents: true, paidCents: true, status: true, dueAt: true } },
        appointments: { where: { startsAt: { gte: new Date() }, status: 'booked' }, orderBy: { startsAt: 'asc' }, take: 1, select: { startsAt: true, kind: true } },
      },
    }),
    prisma.client.count({ where }),
  ])
  const now = Date.now()
  return NextResponse.json({
    data: clients.map(({ invoices, appointments, ...c }) => ({
      ...c,
      owing: dollarsCents(invoices.reduce((sum, i) => sum + owingCents(i), 0)),
      overdue: invoices.some((i) => owingCents(i) > 0 && i.dueAt.getTime() < now),
      nextAppointment: appointments[0] ?? null,
    })),
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  })
}

const createSchema = z.object({
  firstName: z.string().trim().min(1, 'Add a first name').max(100),
  lastName: z.string().trim().min(1, 'Add a last name').max(100),
  email: z.string().trim().email('That email address doesn’t look right').max(200).optional().or(z.literal('')),
  phone: z.string().trim().max(40).optional(),
  fund: z.string().trim().max(100).optional(),
  summary: z.string().trim().max(2000).optional(),
  status: z.enum(['lead', 'active', 'inactive']).default('active'),
})

/** POST /api/clients — add someone. */
export async function POST(request: NextRequest) {
  const s = await recordsSession(request)
  if (s instanceof NextResponse) return s
  const parsed = createSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Check the details' }, { status: 400 })
  const d = parsed.data
  if (d.email) {
    const existing = await prisma.client.findFirst({ where: { tenantId: s.tenantId, email: { equals: d.email, mode: 'insensitive' } }, select: { id: true, firstName: true, lastName: true } })
    if (existing) return NextResponse.json({ error: `${existing.firstName} ${existing.lastName} already has that email address.`, existingId: existing.id }, { status: 409 })
  }
  const client = await prisma.client.create({
    data: { tenantId: s.tenantId, firstName: d.firstName, lastName: d.lastName, email: d.email || null, phone: d.phone || null, fund: d.fund || null, summary: d.summary || null, status: d.status },
  })
  await audit(s, 'CLIENT_CREATED', 'Client', client.id, { name: `${client.firstName} ${client.lastName}` })
  return NextResponse.json(client, { status: 201 })
}
