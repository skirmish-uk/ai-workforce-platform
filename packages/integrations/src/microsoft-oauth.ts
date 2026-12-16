import type { OAuthCredentials } from './base'

/**
 * "Connect Microsoft 365": one Microsoft sign-in for Outlook email and calendar, through
 * Microsoft Graph. The web routes (apps/web/src/app/api/integrations/microsoft/*) call these;
 * nothing here depends on Next.js. Full write-up: docs/MICROSOFT_CONNECT.md.
 *
 * Each service maps to the Integration row its adapter's tools look up by name
 * (packages/tools getIntegrationForAdapter): "Outlook" for outlook__* and "Outlook Calendar" for
 * outlook-calendar__*. The signed OAuth state and nonce are the same as Connect Google's
 * (createOAuthState / verifyOAuthState in ./google-oauth).
 *
 * Tokens: an access token lasts about an hour; the refresh token is used to get a new one when
 * needed (graphRequest below) and Microsoft hands out a new refresh token each time, which the
 * tool executor stores (MicrosoftGraphAdapter.updatedCredentials).
 */

type Env = Record<string, string | undefined>

export const OUTLOOK_INTEGRATION_NAME = 'Outlook'
export const OUTLOOK_CALENDAR_INTEGRATION_NAME = 'Outlook Calendar'

export const MICROSOFT_SERVICES = {
  mail: { integrationName: OUTLOOK_INTEGRATION_NAME, scopes: ['Mail.ReadWrite', 'Mail.Send'] },
  calendar: { integrationName: OUTLOOK_CALENDAR_INTEGRATION_NAME, scopes: ['Calendars.ReadWrite'] },
} as const
export type MicrosoftService = keyof typeof MICROSOFT_SERVICES

/** A refresh token (offline_access), and who signed in (User.Read, openid). */
const BASE_SCOPES = ['offline_access', 'openid', 'profile', 'email', 'User.Read']

export const GRAPH_BASE = 'https://graph.microsoft.com/v1.0'

export function parseMicrosoftServices(value: string | null | undefined): MicrosoftService[] {
  const wanted = (value ?? 'mail,calendar').split(',').map((s) => s.trim()).filter(Boolean)
  return Array.from(new Set(wanted.filter((s): s is MicrosoftService => s in MICROSOFT_SERVICES)))
}

export function microsoftOAuthConfigured(env: Env = process.env): boolean {
  return Boolean(env.MICROSOFT_CLIENT_ID?.trim() && env.MICROSOFT_CLIENT_SECRET?.trim())
}

/**
 * Which Microsoft accounts can sign in: "organizations" (any work or school account, the
 * default), "common" (also personal Outlook.com accounts, if the app registration allows them),
 * or one directory's tenant id.
 */
function authority(env: Env): string {
  const tenant = env.MICROSOFT_TENANT_ID?.trim() || 'organizations'
  if (!/^[A-Za-z0-9.-]+$/.test(tenant)) throw new Error('MICROSOFT_TENANT_ID must be "organizations", "common" or a tenant id')
  return `https://login.microsoftonline.com/${tenant}/oauth2/v2.0`
}

function requestedScopes(services: MicrosoftService[]): string[] {
  return Array.from(new Set([...BASE_SCOPES, ...services.flatMap((s) => MICROSOFT_SERVICES[s].scopes)]))
}

export function microsoftConnectUrl(redirectUri: string, state: string, services: MicrosoftService[], env: Env = process.env): string {
  const url = new URL(`${authority(env)}/authorize`)
  url.searchParams.set('client_id', env.MICROSOFT_CLIENT_ID ?? '')
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('redirect_uri', redirectUri)
  url.searchParams.set('response_mode', 'query')
  url.searchParams.set('scope', requestedScopes(services).join(' '))
  url.searchParams.set('state', state)
  // Always show the account picker, so connecting a different mailbox is possible.
  url.searchParams.set('prompt', 'select_account')
  return url.toString()
}

/** "https://graph.microsoft.com/Mail.Send" and "mail.send" are the same scope. */
const normaliseScope = (s: string) => s.replace(/^https:\/\/graph\.microsoft\.com\//i, '').toLowerCase()

/** Which of the requested services were granted (an admin can consent to fewer permissions). */
export function grantedMicrosoftServices(grantedScope: string | undefined, requested: MicrosoftService[]): { granted: MicrosoftService[]; missing: MicrosoftService[] } {
  const scopes = new Set((grantedScope ?? '').split(/\s+/).filter(Boolean).map(normaliseScope))
  const granted = requested.filter((s) => MICROSOFT_SERVICES[s].scopes.every((scope) => scopes.has(normaliseScope(scope))))
  return { granted, missing: requested.filter((s) => !granted.includes(s)) }
}

export class MicrosoftAuthError extends Error {
  constructor(message: string, readonly code: string) {
    super(message)
    this.name = 'MicrosoftAuthError'
  }
}

interface TokenResponse {
  access_token?: string
  refresh_token?: string
  expires_in?: number
  scope?: string
  token_type?: string
  error?: string
  error_description?: string
}

async function tokenRequest(params: Record<string, string>, env: Env): Promise<OAuthCredentials> {
  if (!microsoftOAuthConfigured(env)) throw new MicrosoftAuthError('Microsoft sign-in isn\'t set up on this server (MICROSOFT_CLIENT_ID / MICROSOFT_CLIENT_SECRET).', 'not_configured')
  const res = await fetch(`${authority(env)}/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.MICROSOFT_CLIENT_ID!.trim(), client_secret: env.MICROSOFT_CLIENT_SECRET!.trim(), ...params }),
    signal: AbortSignal.timeout(15_000),
  })
  const body = (await res.json().catch(() => ({}))) as TokenResponse
  if (!res.ok || !body.access_token) {
    // invalid_grant: the refresh token expired, was revoked, or the user's password changed.
    const code = body.error ?? `http_${res.status}`
    const detail = (body.error_description ?? '').split('\r\n')[0].slice(0, 200)
    throw new MicrosoftAuthError(
      code === 'invalid_grant' ? 'The Microsoft 365 connection has expired or was revoked. Reconnect it on the Integrations page.' : `Microsoft sign-in failed (${code}${detail ? `: ${detail}` : ''}).`,
      code
    )
  }
  return {
    access_token: body.access_token,
    refresh_token: body.refresh_token ?? params.refresh_token,
    expires_at: Date.now() + (body.expires_in ?? 3600) * 1000,
    token_type: body.token_type,
    scope: body.scope,
  }
}

export async function exchangeMicrosoftCode(code: string, redirectUri: string, services: MicrosoftService[], env: Env = process.env): Promise<{ credentials: OAuthCredentials; email: string | null }> {
  const credentials = await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, scope: requestedScopes(services).join(' ') }, env)
  // Who signed in, and proof that Graph accepts the token.
  let email: string | null = null
  try {
    const res = await fetch(`${GRAPH_BASE}/me?$select=mail,userPrincipalName`, { headers: { authorization: `Bearer ${credentials.access_token}` }, signal: AbortSignal.timeout(15_000) })
    if (res.ok) {
      const me = (await res.json()) as { mail?: string | null; userPrincipalName?: string | null }
      email = me.mail || me.userPrincipalName || null
    }
  } catch {
    // The account name is only shown on the page; the connection works without it.
  }
  return { credentials, email }
}

export async function refreshMicrosoftToken(refreshToken: string, env: Env = process.env): Promise<OAuthCredentials> {
  return tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken }, env)
}

// ------------------------------------------------------------------------------ access tokens

/**
 * Fresh credentials per refresh token, shared by every call in this process: an access token
 * is reused until a minute before it expires, and two calls that need a new one at the same
 * time share one refresh. Keyed by the refresh token the stored connection holds, so a stored
 * connection finds the newer tokens until the executor saves them.
 */
const fresh = new Map<string, { credentials?: OAuthCredentials; pending?: Promise<OAuthCredentials> }>()
const MAX_CACHED = 500
const EARLY_REFRESH_MS = 60_000

function remember(key: string, credentials: OAuthCredentials): void {
  if (fresh.size >= MAX_CACHED) fresh.delete(fresh.keys().next().value as string)
  fresh.set(key, { credentials })
}

function storedCredentials(credentials: Record<string, unknown>): OAuthCredentials {
  return {
    ...credentials,
    access_token: typeof credentials.access_token === 'string' ? credentials.access_token : '',
    refresh_token: typeof credentials.refresh_token === 'string' ? credentials.refresh_token : undefined,
    expires_at: typeof credentials.expires_at === 'number' ? credentials.expires_at : undefined,
  }
}

/** A usable access token for these stored credentials, refreshing it when it has expired (or `force`). */
export async function microsoftAccessToken(credentials: Record<string, unknown>, options: { force?: boolean; env?: Env } = {}): Promise<string> {
  const stored = storedCredentials(credentials)
  const key = stored.refresh_token
  const entry = key ? fresh.get(key) : undefined
  const current = entry?.credentials ?? stored
  if (!options.force && current.access_token && (current.expires_at ?? 0) > Date.now() + EARLY_REFRESH_MS) return current.access_token
  if (!key) throw new MicrosoftAuthError('The Microsoft 365 connection has no refresh token. Reconnect it on the Integrations page.', 'no_refresh_token')
  if (entry?.pending) return (await entry.pending).access_token

  const refreshFrom = current.refresh_token ?? key
  const pending = refreshMicrosoftToken(refreshFrom, options.env).then((next) => {
    const merged: OAuthCredentials = { ...stored, ...next, refresh_token: next.refresh_token ?? refreshFrom }
    remember(key, merged)
    if (merged.refresh_token && merged.refresh_token !== key) remember(merged.refresh_token, merged)
    return merged
  })
  fresh.set(key, { credentials: entry?.credentials, pending })
  try {
    return (await pending).access_token
  } catch (error) {
    fresh.delete(key)
    throw error
  }
}

/** Newer credentials than the stored ones, if this process refreshed them (for the executor to save). */
export function newerMicrosoftCredentials(credentials: Record<string, unknown>): Record<string, unknown> | null {
  const stored = storedCredentials(credentials)
  const latest = stored.refresh_token ? fresh.get(stored.refresh_token)?.credentials : undefined
  if (!latest || (latest.access_token === stored.access_token && latest.refresh_token === stored.refresh_token)) return null
  return { ...credentials, ...latest }
}

/** For tests. */
export function clearMicrosoftTokenCache(): void {
  fresh.clear()
}

// ------------------------------------------------------------------------------ Graph requests

export class MicrosoftGraphError extends Error {
  constructor(message: string, readonly status: number, readonly code: string) {
    super(message)
    this.name = 'MicrosoftGraphError'
  }
}

export interface GraphRequest {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  query?: Record<string, string | number | undefined>
  body?: unknown
  /** Extra Prefer values, e.g. 'outlook.body-content-type="text"'. */
  prefer?: string[]
}

const MAX_RETRY_WAIT_MS = 5_000

function friendlyGraphError(status: number, code: string, message: string): MicrosoftGraphError {
  const text =
    status === 404 || code === 'ErrorItemNotFound' ? `Not found in Microsoft 365 (it may have been moved or deleted). ${message}`
    : status === 403 || code === 'ErrorAccessDenied' ? `Microsoft 365 refused access (${message}). The connection may be missing a permission: reconnect it on the Integrations page, or ask your Microsoft 365 admin to approve the app.`
    : status === 429 ? 'Microsoft 365 is limiting requests right now. Try again in a minute.'
    : `Microsoft 365 error ${status}${code ? ` (${code})` : ''}: ${message}`
  return new MicrosoftGraphError(text.slice(0, 600), status, code)
}

/**
 * One Microsoft Graph call as the connected account. Ids are requested as immutable ids, so an
 * email keeps its id when it is moved to another folder. A rejected token is refreshed and the
 * call retried once; throttling is retried once after the time Graph asks for (up to 5 s).
 */
export async function graphRequest<T = Record<string, unknown>>(credentials: Record<string, unknown>, path: string, req: GraphRequest = {}, env: Env = process.env): Promise<T> {
  const url = new URL(path.startsWith('https://') ? path : `${GRAPH_BASE}${path}`)
  if (url.origin !== 'https://graph.microsoft.com') throw new Error('Only Microsoft Graph URLs are allowed')
  for (const [k, v] of Object.entries(req.query ?? {})) if (v !== undefined && v !== '') url.searchParams.set(k, String(v))
  const prefer = ['IdType="ImmutableId"', ...(req.prefer ?? [])].join(', ')

  let forceRefresh = false
  for (let attempt = 0; attempt < 3; attempt++) {
    const token = await microsoftAccessToken(credentials, { force: forceRefresh, env })
    const res = await fetch(url, {
      method: req.method ?? 'GET',
      headers: { authorization: `Bearer ${token}`, prefer, ...(req.body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: req.body !== undefined ? JSON.stringify(req.body) : undefined,
      signal: AbortSignal.timeout(20_000),
    })
    if (res.ok) {
      if (res.status === 202 || res.status === 204) return {} as T
      const text = await res.text()
      return (text ? JSON.parse(text) : {}) as T
    }
    const body = (await res.json().catch(() => ({}))) as { error?: { code?: string; message?: string } }
    const code = body.error?.code ?? ''
    if (res.status === 401 && !forceRefresh) {
      forceRefresh = true
      continue
    }
    if ((res.status === 429 || res.status === 503) && attempt === 0) {
      const wait = Math.min(MAX_RETRY_WAIT_MS, Math.max(500, Number(res.headers.get('retry-after') ?? 1) * 1000))
      await new Promise((r) => setTimeout(r, wait))
      continue
    }
    throw friendlyGraphError(res.status, code, body.error?.message ?? res.statusText)
  }
  throw new MicrosoftGraphError('Microsoft 365 kept refusing the request.', 0, 'retries_exhausted')
}
