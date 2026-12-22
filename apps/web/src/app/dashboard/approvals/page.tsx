'use client'

import { useCallback, useState } from 'react'
import Link from 'next/link'
import { CheckCircle2, Clock, ShieldAlert, XCircle } from 'lucide-react'
import { Badge, Button, formatDateTime } from '@ai-workforce/ui'
import { HandoverInbox } from './HandoverInbox'
import { useViewMode } from '../view-mode'
import { invalidateCached, useCached } from '../../../lib/use-cached'
import { Loading, Skeleton } from '../../../components/Skeleton'

interface ApprovalSummary {
  action: string
  target: string
  riskClass: string
  sideEffects: string
  material: unknown
  rationale?: string
  policyReason: string
  evidence?: Record<string, unknown>
}

interface Approval {
  id: string
  action: string
  level: string
  status: string
  kind: string
  expiresAt: string | null
  agentId: string | null
  agentName: string | null
  runId: string | null
  revisionId?: string
  sandbox?: boolean
  decidedAt: string | null
  reason: string | null
  createdAt: string
  summary: ApprovalSummary | null
}

const RISK_LABEL: Record<string, { label: string; variant: 'default' | 'success' | 'warning' | 'danger' | 'info' }> = {
  read: { label: 'Read only', variant: 'default' },
  draft: { label: 'Draft', variant: 'info' },
  write_reversible: { label: 'Reversible change', variant: 'info' },
  external_communication: { label: 'Contacts someone outside', variant: 'warning' },
  destructive: { label: 'Deletes data', variant: 'danger' },
  write_irreversible: { label: 'Permanent change', variant: 'danger' },
  agent_revision: { label: 'Changes an agent', variant: 'warning' },
}

const STATUS_VARIANT: Record<string, 'default' | 'success' | 'warning' | 'danger' | 'info'> = {
  PENDING: 'warning',
  APPROVED: 'info',
  EXECUTING: 'info',
  EXECUTED: 'success',
  REJECTED: 'default',
  EXPIRED: 'default',
  EXECUTION_FAILED: 'danger',
}

/** "gmail__send_email" → "Send email" */
function actionLabel(action: string): string {
  if (action === 'agent_revision') return 'Change an agent'
  const name = action.includes('__') ? action.split('__')[1] : action
  const words = name.replace(/_/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

function timeLeft(expiresAt: string | null): string | null {
  if (!expiresAt) return null
  const ms = new Date(expiresAt).getTime() - Date.now()
  if (ms <= 0) return 'expired'
  const hours = Math.floor(ms / 3_600_000)
  if (hours >= 24) return `expires in ${Math.floor(hours / 24)}d ${hours % 24}h`
  if (hours >= 1) return `expires in ${hours}h`
  return `expires in ${Math.max(1, Math.round(ms / 60_000))} min`
}

function stringify(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value) && value.every((v) => typeof v === 'string')) return value.join(', ')
  return JSON.stringify(value, null, 2)
}

/** Shows what will actually happen: an email preview for email actions, otherwise the fields. */
function Material({ material }: { material: unknown }) {
  if (!material || typeof material !== 'object') {
    return <pre className="whitespace-pre-wrap text-sm text-neutral-700 dark:text-neutral-300">{stringify(material)}</pre>
  }
  const m = material as Record<string, unknown>
  if ('to' in m && ('body' in m || 'subject' in m)) {
    return (
      <div className="rounded-lg border border-neutral-200 dark:border-neutral-700 overflow-hidden">
        <dl className="grid grid-cols-[5rem_1fr] gap-x-3 gap-y-1 px-4 py-3 text-sm bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-700">
          <dt className="text-neutral-500">To</dt>
          <dd className="text-neutral-900 dark:text-neutral-100 break-words">{stringify(m.to)}</dd>
          {m.cc !== undefined && (<><dt className="text-neutral-500">Cc</dt><dd className="break-words">{stringify(m.cc)}</dd></>)}
          <dt className="text-neutral-500">Subject</dt>
          <dd className="font-medium text-neutral-900 dark:text-neutral-100 break-words">{stringify(m.subject ?? '')}</dd>
        </dl>
        <pre className="px-4 py-3 whitespace-pre-wrap font-sans text-sm text-neutral-800 dark:text-neutral-200 max-h-80 overflow-auto">{stringify(m.body ?? '')}</pre>
      </div>
    )
  }
  if ('startTime' in m && ('summary' in m || 'title' in m)) return <EventPreview m={m} />
  if ('riskIncreases' in m) {
    const risks = Array.isArray(m.riskIncreases) ? (m.riskIncreases as string[]) : []
    return (
      <ul className="list-disc pl-5 space-y-1 text-sm text-neutral-800 dark:text-neutral-200">
        {risks.map((r, i) => <li key={i}>{r}</li>)}
      </ul>
    )
  }
  return (
    <dl className="grid grid-cols-[minmax(6rem,auto)_1fr] gap-x-4 gap-y-2 text-sm">
      {Object.entries(m).map(([key, value]) => (
        <div key={key} className="contents">
          <dt className="text-neutral-500">{key}</dt>
          <dd className="min-w-0"><pre className="whitespace-pre-wrap break-words font-sans text-neutral-800 dark:text-neutral-200">{stringify(value)}</pre></dd>
        </div>
      ))}
    </dl>
  )
}

/** A booking as the owner would read it: when, how long, who, and the note, not the raw fields. */
function EventPreview({ m }: { m: Record<string, unknown> }) {
  const timeZone = typeof m.timeZone === 'string' ? m.timeZone : undefined
  const start = new Date(String(m.startTime))
  const end = m.endTime ? new Date(String(m.endTime)) : null
  const valid = !Number.isNaN(start.getTime())
  let when = String(m.startTime)
  if (valid) {
    try {
      when = start.toLocaleString('en-AU', { timeZone, weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })
    } catch {
      when = start.toLocaleString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })
    }
  }
  const minutes = valid && end && !Number.isNaN(end.getTime()) ? Math.round((end.getTime() - start.getTime()) / 60_000) : null
  const people = (Array.isArray(m.attendees) ? m.attendees : [])
    .map((a) => (typeof a === 'string' ? a : a && typeof a === 'object' ? ((a as { displayName?: string; email?: string }).displayName ?? (a as { email?: string }).email) : null))
    .filter((x): x is string => !!x)
  const note = typeof m.description === 'string'
    ? m.description.replace(/\s*\(?\b(client|patient|record) ?id:? ?c[a-z0-9]{20,}\)?/gi, '').trim()
    : ''
  return (
    <div className="rounded-lg border border-neutral-200 dark:border-neutral-700 overflow-hidden">
      <dl className="grid grid-cols-[5rem_1fr] gap-x-3 gap-y-1 px-4 py-3 text-sm bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-700">
        <dt className="text-neutral-500">What</dt>
        <dd className="font-medium text-neutral-900 dark:text-neutral-100 break-words">{String(m.summary ?? m.title)}</dd>
        <dt className="text-neutral-500">When</dt>
        <dd className="text-neutral-900 dark:text-neutral-100">{when}{minutes ? ` · ${minutes} min` : ''}</dd>
        {people.length > 0 && (<><dt className="text-neutral-500">Invites</dt><dd className="text-neutral-900 dark:text-neutral-100 break-words">{people.join(', ')}</dd></>)}
      </dl>
      {note && <p className="px-4 py-3 whitespace-pre-wrap text-sm text-neutral-800 dark:text-neutral-200 max-h-60 overflow-auto">{note}</p>}
    </div>
  )
}

function ApprovalCard({ approval, onDecided }: { approval: Approval; onDecided: (lesson?: { agentName: string }) => void }) {
  const [reason, setReason] = useState('')
  const { advanced } = useViewMode()
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const s = approval.summary
  const risk = RISK_LABEL[s?.riskClass ?? ''] ?? { label: s?.riskClass ?? 'Unknown risk', variant: 'default' as const }
  const pending = approval.status === 'PENDING'
  const left = pending ? timeLeft(approval.expiresAt) : null
  const isRevision = approval.kind === 'agent_revision'
  const title = isRevision
    ? approval.agentId ? `Proposed change to ${approval.agentName ?? 'an agent'}` : 'Proposed new agent'
    : `${approval.agentName ?? 'An agent'} wants to ${actionLabel(approval.action).toLowerCase()}`

  const decide = async (decision: 'approve' | 'reject') => {
    setBusy(decision)
    setError(null)
    try {
      const res = await fetch(`/api/approvals/${approval.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, ...(reason.trim() ? { reason: reason.trim() } : {}) }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`)
      // The menu count and Home's "waiting for you" change too.
      invalidateCached('/api/impact')
      onDecided(body.lesson)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong')
    } finally {
      setBusy(null)
    }
  }

  return (
    <article className="bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800 p-5 space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">{title}</h2>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">
            {s?.target && !isRevision ? `${s.target} · ` : ''}{isRevision ? 'proposed by your Workforce Manager · ' : ''}requested {formatDateTime(approval.createdAt)}
            {left ? ` · ${left}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {approval.sandbox && <Badge variant="info">{advanced ? 'Sandbox: nothing real is sent' : 'Practice: nothing is really sent'}</Badge>}
          {advanced && <Badge variant={risk.variant}>{risk.label}</Badge>}
          {!pending && <Badge variant={STATUS_VARIANT[approval.status] ?? 'default'}>{approval.status.replace(/_/g, ' ').toLowerCase()}</Badge>}
        </div>
      </header>

      {s?.sideEffects && (
        <p className="flex gap-2 text-sm text-neutral-700 dark:text-neutral-300">
          <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0 text-amber-500" aria-hidden="true" />
          <span><span className="font-medium">If approved:</span> {s.sideEffects}</span>
        </p>
      )}

      {s?.material !== undefined && (
        <section>
          <h3 className="text-xs font-medium uppercase tracking-wider text-neutral-500 mb-2">
            {isRevision ? 'What this change adds' : advanced ? 'Exactly what will run' : 'What will happen'}
          </h3>
          <Material material={s.material} />
        </section>
      )}

      {advanced && s?.rationale && (
        <section>
          <h3 className="text-xs font-medium uppercase tracking-wider text-neutral-500 mb-1">{isRevision ? 'Why it was proposed' : 'The agent’s reasoning'}</h3>
          <p className="text-sm text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap">{s.rationale}</p>
        </section>
      )}

      {advanced && <p className="text-xs text-neutral-500">
        Why it needs you: {s?.policyReason ?? approval.level}
        {approval.runId && approval.agentId && !isRevision && (
          <> · <Link className="underline hover:text-primary-600" href={`/dashboard/agents/${approval.agentId}?run=${encodeURIComponent(approval.runId)}`}>View the run</Link></>
        )}
        {approval.revisionId && (
          <> · <Link className="underline hover:text-primary-600" href={`/dashboard/improvements#${approval.revisionId}`}>View the proposed change</Link></>
        )}
      </p>}

      {pending ? (
        <div className="space-y-3 border-t border-neutral-200 dark:border-neutral-800 pt-4">
          <label htmlFor={`reason-${approval.id}`} className="block text-sm text-neutral-600 dark:text-neutral-400">{advanced ? 'Note for the record (optional)' : 'If you say no, tell them why (optional). They will remember it next time.'}</label>
          <input
            id={`reason-${approval.id}`}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={1000}
            placeholder={advanced ? 'e.g. Checked the fee with the practice manager' : 'e.g. Please offer a morning time instead'}
            className="w-full px-3 py-2 border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-800 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
          {error && <p className="text-sm text-red-600 dark:text-red-400" role="alert">{error}</p>}
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => decide('approve')} isLoading={busy === 'approve'} disabled={busy !== null}>
              <CheckCircle2 className="w-4 h-4 mr-2" />{isRevision ? 'Approve change' : advanced ? 'Approve and run' : 'Yes, go ahead'}
            </Button>
            <Button variant="outline" onClick={() => decide('reject')} isLoading={busy === 'reject'} disabled={busy !== null}>
              <XCircle className="w-4 h-4 mr-2" />{advanced ? 'Reject' : 'No'}
            </Button>
          </div>
          <p className={advanced ? 'text-xs text-neutral-500' : 'hidden'}>
            {isRevision ? 'Approving puts this tested change live as a new version. You can roll it back from Improvements.' : 'Approving runs this exact action once. Nothing else is approved.'}
          </p>
        </div>
      ) : (
        approval.decidedAt && (
          <p className="text-sm text-neutral-500 border-t border-neutral-200 dark:border-neutral-800 pt-3">
            Decided {formatDateTime(approval.decidedAt)}{approval.reason ? ` · “${approval.reason}”` : ''}
          </p>
        )
      )}
    </article>
  )
}

export default function ApprovalsPage() {
  const { advanced } = useViewMode()
  const [tab, setTab] = useState<'waiting' | 'history'>('waiting')
  /** Who learned from the last rejection, shown until the next decision. */
  const [lesson, setLesson] = useState<string | null>(null)
  // Cached per tab: switching back shows the list at once. Agents can ask at any time, so it
  // re-checks every 15 seconds while the page is open.
  const { data, error: loadError, reload } = useCached<{ data?: Approval[] }>(tab === 'waiting' ? '/api/approvals?status=PENDING' : '/api/approvals', { refreshMs: 15_000 })
  const approvals = data ? (data.data ?? []).filter((a) => tab === 'waiting' || a.status !== 'PENDING') : []
  const loading = data === undefined && !loadError
  const error = loadError && !data ? loadError.message : null
  const load = useCallback(() => { invalidateCached('/api/approvals'); return reload() }, [reload])

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className={advanced ? 'text-2xl font-bold text-neutral-900 dark:text-neutral-50' : 'text-3xl font-bold text-neutral-900 dark:text-neutral-50'}>{advanced ? 'Approvals' : 'Waiting for you'}</h1>
        <p className={advanced ? 'text-neutral-600 dark:text-neutral-400 mt-1' : 'text-lg text-neutral-600 dark:text-neutral-400 mt-2'}>{advanced ? 'Actions your agents want to take that need a person to say yes first, and requests they handed to the team.' : 'Your team checks with you before sending anything or booking anyone in. Read each one and say yes or no.'}</p>
      </div>

      <HandoverInbox />

      <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">{advanced ? 'Waiting for a yes' : 'Needs your OK'}</h2>

      <div className="flex gap-2" role="tablist" aria-label="Approvals">
        {(['waiting', 'history'] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`px-4 py-2 rounded-lg text-sm font-medium ${tab === t ? 'bg-primary-600 text-white' : 'bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800'}`}
          >
            {t === 'waiting' ? (advanced ? 'Waiting for you' : 'To do') : advanced ? 'Decided' : 'Done'}
          </button>
        ))}
      </div>

      {error && <p className="text-sm text-red-600 dark:text-red-400" role="alert">{error}</p>}
      {lesson && (
        <p className="text-sm rounded-lg border border-violet-200 dark:border-violet-800 bg-violet-50 dark:bg-violet-900/20 text-violet-900 dark:text-violet-200 px-4 py-3" role="status">
          {advanced ? <>Rejected. Your reason is now a lesson for {lesson}, used from the next task on. <Link href="/dashboard/memory" className="underline">See what the team knows</Link></> : <>Done. {lesson} will remember what you said next time.</>}
        </p>
      )}

      {loading ? (
        <Loading label="Loading what's waiting" className="space-y-4">
          {[0, 1].map((i) => (
            <div key={i} className="rounded-[1.75rem] bg-white/60 dark:bg-white/5 p-5 space-y-3">
              <Skeleton className="h-6 w-2/3" />
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-20 w-full" />
              <div className="flex gap-3"><Skeleton className="h-10 w-36 rounded-full" /><Skeleton className="h-10 w-24 rounded-full" /></div>
            </div>
          ))}
        </Loading>
      ) : approvals.length === 0 ? (
        <div className="bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800 p-10 text-center space-y-2">
          <Clock className="w-8 h-8 mx-auto text-neutral-400" aria-hidden="true" />
          <p className="font-medium text-neutral-900 dark:text-neutral-100">{tab === 'waiting' ? 'Nothing is waiting for you' : 'No decisions yet'}</p>
          <p className="text-sm text-neutral-500">
            {tab === 'waiting' ? 'When someone on your team wants to send an email, book an appointment or change a record, it appears here for your OK.' : 'Things you said yes or no to appear here.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {approvals.map((a) => <ApprovalCard key={a.id} approval={a} onDecided={(l) => { setLesson(l ? l.agentName.split(/\s+[-–]\s+/)[0] : null); void load() }} />)}
        </div>
      )}
    </div>
  )
}
