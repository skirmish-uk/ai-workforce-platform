import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@ai-workforce/auth'
import { hasPermission } from '@ai-workforce/domain'
import { OAUTH_STATE_TTL_MS, createOAuthState, microsoftConnectUrl, microsoftOAuthConfigured, newOAuthNonce, parseMicrosoftServices } from '@ai-workforce/integrations'
import { encryptionConfigured } from '@ai-workforce/tools'
import { UserRole } from '@prisma/client'
import { MICROSOFT_NONCE_COOKIE, backToIntegrations, microsoftRedirectUri } from '../shared'

export const dynamic = 'force-dynamic'

/**
 * GET /api/integrations/microsoft/connect?services=mail,calendar
 * Starts "Connect Microsoft 365": sends the admin to Microsoft's sign-in with a signed state.
 */
export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.redirect(new URL('/auth/signin', request.url))
  if (!hasPermission(session.user.role as UserRole, 'integration:write')) return backToIntegrations('error', { reason: 'forbidden' })
  if (!microsoftOAuthConfigured()) return backToIntegrations('not_configured')
  // Tokens are only ever stored encrypted; refuse before sending anyone to Microsoft.
  if (!encryptionConfigured()) return backToIntegrations('error', { reason: 'no_encryption_key' })

  const services = parseMicrosoftServices(request.nextUrl.searchParams.get('services'))
  if (!services.length) return backToIntegrations('error', { reason: 'no_services' })

  const nonce = newOAuthNonce()
  const state = createOAuthState(
    { tenantId: session.user.tenantId, userId: session.user.id, services, nonce, exp: Date.now() + OAUTH_STATE_TTL_MS },
    process.env.NEXTAUTH_SECRET ?? ''
  )
  const response = NextResponse.redirect(microsoftConnectUrl(microsoftRedirectUri(), state, services))
  const https = (request.headers.get('x-forwarded-proto') ?? request.nextUrl.protocol).startsWith('https')
  response.cookies.set(MICROSOFT_NONCE_COOKIE, nonce, {
    httpOnly: true,
    sameSite: 'lax', // sent on Microsoft's top-level redirect back to us
    secure: https,
    path: '/api/integrations/microsoft',
    maxAge: OAUTH_STATE_TTL_MS / 1000,
  })
  return response
}
