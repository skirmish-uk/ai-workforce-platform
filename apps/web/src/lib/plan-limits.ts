import { NextResponse } from 'next/server'
import { planLimitMessage, type MeasurableResource } from '@ai-workforce/billing'

/**
 * Refuses adding something the business's plan has no room for (403 with a plain sentence), or
 * returns null to carry on. Platform staff aren't limited (they set businesses up).
 */
export async function enforcePlanLimit(role: string, tenantId: string, resource: MeasurableResource, quantity = 1): Promise<NextResponse | null> {
  if (role === 'PLATFORM_ADMIN' || role === 'PLATFORM_OPERATOR') return null
  const message = await planLimitMessage(tenantId, resource, quantity).catch(() => null)
  return message ? NextResponse.json({ error: message, limit: resource }, { status: 403 }) : null
}
