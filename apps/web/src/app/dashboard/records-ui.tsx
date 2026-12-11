'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import clsx from 'clsx'
import { Plus } from 'lucide-react'
import { useCached } from '../../lib/use-cached'

/** Shared by Patients, Accounts, Reports and Staff: plain, large, the same look on each. */

export interface RecordsInfo { terms: { one: string; many: string }; overdueInvoices: number; isManager: boolean; timeZone?: string }

/**
 * The business's time zone for dates and times (an appointment at 9am in Sydney reads 9am to
 * anyone, wherever their computer is). Set by useTerms, which every records page calls first.
 */
let displayTimeZone: string | undefined

/** What the business calls its clients ("patients"), capitalised for headings. */
export function useTerms() {
  const { data } = useCached<RecordsInfo>('/api/records')
  if (data?.timeZone) displayTimeZone = data.timeZone
  const one = data?.terms.one ?? 'patient'
  const many = data?.terms.many ?? 'patients'
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
  return { one, many, One: cap(one), Many: cap(many), info: data }
}

const AUD = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' })
export const money = (dollars: number) => AUD.format(dollars)

export function dayLabel(iso: string | Date | null | undefined, withTime = false): string {
  if (!iso) return '—'
  const d = new Date(iso)
  try {
    return d.toLocaleString('en-AU', { timeZone: displayTimeZone, weekday: withTime ? 'short' : undefined, day: 'numeric', month: 'short', year: 'numeric', ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}) })
  } catch {
    return d.toLocaleString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })
  }
}

/** "Today, 10:00 am", "Tomorrow, 3:00 pm" or "Mon 14 Dec, 8:00 am", in the business's time zone. */
export function whenLabel(iso: string | Date): string {
  const d = new Date(iso)
  const tz = displayTimeZone
  const dayKey = (x: Date) => x.toLocaleDateString('en-CA', { timeZone: tz })
  const time = d.toLocaleTimeString('en-AU', { timeZone: tz, hour: 'numeric', minute: '2-digit' })
  const today = new Date()
  const tomorrow = new Date(today.getTime() + 86_400_000)
  if (dayKey(d) === dayKey(today)) return `Today, ${time}`
  if (dayKey(d) === dayKey(tomorrow)) return `Tomorrow, ${time}`
  return `${d.toLocaleDateString('en-AU', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' })}, ${time}`
}

export function PageHeader({ title, intro, action }: { title: string; intro?: string; action?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-3xl font-bold text-neutral-900 dark:text-neutral-50">{title}</h1>
        {intro && <p className="text-lg text-neutral-600 dark:text-neutral-400 mt-2">{intro}</p>}
      </div>
      {action}
    </div>
  )
}

/** A round + on narrow screens; its label joins it once there's room. */
export function AddButton({ label, onClick, href }: { label: string; onClick?: () => void; href?: string }) {
  const className = 'inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-primary-600 text-white font-medium shadow-sm hover:bg-primary-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2 h-12 w-12 sm:h-auto sm:w-auto sm:px-5 sm:py-2.5'
  const inner = <><Plus className="w-6 h-6 sm:w-4 sm:h-4" aria-hidden="true" /><span className="hidden sm:inline">{label}</span></>
  return href
    ? <Link href={href} aria-label={label} title={label} className={className}>{inner}</Link>
    : <button type="button" onClick={onClick} aria-label={label} title={label} className={className}>{inner}</button>
}

/** A row of pill filters; one is chosen. */
export function Chips<T extends string>({ value, options, onChange, label }: { value: T; options: Array<{ value: T; label: string }>; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={clsx('rounded-full px-4 py-2 text-sm font-medium transition-colors', value === o.value ? 'bg-primary-600 text-white' : 'bg-white/70 dark:bg-white/10 text-neutral-700 dark:text-neutral-200 hover:bg-white dark:hover:bg-white/15')}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Panel({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={clsx('rounded-[1.75rem] bg-white/75 dark:bg-neutral-900/60 shadow-[0_1px_2px_rgb(15_23_42/0.04),0_10px_30px_-12px_rgb(15_23_42/0.14)] p-5 sm:p-6', className)}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3 mb-4">
          {title && <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

export function Stat({ label, value, detail, tone }: { label: string; value: string; detail?: string; tone?: 'warn' | 'good' }) {
  return (
    <div className="rounded-[1.75rem] bg-white/75 dark:bg-neutral-900/60 shadow-[0_1px_2px_rgb(15_23_42/0.04),0_10px_30px_-12px_rgb(15_23_42/0.14)] p-6">
      <p className="text-base text-neutral-600 dark:text-neutral-400">{label}</p>
      <p className={clsx('text-3xl sm:text-4xl font-bold mt-1 tabular-nums', tone === 'warn' ? 'text-amber-700 dark:text-amber-400' : tone === 'good' ? 'text-green-700 dark:text-green-400' : 'text-neutral-900 dark:text-neutral-50')}>{value}</p>
      {detail && <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">{detail}</p>}
    </div>
  )
}

export const fieldClass = 'w-full px-4 py-2.5 border border-neutral-300 dark:border-neutral-600 rounded-2xl bg-white dark:bg-neutral-800 text-base text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500'

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium text-neutral-800 dark:text-neutral-200">{label}</span>
      {children}
      {hint && <span className="block text-xs text-neutral-500 dark:text-neutral-400">{hint}</span>}
    </label>
  )
}

export function StateBadge({ state }: { state: 'paid' | 'overdue' | 'open' | 'void' | string }) {
  const map: Record<string, [string, string]> = {
    paid: ['Paid', 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200'],
    overdue: ['Overdue', 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200'],
    open: ['Owing', 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200'],
    void: ['Cancelled', 'bg-neutral-200 text-neutral-700 dark:bg-white/10 dark:text-neutral-300'],
    lead: ['New enquiry', 'bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-200'],
    active: ['Active', 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200'],
    inactive: ['Not active', 'bg-neutral-200 text-neutral-700 dark:bg-white/10 dark:text-neutral-300'],
    booked: ['Booked', 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200'],
    completed: ['Done', 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200'],
    cancelled: ['Cancelled', 'bg-neutral-200 text-neutral-700 dark:bg-white/10 dark:text-neutral-300'],
    no_show: ['Didn’t come', 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200'],
  }
  const [text, cls] = map[state] ?? [state, 'bg-neutral-200 text-neutral-700']
  return <span className={clsx('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap', cls)}>{text}</span>
}
