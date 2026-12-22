'use client'

import { use, useState } from 'react'
import { FetchError, invalidateCached, useCached } from '../../../../lib/use-cached'
import { Loading, Skeleton } from '../../../../components/Skeleton'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { ArrowLeft, FileText, Pencil, Trash2, Users } from 'lucide-react'
import { Button, Badge, formatDate } from '@ai-workforce/ui'
import { AgentPicker, DocumentText, friendlyType, useAgents } from '../shared'
import { useViewMode } from '../../view-mode'

interface Doc {
  id: string
  title: string
  content: string
  contentType: string
  chunkCount: number
  createdAt: string
  updatedAt: string
  metadata: { source?: string; fileName?: string } | null
  sources: Array<{ agent: { id: string; name: string; role: string } }>
}

const field = 'w-full px-3 py-2 border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-800 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500'

export default function KnowledgeDocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const router = useRouter()
  const { data: session } = useSession()
  const role = session?.user?.role
  const canEdit = role === 'PLATFORM_ADMIN' || role === 'PLATFORM_OPERATOR' || role === 'CUSTOMER_ADMIN'
  const canDelete = role === 'PLATFORM_ADMIN' || role === 'PLATFORM_OPERATOR' || role === 'CUSTOMER_ADMIN'
  const { agents } = useAgents()
  const { advanced } = useViewMode()

  const { data: doc, error: loadError } = useCached<Doc>(`/api/knowledge/${id}`)
  const missing = loadError instanceof FetchError && (loadError.status === 404 || loadError.status === 403)
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [chosen, setChosen] = useState<'all' | string[]>('all')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)


  const startEditing = () => {
    if (!doc) return
    setTitle(doc.title)
    setContent(doc.content)
    const used = doc.sources.map((s) => s.agent.id)
    setChosen(agents.length && agents.every((a) => used.includes(a.id)) ? 'all' : used)
    setError(null)
    setNotice(null)
    setEditing(true)
  }

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      const res = await fetch(`/api/knowledge/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, content, agents: chosen }) })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) { setError(body.error ?? 'Could not save'); return }
      setEditing(false)
      setNotice(body.contentChanged ? 'Saved. Every agent using it has the new version straight away.' : 'Saved.')
      // This page, the list and the "used by" counts all change.
      invalidateCached('/api/knowledge')
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!doc || !window.confirm(`Delete "${doc.title}"? The agents will stop using it. This can't be undone.`)) return
    const res = await fetch(`/api/knowledge/${id}`, { method: 'DELETE' })
    if (res.ok) { invalidateCached('/api/knowledge'); router.push('/dashboard/knowledge') }
    else setError((await res.json().catch(() => ({}))).error ?? 'Could not delete')
  }

  if (missing) {
    return (
      <div className="max-w-3xl mx-auto space-y-4">
        <Link href="/dashboard/knowledge" className="inline-flex items-center gap-1.5 text-sm text-neutral-600 dark:text-neutral-400 hover:text-primary-600"><ArrowLeft className="w-4 h-4" />Knowledge Base</Link>
        <p className="text-neutral-700 dark:text-neutral-300">This document doesn&apos;t exist any more.</p>
      </div>
    )
  }
  if (!doc) {
    if (loadError) return <p className="max-w-3xl mx-auto text-neutral-700 dark:text-neutral-300">This document couldn&apos;t be loaded. Check your connection and refresh the page.</p>
    return (
      <Loading label="Loading the document" className="max-w-4xl mx-auto space-y-6">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-9 w-2/3" />
        <div className="rounded-[1.75rem] bg-white/60 dark:bg-white/5 p-8 space-y-3">
          <Skeleton className="h-6 w-1/2" />
          {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className={`h-4 ${i % 3 === 2 ? 'w-2/3' : 'w-full'}`} />)}
        </div>
      </Loading>
    )
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <Link href="/dashboard/knowledge" className="inline-flex items-center gap-1.5 text-sm text-neutral-600 dark:text-neutral-400 hover:text-primary-600"><ArrowLeft className="w-4 h-4" />{advanced ? 'Knowledge Base' : 'Business information'}</Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <FileText className="w-8 h-8 shrink-0 text-primary-600 dark:text-primary-400" aria-hidden="true" />
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-50 break-words">{doc.title}</h1>
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
              {advanced ? `${friendlyType(doc.contentType)} · ${doc.content.length.toLocaleString()} characters · ` : ''}updated {formatDate(doc.updatedAt)}
              {doc.metadata?.fileName ? ` · from ${doc.metadata.fileName}` : ''}
            </p>
          </div>
        </div>
        {!editing && (
          <div className="flex gap-2">
            {canEdit && <Button variant="outline" onClick={startEditing}><Pencil className="w-4 h-4 mr-2" />Edit</Button>}
            {canDelete && <Button variant="outline" onClick={remove} className="text-red-600 dark:text-red-400"><Trash2 className="w-4 h-4 mr-2" />Delete</Button>}
          </div>
        )}
      </div>

      {notice && <p role="status" className="rounded-lg bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 px-4 py-2 text-sm text-green-800 dark:text-green-300">{notice}</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 px-4 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>}

      {editing ? (
        <div className="bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800 p-4 sm:p-6 space-y-5">
          <div className="space-y-1.5">
            <label htmlFor="doc-title" className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Title</label>
            <input id="doc-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className={field} />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="doc-content" className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Text</label>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">Plain writing is fine. Start a line with ## for a heading and - for a bullet point.</p>
            <textarea id="doc-content" value={content} onChange={(e) => setContent(e.target.value)} rows={22} className={`${field} font-mono leading-relaxed`} />
          </div>
          {advanced && <AgentPicker agents={agents} value={chosen} onChange={setChosen} disabled={saving} />}
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setEditing(false)} disabled={saving}>Cancel</Button>
            <Button onClick={save} isLoading={saving} disabled={!title.trim() || !content.trim()}>Save changes</Button>
          </div>
        </div>
      ) : (
        <>
          <section hidden={!advanced} aria-labelledby="used-by" className="bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800 p-4 sm:p-5">
            <h2 id="used-by" className="flex items-center gap-2 text-sm font-medium text-neutral-900 dark:text-neutral-100"><Users className="w-4 h-4" aria-hidden="true" />Used by</h2>
            {doc.sources.length ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {doc.sources.map((s) => (
                  <Link key={s.agent.id} href={`/dashboard/agents/${s.agent.id}`}><Badge variant="outline" className="hover:bg-neutral-50 dark:hover:bg-neutral-800">{s.agent.name}</Badge></Link>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-sm text-amber-700 dark:text-amber-400">No agent uses this document yet{canEdit ? ': choose some under Edit.' : '.'}</p>
            )}
          </section>
          <article className="bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800 p-5 sm:p-8">
            <DocumentText text={doc.content} />
          </article>
        </>
      )}
    </div>
  )
}
