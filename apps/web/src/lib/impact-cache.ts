/**
 * A short-lived server cache for GET /api/impact: the numbers come from aggregating the audit
 * trail, and every open dashboard asks for them (Home, and the menu's "waiting for you" count
 * every 30 s). Answers are kept for 15 s per business and period, identical requests made
 * meanwhile share one computation, and deciding an approval or a handed-over request clears it so
 * counts never lag behind a decision. In-memory, per web process.
 */
const TTL_MS = 15_000
const store = new Map<string, { at: number; value: Promise<unknown> }>()

export function cachedImpact<T>(key: string, compute: () => Promise<T>): Promise<T> {
  const now = Date.now()
  const hit = store.get(key)
  if (hit && now - hit.at < TTL_MS) return hit.value as Promise<T>
  for (const [k, v] of store) if (now - v.at >= TTL_MS) store.delete(k)
  const value = compute()
  store.set(key, { at: now, value })
  // A failed computation is never served from the cache.
  value.catch(() => { if (store.get(key)?.value === value) store.delete(key) })
  return value
}

export function clearImpactCache(): void {
  store.clear()
}
