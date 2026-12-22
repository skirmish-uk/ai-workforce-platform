/**
 * A small in-memory rate limiter (fixed windows), usable from the middleware and route handlers.
 * Counts live in this web process: right for the single web container the demo runs, and a
 * restart forgets them. With several web processes, move the counts to Redis.
 */
type Window = { count: number; resetAt: number }
const windows = new Map<string, Window>()
let lastSweep = 0

function sweep(now: number) {
  if (now - lastSweep < 60_000) return
  lastSweep = now
  for (const [key, w] of windows) if (w.resetAt <= now) windows.delete(key)
}

/**
 * Counts one hit against `key` and says whether it is within `limit` per `windowMs`; when not,
 * how many seconds until the window resets.
 */
export function hit(key: string, limit: number, windowMs: number): { ok: boolean; retryAfter: number } {
  const now = Date.now()
  sweep(now)
  const w = windows.get(key)
  if (!w || w.resetAt <= now) {
    windows.set(key, { count: 1, resetAt: now + windowMs })
    return { ok: true, retryAfter: 0 }
  }
  w.count++
  return { ok: w.count <= limit, retryAfter: Math.ceil((w.resetAt - now) / 1000) }
}

/** The caller's address as the proxy in front of the app reports it (no host ports: every request comes through it). */
export function clientAddress(headers: Headers): string {
  return headers.get('x-real-ip') || headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
}
