'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * A small stale-while-revalidate cache for the dashboard's GET requests, shared by every page in
 * the tab (it lives as long as the page does, so switching pages is instant after the first
 * visit). Cached data shows straight away and is refreshed in the background; identical requests
 * made at the same time share one fetch. Only successful JSON answers are kept. Nothing is
 * written to disk: signing out or reloading starts empty.
 */
type Entry = { data: unknown; at: number }
const cache = new Map<string, Entry>()
const inflight = new Map<string, Promise<unknown>>()
const listeners = new Map<string, Set<() => void>>()

/** Fetch errors keep the status, so a page can tell "not found" from "offline". */
export class FetchError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

export function peekCached<T>(url: string): T | undefined {
  return cache.get(url)?.data as T | undefined
}

export function storeCached(url: string, data: unknown): void {
  cache.set(url, { data, at: Date.now() })
  listeners.get(url)?.forEach((fn) => fn())
}

/** Fetches a URL (shared with any identical request already in flight) and caches the answer. */
export function fetchCached<T>(url: string): Promise<T> {
  const running = inflight.get(url)
  if (running) return running as Promise<T>
  const request = fetch(url)
    .then(async (res) => {
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new FetchError((body as { error?: string }).error ?? `Request failed (${res.status})`, res.status)
      storeCached(url, body)
      return body as T
    })
    .finally(() => inflight.delete(url))
  inflight.set(url, request)
  return request
}

/**
 * Marks cached answers as out of date after a change (e.g. an approval decided), and refreshes
 * any page showing them. `prefix` matches the start of the URL, so "/api/approvals" covers every
 * approvals query.
 */
export function invalidateCached(...prefixes: string[]): void {
  for (const url of Array.from(cache.keys())) {
    if (!prefixes.some((p) => url.startsWith(p))) continue
    cache.delete(url)
    listeners.get(url)?.forEach((fn) => fn())
  }
}

/**
 * Data for a page: `data` is the cached answer at once (if any) and the fresh one when it
 * arrives; `loading` is true only when there is nothing to show yet (show a skeleton then, not
 * when refreshing). `refreshMs` re-checks while the tab is visible.
 */
export function useCached<T>(url: string | null, opts: { refreshMs?: number } = {}) {
  const [data, setData] = useState<T | undefined>(() => (url ? peekCached<T>(url) : undefined))
  const [error, setError] = useState<FetchError | Error | null>(null)
  const urlRef = useRef(url)
  urlRef.current = url

  const reload = useCallback(async () => {
    const target = urlRef.current
    if (!target) return
    try {
      const fresh = await fetchCached<T>(target)
      if (urlRef.current === target) { setData(fresh); setError(null) }
    } catch (e) {
      if (urlRef.current === target) setError(e instanceof Error ? e : new Error('Could not load'))
    }
  }, [])

  useEffect(() => {
    if (!url) return
    setData(peekCached<T>(url))
    setError(null)
    void reload()
    // Another component refreshed or invalidated this URL: show the new answer (or fetch it).
    const onChange = () => {
      const cached = peekCached<T>(url)
      if (cached !== undefined) setData(cached)
      else void reload()
    }
    const set = listeners.get(url) ?? new Set()
    set.add(onChange)
    listeners.set(url, set)
    return () => { set.delete(onChange) }
  }, [url, reload])

  useEffect(() => {
    if (!url || !opts.refreshMs) return
    const tick = () => { if (document.visibilityState === 'visible') void reload() }
    const timer = setInterval(tick, opts.refreshMs)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick) }
  }, [url, opts.refreshMs, reload])

  return { data, error, loading: data === undefined && !error, reload }
}
