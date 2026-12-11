import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@ai-workforce/db'
import { audit, owingCents, recordsSession } from '../../../../../lib/records'

const paymentSchema = z.object({
  amount: z.number().positive('Enter an amount').max(1_000_000),
  method: z.enum(['card', 'cash', 'bank_transfer', 'health_fund']).default('card'),
})

/** POST /api/accounts/[id]/payments — record money received against an invoice (never more than is owed). */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const s = await recordsSession(request)
  if (s instanceof NextResponse) return s
  const { id } = await params
  const parsed = paymentSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Check the amount' }, { status: 400 })
  const cents = Math.round(parsed.data.amount * 100)
  const result = await prisma.$transaction(async (tx) => {
    const invoice = await tx.clientInvoice.findFirst({ where: { id, tenantId: s.tenantId } })
    if (!invoice) return { error: 'Not found', status: 404 } as const
    const due = owingCents(invoice)
    if (due === 0) return { error: 'This invoice is already paid.', status: 400 } as const
    if (cents > due) return { error: `That's more than is owed ($${(due / 100).toFixed(2)}).`, status: 400 } as const
    await tx.clientPayment.create({ data: { tenantId: s.tenantId, invoiceId: invoice.id, amountCents: cents, method: parsed.data.method, recordedById: s.userId } })
    const paidCents = invoice.paidCents + cents
    return { invoice: await tx.clientInvoice.update({ where: { id: invoice.id }, data: { paidCents, status: paidCents >= invoice.amountCents ? 'paid' : 'open' } }) } as const
  })
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: result.status })
  await audit(s, 'CLIENT_PAYMENT_RECORDED', 'ClientInvoice', id, { amountCents: cents, method: parsed.data.method })
  return NextResponse.json(result.invoice, { status: 201 })
}
