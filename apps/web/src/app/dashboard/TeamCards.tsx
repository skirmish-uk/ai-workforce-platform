'use client'

import Link from 'next/link'
import { MessageSquare, Phone } from 'lucide-react'
import { useCached } from '../../lib/use-cached'
import { CardSkeleton, Loading } from '../../components/Skeleton'

interface TeamMember {
  id: string
  name: string
  role: string
  mission: string | null
  status: string
  config?: { voice?: { enabled?: boolean } }
}

/** Shared with the agent pickers, so the team is fetched once. */
export const TEAM_URL = '/api/agents?pageSize=100'

const firstName = (name: string) => name.split(/\s+[-–]\s+/)[0]
/** "Ava - Receptionist" -> "Receptionist": the job, as the name gives it. */
const job = (m: TeamMember) => m.name.split(/\s+[-–]\s+/)[1] ?? m.role

/** Warm, distinct avatar colours, picked by name so each agent keeps theirs. */
const COLOURS = [
  'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-200',
  'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-200',
  'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
  'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-200',
  'bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-200',
  'bg-teal-100 text-teal-700 dark:bg-teal-900/40 dark:text-teal-200',
]
const colour = (name: string) => COLOURS[[...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % COLOURS.length]

/**
 * The team as big, plain cards: who they are, what they do, and two buttons, Call (starts the
 * call on their page) and Message. For the simple view of Home and "Your team".
 */
export function TeamCards({ limit }: { limit?: number }) {
  const { data, error } = useCached<{ data?: TeamMember[] }>(TEAM_URL)
  const team = data ? (data.data ?? []).filter((a) => a.status !== 'ARCHIVED').sort((a, b) => a.name.localeCompare(b.name)) : null

  if (!team && error) return <p className="text-neutral-600 dark:text-neutral-400">Your team couldn&apos;t be loaded. Check your connection and refresh the page.</p>
  if (!team) {
    return (
      <Loading label="Loading your team" className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {Array.from({ length: limit ?? 4 }, (_, i) => <CardSkeleton key={i} />)}
      </Loading>
    )
  }
  if (!team.length) return <p className="text-neutral-600 dark:text-neutral-400">Your team is being set up.</p>

  return (
    <ul className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
      {team.slice(0, limit).map((m) => {
        const voice = m.config?.voice?.enabled === true
        const off = m.status === 'PAUSED'
        return (
          <li key={m.id} className="flex flex-col rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5">
            <div className="flex items-center gap-4">
              <span aria-hidden="true" className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-2xl font-semibold ${colour(m.name)}`}>{firstName(m.name)[0]}</span>
              <div className="min-w-0">
                <p className="text-xl font-semibold text-neutral-900 dark:text-neutral-50">{firstName(m.name)}</p>
                <p className="text-base text-neutral-600 dark:text-neutral-400">{job(m)}</p>
              </div>
            </div>
            {m.mission && <p className="mt-3 text-base text-neutral-700 dark:text-neutral-300 line-clamp-3">{m.mission}</p>}
            {off && <p className="mt-2 text-sm font-medium text-amber-700 dark:text-amber-400">Switched off at the moment</p>}
            <div className="mt-auto flex flex-wrap gap-3 pt-4">
              {voice && (
                <Link href={`/dashboard/agents/${m.id}?call=1`} className="inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-primary-600 px-4 py-3 text-base font-semibold text-white hover:bg-primary-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2">
                  <Phone className="h-5 w-5" aria-hidden="true" />Call {firstName(m.name)}
                </Link>
              )}
              <Link href={`/dashboard/agents/${m.id}`} className="inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl border-2 border-neutral-300 dark:border-neutral-600 px-4 py-3 text-base font-semibold text-neutral-800 dark:text-neutral-100 hover:bg-neutral-50 dark:hover:bg-neutral-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400">
                <MessageSquare className="h-5 w-5" aria-hidden="true" />Message
              </Link>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
