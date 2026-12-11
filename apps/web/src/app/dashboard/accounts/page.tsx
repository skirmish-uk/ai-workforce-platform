'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Search, X } from 'lucide-react'
import { Button } from '@ai-workforce/ui'
import { invalidateCached, useCached } from '../../../lib/use-cached'
import { Loading, Skeleton } from '../../../components/Skeleton'
import { AddButton, Chips, Field, PageHeader, Panel, Stat, StateBadge, dayLabel, fieldClass, money, useTerms } from '../records-ui'
import { RecordPayment } from './RecordPayment'

interface Invoice {
  id: string
  number: string
  description: string
  issuedAt: string
  dueAt: string
  amount: number
  paid: number
  owing: number
  state: string
  remindedAt: string | null
  client: { id: string; firstName: string; lastName: string; phone: string | null }
}
interface AccountsData { totals: { owing: number; overdue: number; overdueCount: number; paidLast30Days: number }; data: Invoice[] }
type Show = 'owing' | 'overdue' | 'paid' | 'all'

const refreshAll = () => invalidateCached('/api/accounts', '/api/clients', '/api/records', '/api/reports')

/** Accounts: who owes what, overdue first; record payments; add an invoice. */
export default function AccountsPage() {
  const { one } = useTerms()
  const [show, setShow] = useState<Show>('owing')
  const [search, setSearch] = useState('')
  const [adding, setAdding] = useState(false)
  const params = new URLSearchParams({ show, ...(search.trim() && { search: search.trim() }) })
  const { data, loading, error } = useCached<AccountsData>(`/api/accounts?${params}`)

  return (
    <div className="space-y-6 max-w-5xl">
      <PageHeader title="Accounts" intro="Money owed, money received, and who needs a reminder." action={<AddButton label="New invoice" onClick={() => setAdding(true)} />} />

      {data ? (
        <div className="grid gap-4 sm:grid-cols-3">
          <Stat label="Owed to you" value={money(data.totals.owing)} />
          <Stat label="Overdue" value={money(data.totals.overdue)} detail={data.totals.overdueCount ? `${data.totals.overdueCount} invoice${data.totals.overdueCount === 1 ? '' : 's'}` : 'Nothing overdue'} tone={data.totals.overdue > 0 ? 'warn' : 'good'} />
          <Stat label="Received (last 30 days)" value={money(data.totals.paidLast30Days)} />
        </div>
      ) : loading ? (
        <Loading label="Loading the totals" className="grid gap-4 sm:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-32 rounded-[1.75rem]" />)}</Loading>
      ) : null}

      {adding && <NewInvoice one={one} onClose={() => setAdding(false)} onAdded={() => { setAdding(false); refreshAll() }} />}

      <div className="space-y-3">
        <Chips label="Which invoices" value={show} onChange={setShow} options={[{ value: 'owing', label: 'Owing' }, { value: 'overdue', label: 'Overdue' }, { value: 'paid', label: 'Paid' }, { value: 'all', label: 'All' }]} />
        <div className="relative max-w-md">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-neutral-400" aria-hidden="true" />
          <label htmlFor="invoice-search" className="sr-only">Search invoices</label>
          <input id="invoice-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or invoice number" className={`${fieldClass} pl-12`} />
        </div>
      </div>

      {loading ? (
        <Loading label="Loading invoices" className="space-y-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20 rounded-[1.75rem]" />)}</Loading>
      ) : error && !data ? (
        <p className="text-neutral-700 dark:text-neutral-300">Accounts couldn&apos;t be loaded. Check your connection and refresh the page.</p>
      ) : !data?.data.length ? (
        <Panel><p className="text-neutral-600 dark:text-neutral-400">{show === 'overdue' ? 'Nothing is overdue.' : show === 'owing' ? 'Nobody owes anything.' : 'No invoices here.'}</p></Panel>
      ) : (
        <ul className="space-y-3" aria-label="Invoices">
          {data.data.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-[1.75rem] bg-white/75 dark:bg-neutral-900/60 shadow-[0_1px_2px_rgb(15_23_42/0.04),0_10px_30px_-12px_rgb(15_23_42/0.14)] px-5 py-4">
              <div className="min-w-0 flex-1 basis-56">
                <Link href={`/dashboard/clients/${i.client.id}`} className="text-lg font-semibold text-neutral-900 dark:text-neutral-50 hover:underline">{i.client.firstName} {i.client.lastName}</Link>
                <p className="text-sm text-neutral-600 dark:text-neutral-400">{i.description} · {i.number} · due {dayLabel(i.dueAt)}{i.remindedAt ? ` · reminded ${dayLabel(i.remindedAt)}` : ''}</p>
              </div>
              <div className="text-right">
                <p className="text-lg font-semibold tabular-nums text-neutral-900 dark:text-neutral-50">{money(i.owing > 0 ? i.owing : i.amount)}</p>
                <p className="text-xs text-neutral-500">{i.owing > 0 && i.owing !== i.amount ? `of ${money(i.amount)}` : i.owing > 0 ? 'owing' : 'paid'}</p>
              </div>
              <StateBadge state={i.state} />
              {i.owing > 0 && <RecordPayment invoiceId={i.id} owing={i.owing} onRecorded={refreshAll} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function NewInvoice({ one, onClose, onAdded }: { one: string; onClose: () => void; onAdded: () => void }) {
  const [query, setQuery] = useState('')
  const [client, setClient] = useState<{ id: string; name: string } | null>(null)
  const [form, setForm] = useState({ description: '', amount: '', fund: '', dueInDays: '14' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { data: matches } = useCached<{ data: Array<{ id: string; firstName: string; lastName: string; phone: string | null }> }>(!client && query.trim().length >= 2 ? `/api/clients?search=${encodeURIComponent(query.trim())}` : null)
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!client) { setError(`Choose the ${one} first`); return }
    setSaving(true)
    setError(null)
    try {
      const res = await fetch('/api/accounts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clientId: client.id, description: form.description, amount: Number(form.amount), fund: Number(form.fund || 0), dueInDays: Number(form.dueInDays || 14) }) })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) { setError(body.error ?? 'Could not add the invoice'); return }
      onAdded()
    } finally {
      setSaving(false)
    }
  }
  return (
    <Panel title="New invoice" action={<button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-2 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-white/10"><X className="w-5 h-5" /></button>}>
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          {client ? (
            <p className="flex items-center gap-3 text-base">For <span className="font-semibold">{client.name}</span> <button type="button" onClick={() => { setClient(null); setQuery('') }} className="text-sm text-primary-700 dark:text-primary-300 hover:underline">Change</button></p>
          ) : (
            <Field label={`Who is it for?`}>
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Start typing a name" className={fieldClass} autoFocus />
            </Field>
          )}
          {!client && matches?.data.length ? (
            <ul className="mt-2 space-y-1" aria-label="Matches">
              {matches.data.slice(0, 6).map((m) => (
                <li key={m.id}><button type="button" onClick={() => setClient({ id: m.id, name: `${m.firstName} ${m.lastName}` })} className="w-full text-left rounded-2xl px-4 py-2 hover:bg-primary-50 dark:hover:bg-white/10">{m.firstName} {m.lastName}{m.phone ? <span className="text-sm text-neutral-500"> · {m.phone}</span> : null}</button></li>
              ))}
            </ul>
          ) : null}
        </div>
        <Field label="What it's for"><input required value={form.description} onChange={set('description')} placeholder="e.g. Check-up and clean" className={fieldClass} /></Field>
        <Field label="Amount ($)"><input required type="number" inputMode="decimal" step="0.01" min="0.01" value={form.amount} onChange={set('amount')} className={fieldClass} /></Field>
        <Field label="Paid by health fund on the spot ($)" hint="Leave empty if none."><input type="number" inputMode="decimal" step="0.01" min="0" value={form.fund} onChange={set('fund')} className={fieldClass} /></Field>
        <Field label="Due in (days)"><input type="number" min="0" max="365" value={form.dueInDays} onChange={set('dueInDays')} className={fieldClass} /></Field>
        {error && <p role="alert" className="sm:col-span-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
        <div className="sm:col-span-2 flex justify-end gap-3">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" isLoading={saving}>Add invoice</Button>
        </div>
      </form>
    </Panel>
  )
}
