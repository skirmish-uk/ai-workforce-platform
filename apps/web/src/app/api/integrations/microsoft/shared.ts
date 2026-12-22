import { NextResponse } from 'next/server'

/** Cookie holding the nonce that the signed OAuth state must match (set on connect, cleared on callback). */
export const MICROSOFT_NONCE_COOKIE = 'microsoft_oauth_nonce'

/**
 * Where Microsoft sends the user back. Must be listed exactly as a "Web" redirect URI on the
 * app registration in Microsoft Entra (docs/MICROSOFT_CONNECT.md).
 */
export function microsoftRedirectUri(): string {
  if (process.env.MICROSOFT_REDIRECT_URI?.trim()) return process.env.MICROSOFT_REDIRECT_URI.trim()
  return `${(process.env.NEXTAUTH_URL ?? 'http://localhost:3000').replace(/\/$/, '')}/api/integrations/microsoft/callback`
}

/** Back to the integrations page with an outcome the page explains (?microsoft=connected, ?microsoft=error&reason=…). */
export function backToIntegrations(outcome: string, extra: Record<string, string> = {}): NextResponse {
  const base = (process.env.NEXTAUTH_URL ?? 'http://localhost:3000').replace(/\/$/, '')
  const url = new URL('/dashboard/integrations', base)
  url.searchParams.set('microsoft', outcome)
  for (const [k, v] of Object.entries(extra)) url.searchParams.set(k, v)
  return NextResponse.redirect(url)
}
