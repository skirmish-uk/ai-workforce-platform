import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@ai-workforce/auth'
import { prisma } from '@ai-workforce/db'
import { hasPermission } from '@ai-workforce/domain'
import { MICROSOFT_SERVICES, microsoftOAuthConfigured, type MicrosoftService } from '@ai-workforce/integrations'
import { encryptionConfigured, isPlaceholderCredentials } from '@ai-workforce/tools'
import { switchMailboxTools } from '@ai-workforce/executor'
import { UserRole } from '@prisma/client'
import { tenantFor } from '../../../../lib/tenant'
import { microsoftRedirectUri } from './shared'

export const dynamic = 'force-dynamic'

/** GET /api/integrations/microsoft: whether "Connect Microsoft 365" can work here, each service's state, and which agents use it. */
export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!hasPermission(session.user.role as UserRole, 'integration:read')) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const tenantId = tenantFor(session, request)

  const names = Object.values(MICROSOFT_SERVICES).map((s) => s.integrationName)
  const rows = await prisma.integration.findMany({ where: { tenantId, name: { in: names } }, orderBy: { createdAt: 'asc' } })
  const services = (Object.keys(MICROSOFT_SERVICES) as MicrosoftService[]).map((service) => {
    const row = rows.find((r) => r.name === MICROSOFT_SERVICES[service].integrationName)
    const config = (row?.config ?? {}) as Record<string, unknown>
    const state = !row || !row.isActive ? 'not_connected' : config.sandbox === true ? 'sandbox' : isPlaceholderCredentials(row.credentials) ? 'not_connected' : 'connected'
    return { service, name: MICROSOFT_SERVICES[service].integrationName, state, account: state === 'connected' ? (config.connectedAccount as string | null) ?? null : null, connectedAt: state === 'connected' ? (config.connectedAt as string | null) ?? null : null }
  })
  // Agents that would move onto Microsoft 365 (they use Gmail, another mailbox or Google Calendar), and those already on it.
  const [toOutlook, toGmail] = await Promise.all([switchMailboxTools({ tenantId, to: 'outlook', apply: false }), switchMailboxTools({ tenantId, to: 'gmail', apply: false })])
  const onOutlook = toGmail.agents.filter((a) => a.tools.some((t) => t.startsWith('outlook')))
  return NextResponse.json({
    data: {
      configured: microsoftOAuthConfigured(),
      encryption: encryptionConfigured(),
      canManage: hasPermission(session.user.role as UserRole, 'integration:write'),
      redirectUri: microsoftRedirectUri(),
      services,
      agents: {
        elsewhere: toOutlook.agents.map((a) => ({ name: a.name, skipped: a.skipped ?? null })),
        onOutlook: onOutlook.map((a) => ({ name: a.name })),
      },
    },
  })
}
