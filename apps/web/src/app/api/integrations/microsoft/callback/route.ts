import { NextRequest } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@ai-workforce/auth'
import { prisma } from '@ai-workforce/db'
import { hasPermission, safeErrorMessage } from '@ai-workforce/domain'
import { MICROSOFT_SERVICES, exchangeMicrosoftCode, grantedMicrosoftServices, parseMicrosoftServices, verifyOAuthState } from '@ai-workforce/integrations'
import { storeOAuthConnection } from '@ai-workforce/tools'
import { UserRole } from '@prisma/client'
import { MICROSOFT_NONCE_COOKIE, backToIntegrations, microsoftRedirectUri } from '../shared'

export const dynamic = 'force-dynamic'

/** Microsoft's error codes on the redirect, as the reasons the integrations page explains. */
function reasonFor(error: string, description: string): string {
  if (error === 'access_denied') return /AADSTS65004|declined/i.test(description) ? 'cancelled' : 'consent_required'
  if (/AADSTS90094|AADSTS65001|admin/i.test(description)) return 'consent_required'
  if (/AADSTS50020|AADSTS500200|personal/i.test(description)) return 'wrong_account_type'
  if (/AADSTS50011/i.test(description)) return 'redirect_mismatch'
  return 'microsoft_error'
}

/**
 * GET /api/integrations/microsoft/callback?code=…&state=…
 * Microsoft sends the admin back here. Verifies the signed state against the signed-in user and
 * the nonce cookie, exchanges the code, and stores the tokens encrypted on the Outlook /
 * Outlook Calendar connections (leaving sandbox mode). Tokens never reach the browser or logs.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const done = (outcome: string, extra: Record<string, string> = {}) => {
    const response = backToIntegrations(outcome, extra)
    response.cookies.set(MICROSOFT_NONCE_COOKIE, '', { path: '/api/integrations/microsoft', maxAge: 0 })
    return response
  }

  const error = params.get('error')
  if (error) {
    const description = params.get('error_description') ?? ''
    console.warn(`Microsoft sign-in returned ${error}: ${description.split('\n')[0].slice(0, 200)}`)
    return done('error', { reason: reasonFor(error, description) })
  }

  const session = await getServerSession(authOptions)
  if (!session?.user) return done('error', { reason: 'signed_out' })

  const verified = verifyOAuthState(params.get('state'), process.env.NEXTAUTH_SECRET ?? '', request.cookies.get(MICROSOFT_NONCE_COOKIE)?.value)
  if (!verified.ok) return done('error', { reason: 'invalid_state' })
  const { payload } = verified
  // The flow must finish as the same person, in the same tenant, who started it.
  if (payload.userId !== session.user.id || payload.tenantId !== session.user.tenantId || !hasPermission(session.user.role as UserRole, 'integration:write')) {
    return done('error', { reason: 'invalid_state' })
  }

  const code = params.get('code')
  if (!code) return done('error', { reason: 'no_code' })
  const requested = parseMicrosoftServices(payload.services.join(','))

  let exchanged: Awaited<ReturnType<typeof exchangeMicrosoftCode>>
  try {
    exchanged = await exchangeMicrosoftCode(code, microsoftRedirectUri(), requested)
  } catch (err) {
    console.error('Microsoft code exchange failed:', safeErrorMessage(err))
    return done('error', { reason: 'exchange_failed' })
  }
  const { credentials, email } = exchanged
  // Without a refresh token the connection dies after an hour; don't store one that will silently break.
  if (!credentials.refresh_token) return done('error', { reason: 'no_refresh_token' })

  const { granted, missing } = grantedMicrosoftServices(credentials.scope, requested)
  if (!granted.length) return done('error', { reason: 'scopes_not_granted' })

  for (const service of granted) {
    const { integrationName, scopes } = MICROSOFT_SERVICES[service]
    const stored = await storeOAuthConnection({
      tenantId: payload.tenantId,
      name: integrationName,
      provider: 'microsoft',
      scopes,
      credentials: credentials as Record<string, unknown>,
      account: email,
      connectedByUserId: session.user.id,
    })
    await prisma.auditLog.create({
      data: {
        action: 'INTEGRATION_CONNECTED',
        entityType: 'Integration',
        entityId: stored.id,
        tenantId: payload.tenantId,
        userId: session.user.id,
        newData: { name: integrationName, provider: 'microsoft', account: email, scopes: [...scopes], created: stored.created },
      },
    })
  }

  return done('connected', { services: granted.join(','), ...(missing.length ? { missing: missing.join(',') } : {}) })
}
