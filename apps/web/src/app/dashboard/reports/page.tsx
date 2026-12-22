'use client'

import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useCached } from '../../../lib/use-cached'
import { Loading, Skeleton } from '../../../components/Skeleton'
import { PageHeader, Panel, Stat, money, useTerms } from '../records-ui'

interface Report {
  month: string
  appointments: { total: number; completed: number; booked: number; cancelled: number; noShows: number }
  money: { received: number; invoiced: number; invoices: number; byMethod: Array<{ method: string; amount: number }>; owingNow: number; overdueNow: number }
  newClients: number
  aiTeam: { calls: number; jobsDone: number }
}

const METHODS: Record<string, string> = { card: 'Card', cash: 'Cash', bank_transfer: 'Bank transfer', health_fund: 'Health funds' }

function shift(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + by, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }

/** Reports: one month in plain numbers, with the previous and next month a tap away. */
export default function ReportsPage() {
  const { many } = useTerms()
  const [month, setMonth] = useState(thisMonth)
  const { data, loading, error } = useCached<Report>(`/api/reports?month=${month}`)
  const label = new Date(`${month}-01T12:00:00`).toLocaleDateString('en-AU', { month: 'long', year: 'numeric' })
  const isCurrent = month === thisMonth()

  return (
    <div className="space-y-6 max-w-5xl">
      <PageHeader title="Reports" intro="How the month went, in plain numbers." />

      <div className="flex items-center gap-3" role="group" aria-label="Month">
        <button type="button" onClick={() => setMonth((m) => shift(m, -1))} aria-label="Previous month" className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/75 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15"><ChevronLeft className="w-5 h-5" /></button>
        <p className="text-xl font-semibold text-neutral-900 dark:text-neutral-50 min-w-[10rem] text-center" aria-live="polite">{label}</p>
        <button type="button" onClick={() => setMonth((m) => shift(m, 1))} disabled={isCurrent} aria-label="Next month" className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/75 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15 disabled:opacity-40"><ChevronRight className="w-5 h-5" /></button>
      </div>

      {!data ? (
        error ? <p className="text-neutral-700 dark:text-neutral-300">The report couldn&apos;t be loaded. Check your connection and refresh the page.</p> : loading ? (
          <Loading label="Loading the report" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-32 rounded-[1.75rem]" />)}</Loading>
        ) : null
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Stat label="Money received" value={money(data.money.received)} detail={data.money.byMethod.length ? data.money.byMethod.map((b) => `${METHODS[b.method] ?? b.method} ${money(b.amount)}`).join(' · ') : 'Nothing received'} tone="good" />
            <Stat label="Invoiced" value={money(data.money.invoiced)} detail={`${data.money.invoices} invoice${data.money.invoices === 1 ? '' : 's'}`} />
            <Stat label="Owed to you now" value={money(data.money.owingNow)} detail={data.money.overdueNow > 0 ? `${money(data.money.overdueNow)} of it overdue` : 'Nothing overdue'} tone={data.money.overdueNow > 0 ? 'warn' : undefined} />
            <Stat label="Appointments" value={String(data.appointments.total)} detail={`${data.appointments.completed} done · ${data.appointments.booked} booked · ${data.appointments.cancelled} cancelled · ${data.appointments.noShows} didn’t come`} />
            <Stat label={`New ${many}`} value={String(data.newClients)} />
            <Stat label="Your AI team" value={`${data.aiTeam.jobsDone} job${data.aiTeam.jobsDone === 1 ? "" : "s"} done`} detail={`${data.aiTeam.calls} phone call${data.aiTeam.calls === 1 ? '' : 's'} answered`} />
          </div>
          {data.appointments.total === 0 && data.money.received === 0 && <Panel><p className="text-neutral-600 dark:text-neutral-400">Nothing recorded for {label} yet.</p></Panel>}
        </>
      )}
    </div>
  )
}
