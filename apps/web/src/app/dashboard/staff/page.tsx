'use client'

import { useState } from 'react'
import { useSession } from 'next-auth/react'
import { KeyRound, Trash2, X } from 'lucide-react'
import { Button } from '@ai-workforce/ui'
import { invalidateCached, useCached } from '../../../lib/use-cached'
import { Loading, Skeleton } from '../../../components/Skeleton'
import { AddButton, Field, PageHeader, Panel, fieldClass } from '../records-ui'

interface StaffMember { id: string; name: string | null; email: string; role: string; createdAt: string }

const ROLES: Record<string, { label: string; detail: string }> = {
  CUSTOMER_ADMIN: { label: 'Practice manager', detail: 'Everything, including staff and settings' },
  CUSTOMER_STAFF: { label: 'Reception', detail: 'Patients, accounts, reports and the AI team; not staff or settings' },
}
const URL = '/api/users?pageSize=100'

/** Staff (practice managers only): who can sign in, what they can do, password resets. */
export default function StaffPage() {
  const { data: session } = useSession()
  const me = session?.user as { id?: string; role?: string } | undefined
  const isManager = me?.role === 'CUSTOMER_ADMIN' || me?.role === 'PLATFORM_ADMIN' || me?.role === 'PLATFORM_OPERATOR'
  const { data, loading, error } = useCached<{ data: StaffMember[] }>(isManager ? URL : null)
  const [adding, setAdding] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const refresh = () => invalidateCached('/api/users')

  if (session && !isManager) {
    return <div className="max-w-3xl space-y-4"><PageHeader title="Staff" /><Panel><p className="text-neutral-700 dark:text-neutral-300">Only a practice manager can manage staff.</p></Panel></div>
  }

  const staff = (data?.data ?? []).filter((u) => u.role in ROLES)
  return (
    <div className="space-y-6 max-w-3xl">
      <PageHeader title="Staff" intro="Who can sign in, and what they can see." action={<AddButton label="Add staff" onClick={() => setAdding(true)} />} />
      {message && <p role="status" className="rounded-2xl bg-green-50 dark:bg-green-900/20 px-4 py-3 text-green-900 dark:text-green-200">{message}</p>}
      {adding && <AddStaff onClose={() => setAdding(false)} onAdded={(m) => { setAdding(false); setMessage(m); refresh() }} />}
      {loading ? (
        <Loading label="Loading staff" className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 rounded-[1.75rem]" />)}</Loading>
      ) : error && !data ? (
        <p className="text-neutral-700 dark:text-neutral-300">Staff couldn&apos;t be loaded. Check your connection and refresh the page.</p>
      ) : (
        <ul className="space-y-3">
          {staff.map((u) => <StaffRow key={u.id} user={u} isMe={u.id === me?.id} onChanged={(m) => { setMessage(m); refresh() }} />)}
        </ul>
      )}
    </div>
  )
}

function StaffRow({ user, isMe, onChanged }: { user: StaffMember; isMe: boolean; onChanged: (message: string) => void }) {
  const [resetting, setResetting] = useState(false)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const name = user.name || user.email
  const call = async (method: 'PUT' | 'DELETE', body: Record<string, unknown> | null, done: string) => {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(`/api/users/${user.id}`, { method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) })
      const out = await res.json().catch(() => ({}))
      if (!res.ok) { setError(out.error === 'Validation error' ? 'Check the details (passwords need at least 8 characters).' : out.error ?? 'That didn’t work'); return }
      setResetting(false)
      setPassword('')
      onChanged(done)
    } finally {
      setBusy(false)
    }
  }
  return (
    <li className="rounded-[1.75rem] bg-white/75 dark:bg-neutral-900/60 shadow-[0_1px_2px_rgb(15_23_42/0.04),0_10px_30px_-12px_rgb(15_23_42/0.14)] px-5 py-4 space-y-3">
      <div className="flex flex-wrap items-center gap-4">
        <div className="min-w-0 flex-1 basis-56">
          <p className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">{name}{isMe && <span className="ml-2 text-sm font-normal text-neutral-500">(you)</span>}</p>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 break-all">{user.email}</p>
        </div>
        <label className="text-sm">
          <span className="sr-only">Role for {name}</span>
          <select value={user.role} disabled={isMe || busy} onChange={(e) => call('PUT', { role: e.target.value }, `${name} is now ${ROLES[e.target.value].label.toLowerCase()}.`)} className={`${fieldClass} w-48`} title={isMe ? 'You can’t change your own role' : ROLES[user.role].detail}>
            {Object.entries(ROLES).map(([value, r]) => <option key={value} value={value}>{r.label}</option>)}
          </select>
        </label>
        <div className="flex gap-1">
          <button type="button" onClick={() => setResetting((r) => !r)} aria-label={`Set a new password for ${name}`} title="Set a new password" className="inline-flex h-10 w-10 items-center justify-center rounded-full text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/10"><KeyRound className="w-5 h-5" /></button>
          {!isMe && <button type="button" onClick={() => { if (window.confirm(`Remove ${name}? They won't be able to sign in.`)) void call('DELETE', null, `${name} was removed.`) }} aria-label={`Remove ${name}`} title="Remove" className="inline-flex h-10 w-10 items-center justify-center rounded-full text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20"><Trash2 className="w-5 h-5" /></button>}
        </div>
      </div>
      {resetting && (
        <form onSubmit={(e) => { e.preventDefault(); void call('PUT', { password }, `${name}'s password was changed. Let them know the new one.`) }} className="flex flex-wrap items-end gap-2">
          <Field label="New password" hint="At least 8 characters."><input type="text" autoComplete="new-password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} className={`${fieldClass} w-64`} /></Field>
          <Button type="submit" isLoading={busy}>Save password</Button>
        </form>
      )}
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
    </li>
  )
}

function AddStaff({ onClose, onAdded }: { onClose: () => void; onAdded: (message: string) => void }) {
  const { data: session } = useSession()
  const [form, setForm] = useState({ name: '', email: '', role: 'CUSTOMER_STAFF', password: '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const res = await fetch('/api/users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, tenantId: (session?.user as { tenantId?: string } | undefined)?.tenantId }) })
      const out = await res.json().catch(() => ({}))
      if (!res.ok) { setError(out.error === 'Validation error' ? 'Check the details (passwords need at least 8 characters).' : out.error ?? 'Could not add them'); return }
      onAdded(`${form.name || form.email} can now sign in. Give them their password.`)
    } finally {
      setSaving(false)
    }
  }
  return (
    <Panel title="Add staff" action={<button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-2 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-white/10"><X className="w-5 h-5" /></button>}>
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <Field label="Name"><input required value={form.name} onChange={set('name')} className={fieldClass} autoFocus /></Field>
        <Field label="Email (they sign in with it)"><input required type="email" value={form.email} onChange={set('email')} className={fieldClass} /></Field>
        <Field label="Role" hint={ROLES[form.role].detail}>
          <select value={form.role} onChange={set('role')} className={fieldClass}>
            {Object.entries(ROLES).map(([value, r]) => <option key={value} value={value}>{r.label}</option>)}
          </select>
        </Field>
        <Field label="Password" hint="At least 8 characters. They can be given a new one any time."><input required type="text" autoComplete="new-password" minLength={8} value={form.password} onChange={set('password')} className={fieldClass} /></Field>
        {error && <p role="alert" className="sm:col-span-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
        <div className="sm:col-span-2 flex justify-end gap-3">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" isLoading={saving}>Add</Button>
        </div>
      </form>
    </Panel>
  )
}
