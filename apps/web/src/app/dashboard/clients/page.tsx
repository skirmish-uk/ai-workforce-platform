'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronRight, Phone, Search, X } from 'lucide-react'
import { Button } from '@ai-workforce/ui'
import { invalidateCached, useCached } from '../../../lib/use-cached'
import { Loading, Skeleton } from '../../../components/Skeleton'
import { AddButton, Chips, Field, PageHeader, Panel, StateBadge, dayLabel, fieldClass, money, useTerms } from '../records-ui'

interface ClientRow {
  id: string
  firstName: string
  lastName: string
  email: string | null
  phone: string | null
  status: string
  owing: number
  overdue: boolean
  nextAppointment: { startsAt: string; kind: string } | null
}

type Show = 'all' | 'lead' | 'active' | 'inactive'

/** Patients (the business's clients): find anyone, see who owes money, add someone new. */
export default function ClientsPage() {
  const { Many, one, many } = useTerms()
  const router = useRouter()
  const [search, setSearch] = useState('')
  const [show, setShow] = useState<Show>('all')
  const [adding, setAdding] = useState(false)
  const params = new URLSearchParams({ ...(search.trim() && { search: search.trim() }), ...(show !== 'all' && { status: show }) })
  const { data, loading, error } = useCached<{ data: ClientRow[]; pagination: { total: number } }>(`/api/clients?${params}`)

  return (
    <div className="space-y-6 max-w-5xl">
      <PageHeader title={Many} intro={`Everyone on file: contact details, appointments and accounts. Your AI team uses the same records.`} action={<AddButton label={`Add ${one}`} onClick={() => setAdding(true)} />} />

      {adding && <AddClient one={one} onClose={() => setAdding(false)} onAdded={(id) => { invalidateCached('/api/clients', '/api/records'); router.push(`/dashboard/clients/${id}`) }} />}

      <div className="space-y-3">
        <div className="relative max-w-md">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-neutral-400" aria-hidden="true" />
          <label htmlFor="client-search" className="sr-only">Search {many}</label>
          <input id="client-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, email or phone" className={`${fieldClass} pl-12`} />
        </div>
        <Chips label={`Which ${many}`} value={show} onChange={setShow} options={[{ value: 'all', label: 'Everyone' }, { value: 'lead', label: 'New enquiries' }, { value: 'active', label: 'Active' }, { value: 'inactive', label: 'Not active' }]} />
      </div>

      {loading ? (
        <Loading label={`Loading ${many}`} className="space-y-3">
          {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-20 rounded-[1.75rem]" />)}
        </Loading>
      ) : error && !data ? (
        <p className="text-neutral-700 dark:text-neutral-300">{Many} couldn&apos;t be loaded. Check your connection and refresh the page.</p>
      ) : !data?.data.length ? (
        <Panel><p className="text-neutral-600 dark:text-neutral-400">{search ? `Nobody matches “${search}”.` : `No ${many} here yet.`}</p></Panel>
      ) : (
        <ul className="space-y-3" aria-label={Many}>
          {data.data.map((c) => (
            <li key={c.id}>
              <Link href={`/dashboard/clients/${c.id}`} className="group flex flex-wrap items-center gap-x-6 gap-y-2 rounded-[1.75rem] bg-white/75 dark:bg-neutral-900/60 shadow-[0_1px_2px_rgb(15_23_42/0.04),0_10px_30px_-12px_rgb(15_23_42/0.14)] px-5 py-4 hover:bg-white dark:hover:bg-neutral-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="flex flex-wrap items-center gap-2 text-lg font-semibold text-neutral-900 dark:text-neutral-50">{c.firstName} {c.lastName} {c.status !== 'active' && <StateBadge state={c.status} />}</p>
                  <p className="text-sm text-neutral-600 dark:text-neutral-400 flex items-center gap-1.5">{c.phone ? <><Phone className="w-3.5 h-3.5" aria-hidden="true" />{c.phone}</> : c.email ?? 'No contact details'}</p>
                </div>
                <div className="text-sm text-neutral-600 dark:text-neutral-400 basis-48">
                  {c.nextAppointment ? <>Next: <span className="text-neutral-900 dark:text-neutral-100">{dayLabel(c.nextAppointment.startsAt, true)}</span></> : 'No upcoming appointment'}
                </div>
                <div className="flex items-center gap-3 ml-auto">
                  {c.owing > 0 ? <span className={c.overdue ? 'font-semibold text-amber-700 dark:text-amber-400' : 'text-neutral-800 dark:text-neutral-200'}>{money(c.owing)} {c.overdue ? 'overdue' : 'owing'}</span> : <span className="text-sm text-neutral-500">Nothing owing</span>}
                  <ChevronRight className="w-5 h-5 text-neutral-400 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {data && data.pagination.total > data.data.length && <p className="text-sm text-neutral-500">Showing the first {data.data.length} of {data.pagination.total}. Search to find someone else.</p>}
    </div>
  )
}

function AddClient({ one, onClose, onAdded }: { one: string; onClose: () => void; onAdded: (id: string) => void }) {
  const [form, setForm] = useState({ firstName: '', lastName: '', phone: '', email: '', fund: '', summary: '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const res = await fetch('/api/clients', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) { setError(body.error ?? 'Could not add them'); return }
      onAdded(body.id)
    } finally {
      setSaving(false)
    }
  }
  return (
    <Panel title={`Add a ${one}`} action={<button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-2 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-white/10"><X className="w-5 h-5" /></button>}>
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <Field label="First name"><input required value={form.firstName} onChange={set('firstName')} className={fieldClass} autoFocus /></Field>
        <Field label="Last name"><input required value={form.lastName} onChange={set('lastName')} className={fieldClass} /></Field>
        <Field label="Phone"><input type="tel" value={form.phone} onChange={set('phone')} className={fieldClass} /></Field>
        <Field label="Email"><input type="email" value={form.email} onChange={set('email')} className={fieldClass} /></Field>
        <Field label="Health fund (optional)"><input value={form.fund} onChange={set('fund')} className={fieldClass} /></Field>
        <Field label="Notes (optional)" hint="Practical things only, like “prefers mornings”."><input value={form.summary} onChange={set('summary')} className={fieldClass} /></Field>
        {error && <p role="alert" className="sm:col-span-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
        <div className="sm:col-span-2 flex justify-end gap-3">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" isLoading={saving}>Add {one}</Button>
        </div>
      </form>
    </Panel>
  )
}
