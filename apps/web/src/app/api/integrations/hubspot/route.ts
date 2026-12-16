import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@ai-workforce/auth'
import { prisma } from '@ai-workforce/db'
import { hasPermission } from '@ai-workforce/domain'
import { removeOAuthConnection, storeOAuthConnection } from '@ai-workforce/tools'
import { UserRole } from '@prisma/client'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

/** The connection the HubSpot tools (hubspot-crm__*) look up. */
const NAME = 'HubSpot CRM'
const HUBSPOT = 'https://api.hubapi.com'
const SCOPES = ['crm.objects.contacts.read', 'crm.objects.contacts.write', 'crm.objects.companies.read', 'crm.objects.companies.write', 'crm.objects.deals.read', 'crm.objects.deals.write']

/**
 * Connect HubSpot with a private app's access token (HubSpot → Settings → Integrations → Private
 * apps). docs/HUBSPOT_CONNECT.md.
 *   GET    status: connected or not, sandbox, which portal, when.
 *   POST   { token }: checks it against HubSpot (which portal; can it read contacts?), then stores
 *          it encrypted on the "HubSpot CRM" connection, which leaves sandbox mode. Never echoed.
 *   DELETE clears the token (the app itself is deleted in HubSpot).
 */
async function guard(write: boolean) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  if (!hasPermission(session.user.role as UserRole, write ? 'integration:write' : 'integration:read')) return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
  return { session }
}

export async function GET() {
  const { session, error } = await guard(false)
  if (error) return error
  const row = await prisma.integration.findFirst({ where: { tenantId: session.user.tenantId, name: NAME }, orderBy: { createdAt: 'asc' } })
  const config = (row?.config ?? {}) as { sandbox?: boolean; connectedAccount?: string | null; connectedAt?: string }
  return NextResponse.json({
    data: {
      connected: Boolean(row?.isActive && !config.sandbox && config.connectedAccount),
      sandbox: Boolean(row?.isActive && config.sandbox),
      account: config.connectedAccount ?? null,
      connectedAt: config.connectedAt ?? null,
    },
  })
}

const tokenSchema = z.object({ token: z.string().trim().min(10, 'Paste the access token').max(300) })

/** What HubSpot said about a token: the portal it belongs to, or why it can't be used. */
async function checkToken(token: string): Promise<{ portal: string } | { error: string }> {
  const headers = { authorization: `Bearer ${token}` }
  const signal = AbortSignal.timeout(10_000)
  const account = await fetch(`${HUBSPOT}/account-info/v3/details`, { headers, signal }).catch(() => null)
  if (!account) return { error: 'HubSpot didn’t answer. Try again in a minute.' }
  if (account.status === 401) return { error: 'HubSpot didn’t accept that token. Copy it again from the private app (Auth tab) and paste the whole thing.' }
  if (!account.ok) return { error: `HubSpot refused the check (${account.status}).` }
  const details = (await account.json().catch(() => ({}))) as { portalId?: number; uiDomain?: string; accountType?: string }
  // The agents need contacts at least: a token without that scope connects but every call fails.
  const contacts = await fetch(`${HUBSPOT}/crm/v3/objects/contacts?limit=1`, { headers, signal: AbortSignal.timeout(10_000) }).catch(() => null)
  if (contacts && contacts.status === 403) return { error: 'The token works, but the private app can’t read contacts. In HubSpot, give it the CRM contacts, companies and deals scopes (read and write), then paste the token again.' }
  if (!contacts?.ok) return { error: 'The token works, but reading contacts failed. Check the private app’s scopes.' }
  return { portal: `HubSpot portal ${details.portalId ?? 'unknown'}${details.accountType ? ` (${details.accountType.toLowerCase().replace(/_/g, ' ')})` : ''}` }
}

export async function POST(request: NextRequest) {
  const { session, error } = await guard(true)
  if (error) return error
  const parsed = tokenSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Paste the access token' }, { status: 400 })
  const tenantId = session.user.tenantId
  // Ten tries an hour per business: each one calls HubSpot.
  const recent = await prisma.auditLog.count({ where: { tenantId, action: 'HUBSPOT_CONNECT_ATTEMPT', createdAt: { gte: new Date(Date.now() - 3_600_000) } } })
  if (recent >= 10) return NextResponse.json({ error: 'Ten connection attempts in the last hour. Wait a little and try again.' }, { status: 429 })
  const checked = await checkToken(parsed.data.token)
  await prisma.auditLog.create({ data: { action: 'HUBSPOT_CONNECT_ATTEMPT', entityType: 'Integration', entityId: NAME, tenantId, userId: session.user.id, newData: { ok: !('error' in checked) } } })
  if ('error' in checked) return NextResponse.json({ error: checked.error }, { status: 400 })
  await storeOAuthConnection({ tenantId, name: NAME, provider: 'hubspot', scopes: SCOPES, credentials: { access_token: parsed.data.token, token_type: 'private_app' }, account: checked.portal, connectedByUserId: session.user.id })
  await prisma.auditLog.create({ data: { action: 'INTEGRATION_CONNECTED', entityType: 'Integration', entityId: NAME, tenantId, userId: session.user.id, newData: { name: NAME, provider: 'hubspot', account: checked.portal, method: 'private_app' } } })
  return NextResponse.json({ data: { connected: true, account: checked.portal } })
}

export async function DELETE() {
  const { session, error } = await guard(true)
  if (error) return error
  const tenantId = session.user.tenantId
  const { removed } = await removeOAuthConnection(tenantId, NAME)
  if (removed) await prisma.auditLog.create({ data: { action: 'INTEGRATION_DISCONNECTED', entityType: 'Integration', entityId: NAME, tenantId, userId: session.user.id, newData: { name: NAME, provider: 'hubspot' } } })
  return NextResponse.json({ data: { removed } })
}
