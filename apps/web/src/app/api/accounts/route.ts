import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@ai-workforce/db'
import { audit, dollarsCents, invoiceState, owingCents, recordsSession } from '../../../lib/records'

export const dynamic = 'force-dynamic'

/**
 * GET /api/accounts?show=owing|overdue|paid|all&search= — invoices with who owes what, plus totals
 * for the whole business (not just this page): owed, overdue, and paid in the last 30 days.
 */
export async function GET(request: NextRequest) {
  const s = await recordsSession(request)
  if (s instanceof NextResponse) return s
  const params = request.nextUrl.searchParams
  const show = params.get('show') ?? 'owing'
  const words = (params.get('search') ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 4)
  const now = new Date()
  const where = {
    tenantId: s.tenantId,
    ...(show === 'owing' ? { status: 'open' } : show === 'overdue' ? { status: 'open', dueAt: { lt: now } } : show === 'paid' ? { status: 'paid' } : {}),
    AND: words.map((w) => ({ OR: [{ number: { contains: w, mode: 'insensitive' as const } }, { description: { contains: w, mode: 'insensitive' as const } }, { client: { firstName: { contains: w, mode: 'insensitive' as const } } }, { client: { lastName: { contains: w, mode: 'insensitive' as const } } }] })),
  }
  const [invoices, open, paidRecently] = await Promise.all([
    prisma.clientInvoice.findMany({
      where,
      include: { client: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } } },
      orderBy: show === 'paid' || show === 'all' ? { issuedAt: 'desc' } : { dueAt: 'asc' },
      take: 100,
    }),
    prisma.clientInvoice.findMany({ where: { tenantId: s.tenantId, status: 'open' }, select: { amountCents: true, paidCents: true, status: true, dueAt: true } }),
    prisma.clientPayment.aggregate({ where: { tenantId: s.tenantId, paidAt: { gte: new Date(now.getTime() - 30 * 86_400_000) } }, _sum: { amountCents: true } }),
  ])
  const owing = open.reduce((sum, i) => sum + owingCents(i), 0)
  const overdue = open.filter((i) => i.dueAt < now).reduce((sum, i) => sum + owingCents(i), 0)
  return NextResponse.json({
    totals: { owing: dollarsCents(owing), overdue: dollarsCents(overdue), overdueCount: open.filter((i) => i.dueAt < now && owingCents(i) > 0).length, paidLast30Days: dollarsCents(paidRecently._sum.amountCents ?? 0) },
    data: invoices
      .map((i) => ({ ...i, amount: dollarsCents(i.amountCents), paid: dollarsCents(i.paidCents), fund: dollarsCents(i.fundCents), owing: dollarsCents(owingCents(i)), state: invoiceState(i, now.getTime()) }))
      .filter((i) => show !== 'owing' || i.owing > 0),
  })
}

const createSchema = z.object({
  clientId: z.string().min(1),
  description: z.string().trim().min(1, 'Say what it’s for').max(300),
  amount: z.number().positive('Enter an amount').max(1_000_000),
  fund: z.number().min(0).max(1_000_000).default(0),
  dueInDays: z.number().int().min(0).max(365).default(14),
})

/** POST /api/accounts — a new invoice. A health-fund amount paid on the spot is recorded as a payment. */
export async function POST(request: NextRequest) {
  const s = await recordsSession(request)
  if (s instanceof NextResponse) return s
  const parsed = createSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Check the details' }, { status: 400 })
  const d = parsed.data
  const client = await prisma.client.findFirst({ where: { id: d.clientId, tenantId: s.tenantId }, select: { id: true } })
  if (!client) return NextResponse.json({ error: 'Choose who it’s for' }, { status: 400 })
  const amountCents = Math.round(d.amount * 100)
  const fundCents = Math.min(amountCents, Math.round(d.fund * 100))
  const invoice = await prisma.$transaction(async (tx) => {
    // Numbers count up per business: INV-1001, INV-1002, ...
    const last = await tx.clientInvoice.findFirst({ where: { tenantId: s.tenantId, number: { startsWith: 'INV-' } }, orderBy: { createdAt: 'desc' }, select: { number: true } })
    const next = (Number(last?.number.replace(/\D/g, '')) || 1000) + 1
    const created = await tx.clientInvoice.create({
      data: { tenantId: s.tenantId, clientId: client.id, number: `INV-${next}`, description: d.description, amountCents, fundCents, paidCents: fundCents, status: fundCents >= amountCents ? 'paid' : 'open', dueAt: new Date(Date.now() + d.dueInDays * 86_400_000) },
    })
    if (fundCents > 0) await tx.clientPayment.create({ data: { tenantId: s.tenantId, invoiceId: created.id, amountCents: fundCents, method: 'health_fund', recordedById: s.userId } })
    return created
  })
  await audit(s, 'CLIENT_INVOICE_CREATED', 'ClientInvoice', invoice.id, { number: invoice.number, amountCents })
  return NextResponse.json(invoice, { status: 201 })
}
