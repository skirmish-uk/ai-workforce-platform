'use client'

import { useEffect, useState } from 'react'
import { Unplug, CheckCircle, AlertCircle, ArrowRightLeft } from 'lucide-react'
import { Button, Badge } from '@ai-workforce/ui'

/** "Connect Microsoft 365" (docs/MICROSOFT_CONNECT.md): Outlook email and calendar, then move the agents onto them. */

interface MicrosoftStatus {
  configured: boolean
  encryption: boolean
  canManage: boolean
  redirectUri: string
  services: Array<{ service: 'mail' | 'calendar'; name: string; state: 'connected' | 'sandbox' | 'not_connected'; account: string | null; connectedAt: string | null }>
  agents: { elsewhere: Array<{ name: string; skipped: string | null }>; onOutlook: Array<{ name: string }> }
}

interface SwitchResult {
  applied: boolean
  agents: Array<{ name: string; tools: string[]; skipped?: string }>
}

/** What came back from Microsoft (?microsoft=… on the redirect), in plain words. */
const OUTCOMES: Record<string, { tone: 'ok' | 'bad'; text: string }> = {
  connected: { tone: 'ok', text: 'Microsoft 365 connected. Move your agents onto it below; every send and invitation still waits for approval.' },
  not_configured: { tone: 'bad', text: 'Microsoft sign-in isn’t set up on this server yet: add MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET (see docs/MICROSOFT_CONNECT.md).' },
  cancelled: { tone: 'bad', text: 'Microsoft 365 connection cancelled. Nothing was changed.' },
  consent_required: { tone: 'bad', text: 'Your organisation needs an administrator to approve this app first. Ask your Microsoft 365 admin to sign in and connect (they can approve it for everyone), then try again.' },
  wrong_account_type: { tone: 'bad', text: 'That account can’t be used here: sign in with a work or school Microsoft 365 account, not a personal Outlook.com one.' },
  redirect_mismatch: { tone: 'bad', text: 'Microsoft refused the return address. The app registration’s redirect URI must match the one shown on this card exactly.' },
  invalid_state: { tone: 'bad', text: 'That sign-in link expired or was started by someone else. Please try again.' },
  no_refresh_token: { tone: 'bad', text: 'Microsoft didn’t return a long-lived token (the offline_access permission). Connect again and accept all permissions.' },
  scopes_not_granted: { tone: 'bad', text: 'No mail or calendar access was granted. Connect again and accept the permissions.' },
  no_encryption_key: { tone: 'bad', text: 'Credentials can’t be stored: CREDENTIALS_ENCRYPTION_KEY is not set on the server.' },
  exchange_failed: { tone: 'bad', text: 'Microsoft rejected the sign-in (check the client secret and redirect URI). Nothing was stored.' },
}

const icon = (
  <svg className="w-5 h-5" viewBox="0 0 23 23" aria-hidden="true">
    <path fill="#f25022" d="M1 1h10v10H1z" />
    <path fill="#7fba00" d="M12 1h10v10H12z" />
    <path fill="#00a4ef" d="M1 12h10v10H1z" />
    <path fill="#ffb900" d="M12 12h10v10H12z" />
  </svg>
)

export function MicrosoftCard({ onChanged }: { onChanged: () => void }) {
  const [status, setStatus] = useState<MicrosoftStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null)
  const [plan, setPlan] = useState<{ to: 'outlook' | 'gmail'; result: SwitchResult } | null>(null)

  const load = async () => {
    const res = await fetch('/api/integrations/microsoft')
    if (res.ok) setStatus((await res.json()).data)
  }

  useEffect(() => {
    load()
    // Result of the Microsoft redirect, shown once, then removed from the address bar.
    const params = new URLSearchParams(window.location.search)
    const result = params.get('microsoft')
    if (result) {
      const key = result === 'error' ? params.get('reason') ?? 'exchange_failed' : result
      const known = OUTCOMES[key] ?? { tone: 'bad' as const, text: 'Microsoft 365 connection failed. Nothing was stored.' }
      const missing = params.get('missing')
      setMessage(missing ? { ...known, text: `${known.text} Not granted: ${missing}.` } : known)
      window.history.replaceState(null, '', window.location.pathname)
    }
  }, [])

  const disconnect = async () => {
    if (!window.confirm('Disconnect Microsoft 365? Agents set up for Outlook stop reading and sending email and calendar invitations until you connect again.')) return
    setBusy(true)
    try {
      await fetch('/api/integrations/microsoft/disconnect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ services: 'mail,calendar' }) })
      setMessage({ tone: 'ok', text: 'Microsoft 365 disconnected and the stored tokens deleted. To remove the app’s access at Microsoft too, go to myapps.microsoft.com (or Enterprise applications in Microsoft Entra for the whole organisation).' })
      await load()
      onChanged()
    } finally {
      setBusy(false)
    }
  }

  const switchAgents = async (to: 'outlook' | 'gmail', apply: boolean) => {
    setBusy(true)
    try {
      const res = await fetch('/api/integrations/email/agents', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to, apply }) })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        setMessage({ tone: 'bad', text: body.error ?? 'Could not move the agents.' })
        setPlan(null)
        return
      }
      if (apply) {
        const moved = (body.data as SwitchResult).agents.filter((a) => !a.skipped).map((a) => a.name)
        setMessage({ tone: 'ok', text: `${moved.length ? moved.join(', ') : 'No agents'} now use ${to === 'outlook' ? 'Microsoft 365' : 'Gmail and Google Calendar'}. Each is a new version: agents with more autonomy ask for approval again until their tests pass (Run tests on the agent's page).` })
        setPlan(null)
        await load()
        onChanged()
      } else {
        setPlan({ to, result: body.data })
      }
    } finally {
      setBusy(false)
    }
  }

  if (!status) return null
  const label = { connected: 'Connected', sandbox: 'Sandbox (demo data)', not_connected: 'Not connected' } as const
  const variant = { connected: 'success', sandbox: 'info', not_connected: 'default' } as const
  const mailConnected = status.services.some((s) => s.service === 'mail' && s.state === 'connected')
  const anyConnected = status.services.some((s) => s.state === 'connected')

  return (
    <div className="bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800 p-5 space-y-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 shrink-0 rounded-lg bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center">{icon}</div>
          <div className="min-w-0">
            <h2 className="font-semibold text-neutral-900 dark:text-neutral-50">Microsoft 365 / Outlook</h2>
            <p className="text-sm text-neutral-600 dark:text-neutral-400">Lets agents read, file and draft email and book meetings in your own Outlook. Sending and invitations always wait for your approval.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {status.services.map((s) => (
                <Badge key={s.service} variant={variant[s.state]}>
                  {s.name}: {label[s.state]}{s.account ? ` as ${s.account}` : ''}
                </Badge>
              ))}
            </div>
            {!status.configured && status.canManage && (
              <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400 break-words">Not set up on this server: needs MICROSOFT_CLIENT_ID / MICROSOFT_CLIENT_SECRET from an app registration in Microsoft Entra, with <code className="font-mono">{status.redirectUri}</code> as a Web redirect URI.</p>
            )}
          </div>
        </div>
        {status.canManage && (
          <div className="flex gap-2 shrink-0">
            {anyConnected && (
              <Button variant="outline" onClick={disconnect} disabled={busy}>
                <Unplug className="w-4 h-4 mr-2" />
                Disconnect
              </Button>
            )}
            {status.configured ? (
              <a href="/api/integrations/microsoft/connect?services=mail,calendar" className="inline-flex items-center justify-center whitespace-nowrap rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2">
                {anyConnected ? 'Reconnect' : 'Connect Microsoft 365'}
              </a>
            ) : (
              <Button disabled title="Microsoft sign-in isn't set up on this server">Connect Microsoft 365</Button>
            )}
          </div>
        )}
      </div>

      {message && (
        <div role="status" className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${message.tone === 'ok' ? 'border-green-200 bg-green-50 text-green-800 dark:border-green-900 dark:bg-green-950/40 dark:text-green-300' : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200'}`}>
          {message.tone === 'ok' ? <CheckCircle className="w-4 h-4 mt-0.5 shrink-0" /> : <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />}
          <span>{message.text}</span>
        </div>
      )}

      {mailConnected && status.canManage && (status.agents.elsewhere.length > 0 || status.agents.onOutlook.length > 0) && (
        <div className="border-t border-neutral-200 dark:border-neutral-800 pt-4 text-sm space-y-2">
          {status.agents.elsewhere.length > 0 && (
            <p className="text-neutral-700 dark:text-neutral-300">
              {status.agents.elsewhere.map((a) => a.name).join(', ')} {status.agents.elsewhere.length === 1 ? 'is' : 'are'} set up for another mailbox or Google Calendar.{' '}
              <button className="text-primary-600 hover:underline font-medium" disabled={busy} onClick={() => switchAgents('outlook', false)}>Use Microsoft 365 for them</button>
            </p>
          )}
          {status.agents.onOutlook.length > 0 && (
            <p className="text-neutral-700 dark:text-neutral-300">
              {status.agents.onOutlook.map((a) => a.name).join(', ')} use{status.agents.onOutlook.length === 1 ? 's' : ''} Microsoft 365.{' '}
              <button className="text-neutral-500 hover:underline" disabled={busy} onClick={() => switchAgents('gmail', false)}>Switch back to Gmail</button>
            </p>
          )}
          {plan && (
            <div className="rounded-lg bg-neutral-50 dark:bg-neutral-800/60 p-3 space-y-2">
              <p className="font-medium text-neutral-900 dark:text-neutral-100 flex items-center gap-2"><ArrowRightLeft className="w-4 h-4" />Move to {plan.to === 'outlook' ? 'Microsoft 365' : 'Gmail and Google Calendar'}:</p>
              <ul className="space-y-1">
                {plan.result.agents.map((a) => (
                  <li key={a.name}>
                    <span className="font-medium">{a.name}</span>{' '}
                    {a.skipped ? <span className="text-amber-700 dark:text-amber-300">stays as it is: {a.skipped}</span> : <span className="text-neutral-500">{a.tools.length} tool{a.tools.length === 1 ? '' : 's'} renamed</span>}
                  </li>
                ))}
              </ul>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">Their instructions, tests, permissions and approval rules change to the new tools, as a new version of each agent. Agents with more autonomy ask for approval again until their tests pass.</p>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => switchAgents(plan.to, true)} disabled={busy || plan.result.agents.every((a) => a.skipped)}>Move them</Button>
                <Button size="sm" variant="outline" onClick={() => setPlan(null)} disabled={busy}>Cancel</Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
