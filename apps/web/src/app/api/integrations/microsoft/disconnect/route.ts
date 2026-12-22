import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@ai-workforce/auth'
import { prisma } from '@ai-workforce/db'
import { hasPermission } from '@ai-workforce/domain'
import { MICROSOFT_SERVICES, parseMicrosoftServices } from '@ai-workforce/integrations'
import { removeOAuthConnection } from '@ai-workforce/tools'
import { UserRole } from '@prisma/client'

export const dynamic = 'force-dynamic'

/**
 * POST /api/integrations/microsoft/disconnect  { "services": "mail,calendar" }
 * Clears the stored tokens and deactivates the connections. Microsoft has no way for an app to
 * give up a user's grant by itself, so the page says where to remove the app's access
 * (myapps.microsoft.com, or Enterprise applications in Entra for the whole organisation).
 */
export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!hasPermission(session.user.role as UserRole, 'integration:write')) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = (await request.json().catch(() => ({}))) as { services?: string }
  const services = parseMicrosoftServices(body.services)
  const tenantId = session.user.tenantId
  const results: Array<{ service: string; removed: boolean }> = []
  for (const service of services) {
    const name = MICROSOFT_SERVICES[service].integrationName
    const { removed } = await removeOAuthConnection(tenantId, name)
    results.push({ service, removed })
    if (removed) {
      await prisma.auditLog.create({
        data: { action: 'INTEGRATION_DISCONNECTED', entityType: 'Integration', entityId: name, tenantId, userId: session.user.id, newData: { name, provider: 'microsoft', revoked: false } },
      })
    }
  }
  return NextResponse.json({ data: results })
}
