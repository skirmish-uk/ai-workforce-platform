'use client'

import { useState } from 'react'
import { Button } from '@ai-workforce/ui'
import { fieldClass, money } from '../records-ui'

/** "Record payment" on an invoice: opens a small form for the amount (the full balance by default) and how it was paid. */
export function RecordPayment({ invoiceId, owing, onRecorded }: { invoiceId: string; owing: number; onRecorded: () => void }) {
  const [open, setOpen] = useState(false)
  const [amount, setAmount] = useState(owing.toFixed(2))
  const [method, setMethod] = useState('card')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!open) return <Button size="sm" variant="outline" onClick={() => { setAmount(owing.toFixed(2)); setOpen(true) }}>Record payment</Button>
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const res = await fetch(`/api/accounts/${invoiceId}/payments`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ amount: Number(amount), method }) })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) { setError(body.error ?? 'Could not record it'); return }
      setOpen(false)
      onRecorded()
    } finally {
      setSaving(false)
    }
  }
  return (
    <form onSubmit={save} className="basis-full flex flex-wrap items-end gap-2">
      <label className="space-y-1">
        <span className="block text-xs text-neutral-600 dark:text-neutral-400">Amount (owing {money(owing)})</span>
        <input type="number" inputMode="decimal" step="0.01" min="0.01" max={owing} value={amount} onChange={(e) => setAmount(e.target.value)} className={`${fieldClass} w-36`} required />
      </label>
      <label className="space-y-1">
        <span className="block text-xs text-neutral-600 dark:text-neutral-400">Paid by</span>
        <select value={method} onChange={(e) => setMethod(e.target.value)} className={`${fieldClass} w-40`}>
          <option value="card">Card</option>
          <option value="cash">Cash</option>
          <option value="bank_transfer">Bank transfer</option>
          <option value="health_fund">Health fund</option>
        </select>
      </label>
      <Button type="submit" isLoading={saving}>Save</Button>
      <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
      {error && <p role="alert" className="basis-full text-sm text-red-600 dark:text-red-400">{error}</p>}
    </form>
  )
}
