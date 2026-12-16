import { headers } from 'next/headers'

/**
 * Fetches this app's own API from a server component, as the person viewing the page: their
 * cookies (sign-in session and site password) go along. The operator console's pages fetched
 * without them, got "Unauthorized" and showed empty lists (found 10 Dec).
 */
export async function internalApi(path: string, init: RequestInit = {}): Promise<Response> {
  const cookie = (await headers()).get('cookie') ?? ''
  const base = process.env.INTERNAL_APP_URL || `http://127.0.0.1:${process.env.PORT || 3000}`
  return fetch(`${base}${path}`, { cache: 'no-store', ...init, headers: { ...(init.headers as Record<string, string> | undefined), cookie } })
}
