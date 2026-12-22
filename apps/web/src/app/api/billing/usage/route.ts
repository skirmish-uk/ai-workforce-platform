import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@ai-workforce/auth'
import { getTenantEntitlements } from '@ai-workforce/billing'

export const dynamic = 'force-dynamic'

/** What the business uses against its plan's limits (the same counts that refuse a new agent past the limit). -1 = unlimited. */
const ITEMS = [
  ['maxAgents', 'AI team members'],
  ['maxSkills', 'Playbooks'],
  ['maxKnowledgeDocuments', 'Documents'],
  ['maxWorkflows', 'Workflows'],
  ['maxIntegrations', 'Connections'],
  ['maxTeamMembers', 'Staff logins'],
] as const

export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const entitlements = await getTenantEntitlements(session.user.tenantId)
  if (!entitlements) return NextResponse.json({ data: null })
  const limits = entitlements.limits as unknown as Record<string, number>
  const usage = entitlements.currentUsage as unknown as Record<string, number>
  return NextResponse.json({
    data: {
      plan: entitlements.plan.name,
      items: ITEMS.map(([key, label]) => ({ key, label, used: usage[key] ?? 0, limit: limits[key] ?? -1 })),
    },
  })
}
