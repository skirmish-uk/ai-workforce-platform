'use client'

import { useEffect, useState } from 'react'
import { CheckCircle, ExternalLink, Unplug } from 'lucide-react'
import { Button, Badge } from '@ai-workforce/ui'

/**
 * "Connect HubSpot" (docs/HUBSPOT_CONNECT.md): paste a private app's access token; the platform
 * checks it with HubSpot and stores it encrypted. The HubSpot tools then work on the real portal.
 */
interface HubSpotStatus { connected: boolean; sandbox: boolean; account: string | null; connectedAt: string | null }

const field = 'w-full px-4 py-2.5 border border-neutral-300 dark:border-neutral-600 rounded-2xl bg-white dark:bg-neutral-800 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500 font-mono'

export function HubSpotCard({ onChanged }: { onChanged?: () => void }) {
  const [status, setStatus] = useState<HubSpotStatus | null>(null)
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null)

  const load = async () => {
    const res = await fetch('/api/integrations/hubspot').catch(() => null)
    if (res?.ok) setStatus((await res.json()).data)
  }
  useEffect(() => { void load() }, [])

  const connect = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setMessage(null)
    try {
      const res = await fetch('/api/integrations/hubspot', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) { setMessage({ tone: 'bad', text: body.error ?? 'Could not connect' }); return }
      setToken('')
      setMessage({ tone: 'ok', text: `Connected to ${body.data.account}. Agents with HubSpot tools now work on it; every change still follows their approvals.` })
      await load()
      onChanged?.()
    } finally {
      setBusy(false)
    }
  }

  const disconnect = async () => {
    if (!window.confirm('Disconnect HubSpot? Agents will stop reaching it until it is connected again. (To revoke the token itself, delete the private app in HubSpot.)')) return
    setBusy(true)
    try {
      await fetch('/api/integrations/hubspot', { method: 'DELETE' })
      setMessage({ tone: 'ok', text: 'HubSpot disconnected. The token was deleted here; delete the private app in HubSpot to revoke it there too.' })
      await load()
      onChanged?.()
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="hubspot-title" className="bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800 p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-orange-100 dark:bg-orange-900/30 text-lg font-bold text-orange-600" aria-hidden="true">H</span>
          <div>
            <h2 id="hubspot-title" className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">HubSpot CRM</h2>
            <p className="text-sm text-neutral-600 dark:text-neutral-400">Contacts, companies and deals, for businesses that keep their customers in HubSpot.</p>
          </div>
        </div>
        {status && (status.connected ? <Badge variant="success">Connected</Badge> : status.sandbox ? <Badge variant="info">Sample data</Badge> : <Badge variant="default">Not connected</Badge>)}
      </div>

      {message && <p role={message.tone === 'bad' ? 'alert' : 'status'} className={`rounded-2xl px-4 py-3 text-sm ${message.tone === 'ok' ? 'bg-green-50 text-green-900 dark:bg-green-900/20 dark:text-green-200' : 'bg-red-50 text-red-800 dark:bg-red-900/20 dark:text-red-200'}`}>{message.text}</p>}

      {status?.connected ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm text-neutral-700 dark:text-neutral-300"><CheckCircle className="w-4 h-4 text-green-600" aria-hidden="true" />{status.account}{status.connectedAt ? ` · since ${new Date(status.connectedAt).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}</p>
          <Button variant="outline" onClick={disconnect} isLoading={busy}><Unplug className="w-4 h-4 mr-2" />Disconnect</Button>
        </div>
      ) : (
        <form onSubmit={connect} className="space-y-3">
          <ol className="list-decimal pl-5 space-y-1 text-sm text-neutral-700 dark:text-neutral-300">
            <li>In HubSpot: <span className="font-medium">Settings → Integrations → Private apps → Create a private app</span>.</li>
            <li>On its Scopes tab, tick CRM <span className="font-medium">contacts, companies and deals</span> (read and write).</li>
            <li>Create it, open the <span className="font-medium">Auth</span> tab, copy the access token and paste it here.</li>
          </ol>
          <label htmlFor="hubspot-token" className="sr-only">HubSpot private app access token</label>
          <input id="hubspot-token" type="password" autoComplete="off" spellCheck={false} value={token} onChange={(e) => setToken(e.target.value)} placeholder="pat-na1-…" className={field} />
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" isLoading={busy} disabled={token.trim().length < 10}>Check and connect</Button>
            <a href="https://developers.hubspot.com/docs/api/private-apps" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-primary-700 dark:text-primary-300 hover:underline">How private apps work<ExternalLink className="w-3.5 h-3.5" aria-hidden="true" /></a>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">The token is checked with HubSpot, stored encrypted, and never shown again.{status?.sandbox ? ' Until you connect, agents use sample HubSpot data (nothing real is changed).' : ''}</p>
        </form>
      )}
    </section>
  )
}
