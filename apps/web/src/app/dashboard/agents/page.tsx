'use client'

import { useState, useEffect } from 'react'
import { useSession } from 'next-auth/react'
import { Plus, Search, ChevronRight, Mic } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Button, Badge } from '@ai-workforce/ui'
import { formatDate } from '@ai-workforce/ui'
import { agentStatus } from '../../../lib/agent-status'
import { useViewMode } from '../view-mode'
import { TeamCards } from '../TeamCards'

interface Agent {
  id: string
  name: string
  role: string
  status: string
  modelProvider: string
  modelName: string
  createdAt: string
  config?: { voice?: { enabled?: boolean } }
  _count?: {
    workflows: number
    knowledgeSources: number
  }
  skills?: Array<{ skill: { name: string; version: string } }>
}

interface AgentsResponse {
  data: Agent[]
  pagination: {
    page: number
    pageSize: number
    total: number
    totalPages: number
  }
}


export default function AgentsPage() {
  const { data: session } = useSession()
  const router = useRouter()
  const [agents, setAgents] = useState<Agent[]>([])
  const [pagination, setPagination] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 0 })
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [loading, setLoading] = useState(true)

  const fetchAgents = async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({
        page: pagination.page.toString(),
        pageSize: pagination.pageSize.toString(),
        ...(search && { search }),
        ...(statusFilter && { status: statusFilter }),
      })
      const res = await fetch(`/api/agents?${params}`)
      if (res.ok) {
        const data: AgentsResponse = await res.json()
        setAgents(data.data)
        setPagination(data.pagination)
      }
    } catch (error) {
      console.error('Failed to fetch agents:', error)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchAgents()
  }, [pagination.page, search, statusFilter])

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    setPagination(prev => ({ ...prev, page: 1 }))
    fetchAgents()
  }

  const userRole = session?.user?.role
  const canManage = userRole === 'PLATFORM_ADMIN' || userRole === 'PLATFORM_OPERATOR' || userRole === 'CUSTOMER_ADMIN'

  const { advanced } = useViewMode()
  if (!advanced) {
    return (
      <div className="space-y-6 max-w-6xl">
        <div>
          <h1 className="text-3xl font-bold text-neutral-900 dark:text-neutral-50">Your team</h1>
          <p className="text-lg text-neutral-600 dark:text-neutral-400 mt-2">Press Call to talk to someone, or Message to type to them.</p>
        </div>
        <TeamCards />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-50">Agents</h1>
          <p className="text-neutral-600 dark:text-neutral-400 mt-1">Manage your AI employees</p>
        </div>
        {canManage && (
          <Link href="/dashboard/agents/new">
            <Button>
              <Plus className="w-4 h-4 mr-2" />
              Create Agent
            </Button>
          </Link>
        )}
      </div>

      <form onSubmit={handleSearch} className="flex flex-wrap gap-4">
        <div className="relative flex-1 min-w-[12rem] max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search agents..."
            className="w-full pl-10 pr-4 py-2.5 border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => { setStatusFilter(e.target.value); setPagination(prev => ({ ...prev, page: 1 })); fetchAgents(); }}
          className="px-4 py-2.5 border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
        >
          <option value="">All Statuses</option>
          <option value="DRAFT">Draft</option>
          <option value="EVALUATING">Deploying</option>
          <option value="PRODUCTION">Live</option>
          <option value="PAUSED">Paused</option>
          <option value="ARCHIVED">Archived</option>
        </select>
      </form>

      {loading ? (
        <div className="bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800 p-8 text-center">
          <div className="animate-spin w-8 h-8 border-2 border-primary-600 border-t-transparent rounded-full mx-auto"></div>
        </div>
      ) : (
        <div className="bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
          <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-neutral-50 dark:bg-neutral-800/50">
              <tr>
                <th className="px-4 sm:px-6 py-3 text-left text-xs font-medium text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">Agent</th>
                <th className="hidden xl:table-cell px-6 py-3 text-left text-xs font-medium text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">Model</th>
                <th className="hidden sm:table-cell px-4 sm:px-6 py-3 text-left text-xs font-medium text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">Status</th>
                <th className="hidden lg:table-cell px-6 py-3 text-left text-xs font-medium text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">Playbooks</th>
                <th className="hidden 2xl:table-cell px-6 py-3 text-left text-xs font-medium text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">Created</th>
                <th className="px-4 sm:px-6 py-3 text-right text-xs font-medium text-neutral-500 dark:text-neutral-400 uppercase tracking-wider"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {agents.length === 0 ? (
                <tr>
                  <td className="px-6 py-12 text-center text-neutral-500 dark:text-neutral-400" colSpan={6}>
                    No agents found
                  </td>
                </tr>
              ) : (
                agents.map((agent) => {
                  const open = () => router.push(`/dashboard/agents/${agent.id}`)
                  const voice = agent.config?.voice?.enabled === true
                  return (
                    // The whole row opens the agent; the Open button is the keyboard-accessible way in.
                    <tr key={agent.id} onClick={open} className="group cursor-pointer hover:bg-primary-50/60 dark:hover:bg-primary-900/10 transition-colors">
                      <td className="px-4 sm:px-6 py-4">
                        <div className="flex items-center gap-3 min-w-[11rem]">
                          <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-100 text-sm font-semibold text-primary-700 dark:bg-primary-900/40 dark:text-primary-300">
                            {agent.name.charAt(0)}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-medium text-neutral-900 dark:text-neutral-50 group-hover:text-primary-700 dark:group-hover:text-primary-300">{agent.name}</span>
                              {voice && <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-700 dark:bg-rose-900/30 dark:text-rose-300"><Mic className="w-3 h-3" aria-hidden="true" />Voice</span>}
                            </div>
                            <p className="text-xs text-neutral-500 dark:text-neutral-400">{agent.role}</p>
                            {/* Status moves under the name when its column is hidden. */}
                            <div className="sm:hidden mt-1"><Badge variant={agentStatus(agent.status).variant}>{agentStatus(agent.status).label}</Badge></div>
                          </div>
                        </div>
                      </td>
                      <td className="hidden xl:table-cell px-6 py-4 text-xs text-neutral-500 dark:text-neutral-400 font-mono whitespace-nowrap">
                        {agent.modelName}
                      </td>
                      <td className="hidden sm:table-cell px-4 sm:px-6 py-4">
                        <Badge variant={agentStatus(agent.status).variant}>{agentStatus(agent.status).label}</Badge>
                      </td>
                      <td className="hidden lg:table-cell px-6 py-4">
                        <div className="flex flex-wrap gap-1 max-w-[16rem]">
                          {agent.skills?.map((s, i) => (
                            <Badge key={i} variant="outline" className="text-xs">{s.skill.name.replace(/_/g, ' ')}</Badge>
                          ))}
                          {!agent.skills?.length && <span className="text-sm text-neutral-400">None</span>}
                        </div>
                      </td>
                      <td className="hidden 2xl:table-cell px-6 py-4 text-sm text-neutral-600 dark:text-neutral-400 whitespace-nowrap">
                        {formatDate(agent.createdAt)}
                      </td>
                      <td className="px-4 sm:px-6 py-4 text-right">
                        <div className="flex flex-wrap items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                          {voice && (
                            <Link href={`/dashboard/agents/${agent.id}?call=1`} aria-label={`Talk to ${agent.name}`} className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 dark:border-rose-800 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-900/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400">
                              <Mic className="w-3.5 h-3.5" aria-hidden="true" />Talk
                            </Link>
                          )}
                          <Link href={`/dashboard/agents/${agent.id}`} aria-label={`Open ${agent.name}`} className="inline-flex items-center gap-1 rounded-full bg-primary-600 px-3.5 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-primary-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2">
                            Open<ChevronRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
          </div>

          {pagination.totalPages > 1 && (
            <div className="px-6 py-4 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-neutral-600 dark:text-neutral-400">
                Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagination.page === 1}
                  onClick={() => setPagination(prev => ({ ...prev, page: prev.page - 1 }))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pagination.page === pagination.totalPages}
                  onClick={() => setPagination(prev => ({ ...prev, page: prev.page + 1 }))}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

    </div>
  )
}