'use client'

import { use, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Bot, Mail, Pencil, Phone, Sparkles, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { Button } from '@ai-workforce/ui'
import { FetchError, invalidateCached, useCached } from '../../../../lib/use-cached'
import { Loading, Skeleton } from '../../../../components/Skeleton'
import { Field, Panel, StateBadge, dayLabel, fieldClass, money, useTerms } from '../../records-ui'
import { RecordPayment } from '../../accounts/RecordPayment'

interface ClientRecord {
  id: string
  firstName: string
  lastName: string
  email: string | null
  phone: string | null
  status: string
  fund: string | null
  summary: string | null
  lastVisitAt: string | null
  nextDueAt: string | null
  owing: number
  appointments: Array<{ id: string; startsAt: string; kind: string; staffName: string | null; status: string; durationMinutes: number }>
  invoices: Array<{ id: string; number: string; description: string; issuedAt: string; dueAt: string; amountCents: number; paidCents: number; owing: number; state: string; remindedAt: string | null }>
  notes: Array<{ id: string; body: string; createdAt: string; author: string; byAgent: boolean }>
  activity: Array<{ at: string; agentId: string; agentName: string; tool: string }>
}

const TOOL_WORDS: Record<string, string> = {
  search_clients: 'looked them up',
  get_client: 'read their record',
  create_client: 'added them',
  update_client: 'updated their details',
  add_note: 'added a note',
  list_unpaid_invoices: 'checked their account',
}

/** One patient: contact details, account, appointments, notes, and what the AI team did for them. */
export default function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const { Many, one, info } = useTerms()
  const url = `/api/clients/${id}`
  const { data: c, error } = useCached<ClientRecord>(url)
  const [editing, setEditing] = useState(false)
  const refresh = () => invalidateCached(url, '/api/clients', '/api/accounts', '/api/records', '/api/reports')

  if (!c) {
    if (error instanceof FetchError && error.status === 404) return <p className="max-w-5xl text-neutral-700 dark:text-neutral-300">This person isn&apos;t on file any more.</p>
    if (error) return <p className="max-w-5xl text-neutral-700 dark:text-neutral-300">This record couldn&apos;t be loaded. Check your connection and refresh the page.</p>
    return (
      <Loading label="Loading the record" className="max-w-5xl space-y-6">
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-10 w-64" />
        <div className="grid gap-4 lg:grid-cols-2"><Skeleton className="h-48 rounded-[1.75rem]" /><Skeleton className="h-48 rounded-[1.75rem]" /></div>
        <Skeleton className="h-56 rounded-[1.75rem]" />
      </Loading>
    )
  }

  const now = Date.now()
  const upcoming = c.appointments.filter((a) => new Date(a.startsAt).getTime() >= now && a.status === 'booked').reverse()
  const past = c.appointments.filter((a) => !(new Date(a.startsAt).getTime() >= now && a.status === 'booked'))

  return (
    <div className="max-w-5xl space-y-6">
      <Link href="/dashboard/clients" className="inline-flex items-center gap-1.5 text-base text-neutral-600 dark:text-neutral-400 hover:text-primary-600"><ArrowLeft className="w-5 h-5" />{Many}</Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-neutral-900 dark:text-neutral-50 flex flex-wrap items-center gap-3">{c.firstName} {c.lastName} {c.status !== 'active' && <StateBadge state={c.status} />}</h1>
          <p className="text-lg text-neutral-600 dark:text-neutral-400 mt-1">
            {c.lastVisitAt ? `Last visit ${dayLabel(c.lastVisitAt)}` : 'No visits yet'}{c.nextDueAt ? ` · next check-up due ${dayLabel(c.nextDueAt)}` : ''}
          </p>
        </div>
        {c.owing > 0 && <p className="rounded-full bg-amber-100 dark:bg-amber-900/40 px-4 py-2 text-base font-semibold text-amber-900 dark:text-amber-100">{money(c.owing)} owing</p>}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {editing ? (
          <EditDetails client={c} onDone={() => { setEditing(false); refresh() }} onCancel={() => setEditing(false)} />
        ) : (
          <Panel title="Contact details" action={<Button variant="outline" size="sm" onClick={() => setEditing(true)}><Pencil className="w-4 h-4 mr-1.5" />Edit</Button>}>
            <dl className="space-y-3 text-base">
              <div className="flex items-center gap-3"><Phone className="w-5 h-5 text-neutral-400" aria-hidden="true" /><dt className="sr-only">Phone</dt><dd>{c.phone ? <a href={`tel:${c.phone.replace(/\s/g, '')}`} className="hover:underline">{c.phone}</a> : <span className="text-neutral-500">No phone number</span>}</dd></div>
              <div className="flex items-center gap-3"><Mail className="w-5 h-5 text-neutral-400" aria-hidden="true" /><dt className="sr-only">Email</dt><dd className="break-all">{c.email ? <a href={`mailto:${c.email}`} className="hover:underline">{c.email}</a> : <span className="text-neutral-500">No email address</span>}</dd></div>
              <div><dt className="text-sm text-neutral-500">Health fund</dt><dd>{c.fund || '—'}</dd></div>
              {c.summary && <div><dt className="text-sm text-neutral-500">Good to know</dt><dd>{c.summary}</dd></div>}
            </dl>
          </Panel>
        )}

        <Panel title="Appointments">
          {upcoming.length === 0 && past.length === 0 && <p className="text-neutral-600 dark:text-neutral-400">No appointments yet.</p>}
          <ul className="space-y-3">
            {upcoming.map((a) => (
              <li key={a.id} className="rounded-2xl bg-primary-50 dark:bg-primary-900/20 px-4 py-3">
                <p className="font-semibold text-neutral-900 dark:text-neutral-50">{dayLabel(a.startsAt, true)}</p>
                <p className="text-sm text-neutral-700 dark:text-neutral-300">{a.kind}{a.staffName ? ` with ${a.staffName}` : ''}</p>
              </li>
            ))}
            {past.slice(0, 5).map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-1">
                <span className="text-sm text-neutral-700 dark:text-neutral-300">{dayLabel(a.startsAt)} · {a.kind}{a.staffName ? `, ${a.staffName}` : ''}</span>
                <StateBadge state={a.status} />
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Panel title="Account">
        {c.invoices.length === 0 ? <p className="text-neutral-600 dark:text-neutral-400">No invoices yet.</p> : (
          <ul className="space-y-3">
            {c.invoices.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl bg-neutral-50 dark:bg-white/5 px-4 py-3">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="font-medium text-neutral-900 dark:text-neutral-50">{i.description}</p>
                  <p className="text-sm text-neutral-600 dark:text-neutral-400">{i.number} · {dayLabel(i.issuedAt)} · due {dayLabel(i.dueAt)}{i.remindedAt ? ` · reminded ${dayLabel(i.remindedAt)}` : ''}</p>
                </div>
                <div className="text-right">
                  <p className="font-semibold tabular-nums text-neutral-900 dark:text-neutral-50">{money(i.amountCents / 100)}</p>
                  {i.owing > 0 && i.owing * 100 !== i.amountCents && <p className="text-sm text-neutral-600 dark:text-neutral-400">{money(i.owing)} left</p>}
                </div>
                <StateBadge state={i.state} />
                {i.owing > 0 && <RecordPayment invoiceId={i.id} owing={i.owing} onRecorded={refresh} />}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Notes clientId={c.id} notes={c.notes} onAdded={refresh} />
        <Panel title="What your AI team did">
          {c.activity.length === 0 ? <p className="text-neutral-600 dark:text-neutral-400">Nothing yet.</p> : (
            <ul className="space-y-3">
              {c.activity.map((a, k) => (
                <li key={k} className="flex items-start gap-3">
                  <Sparkles className="w-5 h-5 mt-0.5 shrink-0 text-primary-500" aria-hidden="true" />
                  <p className="text-sm text-neutral-700 dark:text-neutral-300"><Link href={`/dashboard/agents/${a.agentId}`} className="font-medium hover:underline">{a.agentName.split(/\s+[-–]\s+/)[0]}</Link> {TOOL_WORDS[a.tool] ?? a.tool.replace(/_/g, ' ')} · {dayLabel(a.at, true)}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {info?.isManager && <RemoveClient id={c.id} name={`${c.firstName} ${c.lastName}`} one={one} />}
    </div>
  )
}

/**
 * Removes someone completely (practice managers). Records a business must keep (health records,
 * tax invoices: usually 7 years) are the business's call, so it says so before removing.
 */
function RemoveClient({ id, name, one }: { id: string; name: string; one: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const remove = async (confirmOwing = false) => {
    if (!confirmOwing && !window.confirm(`Remove ${name} and all their appointments, notes and invoices? This can't be undone.\n\nHealth and tax records usually have to be kept for 7 years: only remove someone when you don't need to keep theirs.`)) return
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(`/api/clients/${id}${confirmOwing ? '?confirm=owing' : ''}`, { method: 'DELETE' })
      const body = await res.json().catch(() => ({}))
      if (res.status === 409 && body.needsConfirm) {
        if (window.confirm(body.error)) return void remove(true)
        return
      }
      if (!res.ok) { setError(body.error ?? 'Could not remove them'); return }
      invalidateCached('/api/clients', '/api/accounts', '/api/records', '/api/reports', '/api/appointments')
      router.push('/dashboard/clients')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[1.75rem] bg-red-50/70 dark:bg-red-900/10 px-6 py-4">
      <p className="text-sm text-red-900 dark:text-red-200">Remove this {one} and everything about them from your records.</p>
      <Button variant="outline" onClick={() => void remove()} isLoading={busy} className="text-red-700 dark:text-red-300"><Trash2 className="w-4 h-4 mr-2" />Remove {one}</Button>
      {error && <p role="alert" className="basis-full text-sm text-red-700 dark:text-red-300">{error}</p>}
    </div>
  )
}

function EditDetails({ client, onDone, onCancel }: { client: ClientRecord; onDone: () => void; onCancel: () => void }) {
  const [form, setForm] = useState({ phone: client.phone ?? '', email: client.email ?? '', fund: client.fund ?? '', summary: client.summary ?? '', status: client.status, nextDueAt: client.nextDueAt?.slice(0, 10) ?? '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const res = await fetch(`/api/clients/${client.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, nextDueAt: form.nextDueAt || null }) })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) { setError(body.error ?? 'Could not save'); return }
      onDone()
    } finally {
      setSaving(false)
    }
  }
  return (
    <Panel title="Contact details">
      <form onSubmit={save} className="space-y-4">
        <Field label="Phone"><input type="tel" value={form.phone} onChange={set('phone')} className={fieldClass} /></Field>
        <Field label="Email"><input type="email" value={form.email} onChange={set('email')} className={fieldClass} /></Field>
        <Field label="Health fund"><input value={form.fund} onChange={set('fund')} className={fieldClass} /></Field>
        <Field label="Good to know" hint="Practical things only, like “prefers mornings”."><input value={form.summary} onChange={set('summary')} className={fieldClass} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Status">
            <select value={form.status} onChange={set('status')} className={fieldClass}>
              <option value="lead">New enquiry</option>
              <option value="active">Active</option>
              <option value="inactive">Not active</option>
            </select>
          </Field>
          <Field label="Next check-up due"><input type="date" value={form.nextDueAt} onChange={set('nextDueAt')} className={fieldClass} /></Field>
        </div>
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        <div className="flex justify-end gap-3">
          <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
          <Button type="submit" isLoading={saving}>Save</Button>
        </div>
      </form>
    </Panel>
  )
}

function Notes({ clientId, notes, onAdded }: { clientId: string; notes: ClientRecord['notes']; onAdded: () => void }) {
  const [body, setBody] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!body.trim()) return
    setSaving(true)
    setError(null)
    try {
      const res = await fetch(`/api/clients/${clientId}/notes`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body }) })
      const out = await res.json().catch(() => ({}))
      if (!res.ok) { setError(out.error ?? 'Could not add the note'); return }
      setBody('')
      onAdded()
    } finally {
      setSaving(false)
    }
  }
  return (
    <Panel title="Notes">
      <form onSubmit={add} className="flex items-end gap-2 mb-4">
        <label htmlFor="new-note" className="sr-only">Add a note</label>
        <input id="new-note" value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} placeholder="Add a note…" className={fieldClass} />
        <Button type="submit" isLoading={saving} disabled={!body.trim()}>Add</Button>
      </form>
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400 mb-3">{error}</p>}
      {notes.length === 0 ? <p className="text-neutral-600 dark:text-neutral-400">No notes yet.</p> : (
        <ul className="space-y-3">
          {notes.map((n) => (
            <li key={n.id} className="rounded-2xl bg-neutral-50 dark:bg-white/5 px-4 py-3">
              <p className="text-base text-neutral-800 dark:text-neutral-200 whitespace-pre-wrap">{n.body}</p>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-neutral-500">{n.byAgent && <Bot className="w-3.5 h-3.5" aria-label="AI team" />}{n.author.split(/\s+[-–]\s+/)[0]} · {dayLabel(n.createdAt, true)}</p>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}
