'use client'

import { useState } from 'react'
import { useCached } from '../../../lib/use-cached'
import { Loading, Skeleton } from '../../../components/Skeleton'
import { useSession } from 'next-auth/react'
import { Search, FileText, ChevronRight, Plus } from 'lucide-react'
import Link from 'next/link'
import { Button } from '@ai-workforce/ui'
import { formatDate } from '@ai-workforce/ui'
import { friendlyType } from './shared'
import { useViewMode } from '../view-mode'

interface KnowledgeDoc {
  id: string
  title: string
  contentType: string
  metadata: Record<string, unknown>
  chunkCount: number
  createdAt: string
  updatedAt: string
  _count?: { sources: number }
}

interface KnowledgeResponse {
  data: KnowledgeDoc[]
  pagination: { page: number; pageSize: number; total: number; totalPages: number }
}

export default function KnowledgePage() {
  const { data: session } = useSession()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const params = new URLSearchParams({ page: String(page), pageSize: '20', ...(search && { search }) })
  // Cached: the list shows at once when you come back to it, and refreshes quietly.
  const { data, loading } = useCached<KnowledgeResponse>(`/api/knowledge?${params}`)
  const docs = data?.data ?? []
  const pagination = data?.pagination ?? { page, pageSize: 20, total: 0, totalPages: 0 }

  const { advanced } = useViewMode()
  const userRole = session?.user?.role
  const canManage = userRole === 'PLATFORM_ADMIN' || userRole === 'PLATFORM_OPERATOR' || userRole === 'CUSTOMER_ADMIN'

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-neutral-900 dark:text-neutral-50">{advanced ? 'Knowledge Base' : 'Business information'}</h1>
          <p className="text-lg text-neutral-600 dark:text-neutral-400 mt-2">{advanced ? 'What the agents look things up in: fees, opening hours, policies, common questions' : 'What your team knows about the business: prices, opening hours, policies and common questions. Keep it up to date and they will too.'}</p>
        </div>
        {canManage && (
          // A round + on narrow screens; the label joins it once there's room.
          <Link
            href="/dashboard/knowledge/upload"
            aria-label="Add document"
            title="Add document"
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-primary-600 text-white font-medium shadow-sm hover:bg-primary-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2 h-12 w-12 sm:h-auto sm:w-auto sm:px-5 sm:py-2.5"
          >
            <Plus className="w-6 h-6 sm:w-4 sm:h-4" aria-hidden="true" />
            <span className="hidden sm:inline">Add document</span>
          </Link>
        )}
      </div>

      <form onSubmit={(e) => { e.preventDefault(); setPage(1) }} className="flex gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1) }}
            placeholder="Search documents..."
            className="w-full pl-10 pr-4 py-2.5 border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
          />
        </div>
      </form>

      {loading ? (
        <Loading label="Loading your information" className="rounded-[1.75rem] bg-white/60 dark:bg-white/5 p-5 space-y-5">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="flex items-center gap-4">
              <Skeleton className="h-8 w-8 rounded-lg" />
              <Skeleton className="h-5 flex-1 max-w-xs" />
              <Skeleton className="h-5 w-20 ml-auto" />
            </div>
          ))}
        </Loading>
      ) : (
        <div className="bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800 overflow-hidden">
          <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-neutral-50 dark:bg-neutral-800/50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">Document</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">Used by</th>
                {advanced && <th className="px-6 py-3 text-left text-xs font-medium text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">Type</th>}
                <th className="px-6 py-3 text-left text-xs font-medium text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">Updated</th>
                <th className="px-6 py-3 text-right text-xs font-medium text-neutral-500 dark:text-neutral-400 uppercase tracking-wider"><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {docs.length === 0 ? (
                <tr><td className="px-6 py-12 text-center text-neutral-500 dark:text-neutral-400" colSpan={5}>No documents found</td></tr>
              ) : (
                docs.map((doc) => (
                  <tr key={doc.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <FileText className="w-8 h-8 text-primary-600 dark:text-primary-400" />
                        <Link href={`/dashboard/knowledge/${doc.id}`} className="text-base font-medium text-neutral-900 dark:text-neutral-50 truncate max-w-xs hover:text-primary-600 dark:hover:text-primary-400">{doc.title}</Link>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm text-neutral-600 dark:text-neutral-400 whitespace-nowrap">{doc._count?.sources ? `${doc._count.sources} agent${doc._count.sources === 1 ? '' : 's'}` : <span className="text-amber-700 dark:text-amber-400">No agents</span>}</td>
                    {advanced && <td className="px-6 py-4 text-sm text-neutral-600 dark:text-neutral-400 whitespace-nowrap">{friendlyType(doc.contentType)}</td>}
                    <td className="px-6 py-4 text-sm text-neutral-600 dark:text-neutral-400 whitespace-nowrap">{formatDate(doc.updatedAt ?? doc.createdAt)}</td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Link href={`/dashboard/knowledge/${doc.id}`} aria-label={`Open ${doc.title}`} className="inline-flex items-center gap-1 rounded-full bg-primary-600 px-3.5 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-primary-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400">
                          Open<ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          </div>
          {pagination.totalPages > 1 && (
            <div className="px-6 py-4 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
              <p className="text-sm text-neutral-600 dark:text-neutral-400">Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)</p>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={pagination.page === 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                <Button variant="outline" size="sm" disabled={pagination.page === pagination.totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}