'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { AlertTriangle, ArrowRight, CheckCircle2, CircleDashed, Clock, Lightbulb, Phone, Sparkles, UserRound, Workflow, XCircle } from 'lucide-react'
import { formatDateTime } from '@ai-workforce/ui'
import { useViewMode } from './view-mode'
import { TEAM_URL } from './TeamCards'
import { money as aud, useTerms, whenLabel } from './records-ui'
import { useCached } from '../../lib/use-cached'
import { Loading, Skeleton } from '../../components/Skeleton'

interface Impact {
  days: number
  tasks: { total: number; finished: number; toPerson: number; failed: number }
  minutesSaved: number
  medianSeconds: number | null
  callAnswerSeconds: number | null
  costUsd: number
  costPerTaskUsd: number | null
  calls: number
  cases: { total: number; done: number }
  waiting: { approvals: number; handovers: number; memories: number }
  learned: { total: number; byAgents: number; byStaff: number; lessons: number }
  improvements: { promoted: number; rolledBack: number; latest: Array<{ at: string; agentName: string; summary: string }> }
  daily: Array<{ day: string; finished: number; minutesSaved: number }>
  agents: Array<{ id: string; name: string; role: string; tasks: number; finished: number; minutesSaved: number; costUsd: number; minutesPerTask: number }>
  activity: Array<{ at: string; agentId: string; agentName: string; kind: 'voice' | 'case' | 'schedule' | 'task'; summary: string; status: string; caseId?: string }>
}

const RANGES = [{ days: 1, label: 'Today' }, { days: 7, label: '7 days' }, { days: 30, label: '30 days' }]

const STATUS: Record<string, { label: string; icon: typeof CheckCircle2; className: string }> = {
  completed: { label: 'Done', icon: CheckCircle2, className: 'text-green-600 dark:text-green-400' },
  partial: { label: 'Partly done', icon: CheckCircle2, className: 'text-green-600 dark:text-green-400' },
  approval_required: { label: 'Ready for your approval', icon: Clock, className: 'text-amber-600 dark:text-amber-400' },
  needs_clarification: { label: 'Asked a question', icon: CircleDashed, className: 'text-amber-600 dark:text-amber-400' },
  escalated: { label: 'Handed to a person', icon: UserRound, className: 'text-amber-600 dark:text-amber-400' },
  failed: { label: 'Stopped', icon: XCircle, className: 'text-red-600 dark:text-red-400' },
  blocked: { label: 'Blocked', icon: XCircle, className: 'text-red-600 dark:text-red-400' },
}

const first = (name: string) => name.split(/\s+[-–]\s+/)[0]

function hours(minutes: number): string {
  if (minutes < 60) return `${minutes} min`
  const h = minutes / 60
  return `${h < 10 ? h.toFixed(1) : Math.round(h)} h`
}

function money(usd: number | null): string {
  if (usd === null) return 'n/a'
  if (usd === 0) return '$0'
  return usd < 0.01 ? `${(usd * 100).toFixed(2)}¢` : `$${usd.toFixed(2)}`
}

function Tile({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800 p-5">
      <p className="text-sm text-neutral-500 dark:text-neutral-400">{label}</p>
      <p className="text-3xl font-bold text-neutral-900 dark:text-neutral-50 mt-1 tabular-nums">{value}</p>
      <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">{detail}</p>
    </div>
  )
}

/** Tasks finished per day: one series, bars from a zero baseline, hover for the day's numbers. */
function DailyChart({ daily }: { daily: Impact['daily'] }) {
  const [hover, setHover] = useState<number | null>(null)
  const max = Math.max(1, ...daily.map((d) => d.finished))
  const width = 640
  const height = 220
  const pad = { top: 12, bottom: 22, left: 28, right: 4 }
  const slot = (width - pad.left - pad.right) / daily.length
  const bar = Math.max(3, Math.min(28, slot - 2))
  const y = (v: number) => pad.top + (height - pad.top - pad.bottom) * (1 - v / max)
  const label = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })
  const tickEvery = Math.ceil(daily.length / 7)
  const h = hover === null ? null : daily[hover]
  return (
    <figure className="relative">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto" role="img" aria-label="Tasks finished per day" onMouseLeave={() => setHover(null)}>
        {[0, Math.round(max / 2), max].filter((v, i, all) => all.indexOf(v) === i).map((v) => (
          <g key={v}>
            <line x1={pad.left} x2={width - pad.right} y1={y(v)} y2={y(v)} className="stroke-neutral-200 dark:stroke-neutral-800" strokeWidth={1} />
            <text x={pad.left - 6} y={y(v) + 3} textAnchor="end" className="fill-neutral-500 text-[10px] tabular-nums">{v}</text>
          </g>
        ))}
        {daily.map((d, i) => {
          const x = pad.left + i * slot + (slot - bar) / 2
          const top = y(d.finished)
          const base = y(0)
          const r = Math.min(4, bar / 2, base - top)
          return (
            <g key={d.day} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0} aria-label={`${label(d.day)}: ${d.finished} tasks finished`}>
              <rect x={pad.left + i * slot} y={pad.top} width={slot} height={base - pad.top} fill="transparent" />
              {d.finished > 0 && (
                <path d={`M${x},${base} V${top + r} Q${x},${top} ${x + r},${top} H${x + bar - r} Q${x + bar},${top} ${x + bar},${top + r} V${base} Z`} fill="#0284c7" opacity={hover === null || hover === i ? 1 : 0.55} />
              )}
              {i % tickEvery === 0 && <text x={x + bar / 2} y={height - 6} textAnchor="middle" className="fill-neutral-500 text-[10px]">{label(d.day)}</text>}
            </g>
          )
        })}
      </svg>
      {h && hover !== null && (
        <div className="pointer-events-none absolute top-0 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-2 text-xs shadow-sm" style={{ left: `min(calc(${((pad.left + hover * slot + slot / 2) / width) * 100}% - 4rem), calc(100% - 8rem))` }}>
          <p className="font-medium text-neutral-900 dark:text-neutral-100">{label(h.day)}</p>
          <p className="text-neutral-600 dark:text-neutral-300 tabular-nums whitespace-nowrap">{h.finished} finished · {hours(h.minutesSaved)} saved</p>
        </div>
      )}
      <table className="sr-only">
        <caption>Tasks finished and time saved per day</caption>
        <thead><tr><th>Day</th><th>Finished</th><th>Minutes saved</th></tr></thead>
        <tbody>{daily.map((d) => <tr key={d.day}><td>{d.day}</td><td>{d.finished}</td><td>{d.minutesSaved}</td></tr>)}</tbody>
      </table>
    </figure>
  )
}

/**
 * Dashboard home: what the AI team did and what it was worth (GET /api/impact; docs/IMPACT.md).
 * Time saved is each agent's manual-effort estimate per finished task, said next to the number.
 */
export default function DashboardPage() {
  const { data: session } = useSession()
  const [days, setDays] = useState(7)
  // Cached: coming back to Home shows the last numbers at once and refreshes them quietly.
  const { data: cached, error: loadError } = useCached<Impact>(`/api/impact?days=${days}`, { refreshMs: 30_000 })
  const data = cached ?? null
  const error = loadError && !data ? loadError.message : null


  const waiting = data ? data.waiting.approvals + data.waiting.handovers + data.waiting.memories : 0
  const period = days === 1 ? 'today' : `in the last ${days} days`
  const { advanced } = useViewMode()
  // The simple view always shows this week, whatever period the advanced view was set to.
  const { data: simpleData } = useCached<Impact>(advanced ? null : '/api/impact?days=7', { refreshMs: 30_000 })

  if (!advanced) return <SimpleHome name={session?.user?.name?.split(' ')[0]} data={simpleData ?? null} />

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-neutral-900 dark:text-neutral-50">Welcome back, {session?.user?.name?.split(' ')[0] || 'there'}</h1>
          <p className="text-neutral-600 dark:text-neutral-400 mt-1">What your AI team did {period}.</p>
        </div>
        <div className="inline-flex rounded-lg border border-neutral-200 dark:border-neutral-800 p-0.5 bg-white dark:bg-neutral-900" role="group" aria-label="Period">
          {RANGES.map((r) => (
            <button key={r.days} onClick={() => setDays(r.days)} aria-pressed={days === r.days} className={`px-3 py-1.5 text-sm rounded-md ${days === r.days ? 'bg-primary-600 text-white' : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'}`}>{r.label}</button>
          ))}
        </div>
      </div>

      {error && <p className="text-sm text-red-600 dark:text-red-400" role="alert">{error}</p>}
      {!data ? (
        error ? null : (
          <Loading label="Loading the numbers" className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32 rounded-[1.75rem]" />)}</div>
            <Skeleton className="h-64 rounded-[1.75rem]" />
          </Loading>
        )
      ) : (
        <>
          {waiting > 0 && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4" aria-hidden="true" />
              <span className="font-medium">Waiting for you:</span>
              {data.waiting.approvals > 0 && <Link href="/dashboard/approvals" className="underline">{data.waiting.approvals} to approve</Link>}
              {data.waiting.handovers > 0 && <Link href="/dashboard/approvals#handovers" className="underline">{data.waiting.handovers} handed to a person</Link>}
              {data.waiting.memories > 0 && <Link href="/dashboard/memory" className="underline">{data.waiting.memories} thing{data.waiting.memories === 1 ? '' : 's'} learned to confirm</Link>}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Tile label="Tasks finished" value={String(data.tasks.finished)} detail={`${data.tasks.total} taken on${data.calls ? `, including ${data.calls} call${data.calls === 1 ? '' : 's'}` : ''}${data.tasks.toPerson ? `; ${data.tasks.toPerson} handed to a person` : ''}`} />
            <Tile label="Time saved (estimate)" value={hours(data.minutesSaved)} detail="Each agent's minutes per task, the time a person would take" />
            <Tile label="Typical time to finish" value={data.medianSeconds === null ? 'n/a' : data.medianSeconds < 90 ? `${Math.round(data.medianSeconds)} s` : `${Math.round(data.medianSeconds / 60)} min`} detail={`Median, from the request to the answer${data.callAnswerSeconds !== null ? `; on calls, answers in ${data.callAnswerSeconds.toFixed(1)} s` : ''}`} />
            <Tile label="Cost per task" value={money(data.costPerTaskUsd)} detail={`${money(data.costUsd)} in model costs ${period}`} />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <section className="min-w-0 lg:col-span-2 bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800 p-5" aria-labelledby="daily-heading">
              <h2 id="daily-heading" className="text-sm font-semibold text-neutral-900 dark:text-neutral-50">Tasks finished per day</h2>
              {data.tasks.total ? <DailyChart daily={data.daily} /> : <p className="mt-6 mb-4 text-sm text-neutral-500">No work yet {period}. Give the team something on <Link href="/dashboard/cases" className="underline">Team cases</Link>.</p>}
            </section>

            <section className="bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800 p-5 space-y-4" aria-labelledby="growing-heading">
              <h2 id="growing-heading" className="text-sm font-semibold text-neutral-900 dark:text-neutral-50">Getting better</h2>
              <div className="flex items-start gap-3">
                <Lightbulb className="w-5 h-5 text-primary-600 mt-0.5" aria-hidden="true" />
                <p className="text-sm text-neutral-700 dark:text-neutral-300"><Link href="/dashboard/memory" className="font-semibold tabular-nums hover:underline">{data.learned.total} thing{data.learned.total === 1 ? '' : 's'} learned</Link> about the business{data.learned.total ? ` (${data.learned.byAgents} by agents while working, ${data.learned.byStaff} from staff${data.learned.lessons ? `, ${data.learned.lessons} lessons from rejected work` : ''})` : ''}.</p>
              </div>
              <div className="flex items-start gap-3">
                <Sparkles className="w-5 h-5 text-primary-600 mt-0.5" aria-hidden="true" />
                <div className="text-sm text-neutral-700 dark:text-neutral-300">
                  <p><Link href="/dashboard/improvements" className="font-semibold tabular-nums hover:underline">{data.improvements.promoted} tested improvement{data.improvements.promoted === 1 ? '' : 's'}</Link> went live{data.improvements.rolledBack ? `, ${data.improvements.rolledBack} rolled back` : ''}.</p>
                  {data.improvements.latest.slice(0, 2).map((l) => <p key={l.at} className="mt-1 text-xs text-neutral-500">{first(l.agentName)}: {l.summary}</p>)}
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Workflow className="w-5 h-5 text-primary-600 mt-0.5" aria-hidden="true" />
                <p className="text-sm text-neutral-700 dark:text-neutral-300"><Link href="/dashboard/cases" className="font-semibold tabular-nums hover:underline">{data.cases.total} team case{data.cases.total === 1 ? '' : 's'}</Link>{data.cases.total ? `, ${data.cases.done} done` : ''}: work passed between agents.</p>
              </div>
            </section>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
            <section className="min-w-0 lg:col-span-3 bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800" aria-labelledby="activity-heading">
              <div className="px-5 pt-5 pb-2 flex items-center justify-between">
                <h2 id="activity-heading" className="text-sm font-semibold text-neutral-900 dark:text-neutral-50">Latest work</h2>
                <Link href="/dashboard/cases" className="text-xs text-primary-600 inline-flex items-center gap-1">Team cases <ArrowRight className="w-3 h-3" /></Link>
              </div>
              {data.activity.length === 0 ? <p className="px-5 pb-5 text-sm text-neutral-500">Nothing yet.</p> : (
                <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
                  {data.activity.map((a, i) => {
                    const s = STATUS[a.status] ?? STATUS.failed
                    const Icon = s.icon
                    return (
                      <li key={i} className="px-5 py-3 flex gap-3">
                        {a.kind === 'voice' ? <Phone className="w-4 h-4 mt-0.5 text-neutral-400" aria-label="Call" /> : <Icon className={`w-4 h-4 mt-0.5 ${s.className}`} aria-hidden="true" />}
                        <div className="min-w-0 flex-1">
                          <p className="text-sm text-neutral-900 dark:text-neutral-100 truncate">
                            <Link href={a.kind === 'case' && a.caseId ? `/dashboard/cases#${a.caseId}` : `/dashboard/agents/${a.agentId}`} className="font-medium hover:underline">{first(a.agentName)}</Link>
                            <span className="text-neutral-600 dark:text-neutral-400"> · {a.kind === 'voice' ? 'call: ' : ''}{a.summary || '(no message)'}</span>
                          </p>
                          <p className="text-xs text-neutral-500"><span className={s.className}>{a.kind === 'voice' && a.status === 'completed' ? 'Answered' : s.label}</span> · {formatDateTime(a.at)}</p>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>

            <section className="lg:col-span-2 bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800 p-5" aria-labelledby="agents-heading">
              <h2 id="agents-heading" className="text-sm font-semibold text-neutral-900 dark:text-neutral-50 mb-3">By agent</h2>
              {data.agents.length === 0 ? <p className="text-sm text-neutral-500">No work yet {period}.</p> : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-neutral-500"><th className="font-normal pb-2">Agent</th><th className="font-normal pb-2 text-right">Finished</th><th className="font-normal pb-2 text-right">Saved</th><th className="font-normal pb-2 text-right">Cost</th></tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                    {data.agents.map((a) => (
                      <tr key={a.id}>
                        <td className="py-2"><Link href={`/dashboard/agents/${a.id}`} className="font-medium text-neutral-900 dark:text-neutral-100 hover:underline">{first(a.name)}</Link><span className="block text-xs text-neutral-500">{a.minutesPerTask} min per task</span></td>
                        <td className="py-2 text-right tabular-nums">{a.finished}</td>
                        <td className="py-2 text-right tabular-nums">{hours(a.minutesSaved)}</td>
                        <td className="py-2 text-right tabular-nums">{money(a.costUsd)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  )
}

function greeting(): string {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

/**
 * Home in the simple view: your day at a glance. What needs you, the next appointments, money
 * that's overdue, what the AI team did lately, and the week in numbers, plus one tap to call the
 * receptionist. The team itself (call or message anyone) is on "Your team", not repeated here.
 */
function SimpleHome({ name, data }: { name?: string; data: Impact | null }) {
  const decide = data ? data.waiting.approvals + data.waiting.handovers : 0
  // The server renders in UTC; the greeting goes by the viewer's own clock, so set it after hydration.
  const [hello, setHello] = useState('Hello')
  useEffect(() => setHello(greeting()), [])
  const { data: team } = useCached<{ data?: Array<{ id: string; name: string; role: string; status: string; config?: { voice?: { enabled?: boolean } } }> }>(TEAM_URL)
  const reception = team?.data?.find((a) => a.status !== 'ARCHIVED' && a.config?.voice?.enabled && /recept|front desk/i.test(`${a.name} ${a.role}`))
  const { data: upcoming, loading: loadingUpcoming } = useCached<{ data: Array<{ id: string; startsAt: string; kind: string; staffName: string | null; client: { id: string; firstName: string; lastName: string } }> }>('/api/appointments?day=upcoming', { refreshMs: 60_000 })
  const { data: accounts } = useCached<{ totals: { owing: number; overdue: number; overdueCount: number } }>('/api/accounts?show=overdue', { refreshMs: 60_000 })
  const { Many } = useTerms()
  const card = 'rounded-[1.75rem] bg-white/75 dark:bg-neutral-900/60 shadow-[0_1px_2px_rgb(15_23_42/0.04),0_10px_30px_-12px_rgb(15_23_42/0.14)] p-6'
  return (
    <div className="space-y-8 max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl sm:text-4xl font-bold text-neutral-900 dark:text-neutral-50">{hello}{name ? `, ${name}` : ''}</h1>
          <p className="text-lg text-neutral-600 dark:text-neutral-400 mt-2">Here&apos;s your day.</p>
        </div>
        {reception && (
          <Link href={`/dashboard/agents/${reception.id}?call=1`} className="inline-flex items-center gap-2 rounded-full bg-primary-600 px-6 py-3.5 text-base font-semibold text-white shadow-[0_10px_30px_-10px_rgb(2_132_199/0.6)] hover:bg-primary-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2">
            <Phone className="w-5 h-5" aria-hidden="true" />Call {reception.name.split(/\s+[-–]\s+/)[0]}, the receptionist
          </Link>
        )}
      </div>

      {!data ? (
        <Loading label="Checking what needs you"><Skeleton className="h-16 rounded-[1.75rem]" /></Loading>
      ) : decide > 0 ? (
        <Link href="/dashboard/approvals" className="flex flex-wrap items-center justify-between gap-4 rounded-[1.75rem] bg-amber-50 dark:bg-amber-900/20 px-6 py-5 shadow-[0_10px_30px_-12px_rgb(180_83_9/0.25)] hover:bg-amber-100 dark:hover:bg-amber-900/30">
          <span className="flex items-center gap-3 text-lg font-semibold text-amber-900 dark:text-amber-100">
            <AlertTriangle className="w-6 h-6 shrink-0" aria-hidden="true" />
            {decide === 1 ? '1 thing is waiting for you' : `${decide} things are waiting for you`}
          </span>
          <span className="inline-flex items-center gap-2 rounded-full bg-amber-600 px-5 py-2.5 text-base font-semibold text-white">Have a look<ArrowRight className="w-5 h-5" aria-hidden="true" /></span>
        </Link>
      ) : (
        <p className="flex items-center gap-3 rounded-[1.75rem] bg-green-50 dark:bg-green-900/20 px-6 py-4 text-lg text-green-900 dark:text-green-100">
          <CheckCircle2 className="w-6 h-6 shrink-0" aria-hidden="true" />Nothing needs you right now.
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <section aria-labelledby="upcoming-heading" className={`${card} lg:col-span-2`}>
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 id="upcoming-heading" className="text-xl font-semibold text-neutral-900 dark:text-neutral-50">Coming up</h2>
            <Link href="/dashboard/clients" className="text-sm font-medium text-primary-700 dark:text-primary-300 hover:underline">{Many}</Link>
          </div>
          {loadingUpcoming ? (
            <Loading label="Loading appointments" className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</Loading>
          ) : !upcoming?.data.length ? (
            <p className="text-neutral-600 dark:text-neutral-400">No appointments booked.</p>
          ) : (
            <ul className="space-y-2">
              {upcoming.data.map((a) => (
                <li key={a.id}>
                  <Link href={`/dashboard/clients/${a.client.id}`} className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 rounded-2xl px-3 py-2.5 hover:bg-white dark:hover:bg-white/5">
                    <span className="w-48 shrink-0 font-semibold text-neutral-900 dark:text-neutral-50 tabular-nums whitespace-nowrap">{whenLabel(a.startsAt)}</span>
                    <span className="text-neutral-800 dark:text-neutral-200">{a.client.firstName} {a.client.lastName}</span>
                    <span className="text-sm text-neutral-500 dark:text-neutral-400">{a.kind}{a.staffName ? ` · ${a.staffName}` : ''}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="money-heading" className={card}>
          <h2 id="money-heading" className="text-xl font-semibold text-neutral-900 dark:text-neutral-50 mb-4">Money</h2>
          {!accounts ? (
            <Loading label="Loading accounts"><Skeleton className="h-24" /></Loading>
          ) : (
            <div className="space-y-3">
              <p className="text-base text-neutral-600 dark:text-neutral-400">Overdue</p>
              <p className={`text-4xl font-bold tabular-nums ${accounts.totals.overdue > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-green-700 dark:text-green-400'}`}>{aud(accounts.totals.overdue)}</p>
              <p className="text-sm text-neutral-600 dark:text-neutral-400">{accounts.totals.overdueCount ? `${accounts.totals.overdueCount} invoice${accounts.totals.overdueCount === 1 ? '' : 's'} · ${aud(accounts.totals.owing)} owed in all` : 'Nothing overdue'}</p>
              <Link href="/dashboard/accounts" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary-700 dark:text-primary-300 hover:underline">Accounts<ArrowRight className="w-4 h-4" aria-hidden="true" /></Link>
            </div>
          )}
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section aria-labelledby="lately-heading" className={`${card} lg:col-span-2`}>
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 id="lately-heading" className="text-xl font-semibold text-neutral-900 dark:text-neutral-50">What your team did lately</h2>
            <Link href="/dashboard/agents" className="text-sm font-medium text-primary-700 dark:text-primary-300 hover:underline">Your team</Link>
          </div>
          {!data ? (
            <Loading label="Loading recent work" className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</Loading>
          ) : !data.activity.length ? (
            <p className="text-neutral-600 dark:text-neutral-400">Nothing yet this week. Call or message someone on <Link href="/dashboard/agents" className="underline">Your team</Link> to get started.</p>
          ) : (
            <ul className="space-y-3">
              {data.activity.slice(0, 6).map((a, k) => {
                const st = STATUS[a.status]
                const Icon = a.kind === 'voice' ? Phone : st?.icon ?? Sparkles
                return (
                  <li key={k} className="flex items-start gap-3">
                    <Icon className={`w-5 h-5 mt-0.5 shrink-0 ${st?.className ?? 'text-primary-500'}`} aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-base text-neutral-800 dark:text-neutral-200 line-clamp-2"><Link href={`/dashboard/agents/${a.agentId}`} className="font-semibold hover:underline">{first(a.agentName)}</Link> · {a.summary}</p>
                      <p className="text-sm text-neutral-500 dark:text-neutral-400">{st?.label ?? a.status} · {formatDateTime(a.at)}</p>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <section aria-labelledby="week-heading" className={card}>
          <h2 id="week-heading" className="text-xl font-semibold text-neutral-900 dark:text-neutral-50 mb-4">This week</h2>
          {!data ? (
            <Loading label="Loading the week"><Skeleton className="h-32" /></Loading>
          ) : (
            <dl className="space-y-4">
              <div><dt className="text-base text-neutral-600 dark:text-neutral-400">Jobs done</dt><dd className="text-3xl font-bold tabular-nums text-neutral-900 dark:text-neutral-50">{data.tasks.finished}</dd></div>
              <div><dt className="text-base text-neutral-600 dark:text-neutral-400">Phone calls answered</dt><dd className="text-3xl font-bold tabular-nums text-neutral-900 dark:text-neutral-50">{data.calls}</dd></div>
              <div><dt className="text-base text-neutral-600 dark:text-neutral-400">Time saved</dt><dd className="text-3xl font-bold tabular-nums text-neutral-900 dark:text-neutral-50">{hours(data.minutesSaved)}</dd></div>
            </dl>
          )}
        </section>
      </div>
    </div>
  )
}
