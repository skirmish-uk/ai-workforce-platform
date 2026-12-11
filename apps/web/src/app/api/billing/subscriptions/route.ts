import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@ai-workforce/auth'
import { prisma } from '@ai-workforce/db'
import { hasPermission, canAccessTenant, UserRole } from '@ai-workforce/billing'
import { getPlanById, getPlanByTier, PlanTier, createSubscription, getSubscriptionByTenant, cancelSubscription, resumeSubscription, changePlan, SubscriptionStatus, BillingInterval, createSubscriptionSchema } from '@ai-workforce/billing'

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const tenantId = session.user.tenantId
    const userRole = session.user.role as UserRole

    if (!canAccessTenant(userRole, session.user.tenantId, tenantId)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const subscription = await getSubscriptionByTenant(tenantId)
    if (!subscription) {
      return NextResponse.json({ subscription: null })
    }

    // The shape the billing page reads (it never showed a subscription before 11 Dec): the plan
    // as an object (stored as "growth" or "plan_growth"), status and interval in lower case.
    const plan =
      (await getPlanById(subscription.plan)) ??
      (await getPlanById(`plan_${subscription.plan}`)) ??
      (await getPlanByTier(String(subscription.planTier).toLowerCase() as PlanTier))
    return NextResponse.json({
      subscription: {
        ...subscription,
        planId: plan?.id ?? subscription.plan,
        planTier: String(subscription.planTier).toLowerCase(),
        status: String(subscription.status).toLowerCase(),
        interval: String(subscription.interval).toLowerCase(),
        plan,
      },
    })
  } catch (error) {
    console.error('Error fetching subscription:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const userRole = session.user.role as UserRole
    const tenantId = session.user.tenantId

    if (!canAccessTenant(userRole, session.user.tenantId, tenantId)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const body = await request.json()
    const validated = {
      tenantId,
      planId: body.planId,
      interval: body.interval,
      paymentMethodId: body.paymentMethodId,
      trialDays: body.trialDays,
    }

    const subscription = await createSubscription(validated)
    return NextResponse.json(subscription, { status: 201 })
  } catch (error) {
    console.error('Error creating subscription:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}