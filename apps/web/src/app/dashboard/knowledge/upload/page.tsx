'use client'

import { useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, CheckCircle2, FileText, Loader2, PenLine, Upload, X, XCircle } from 'lucide-react'
import { Button, Card, CardContent } from '@ai-workforce/ui'
import { AgentPicker, useAgents } from '../shared'
import { useViewMode } from '../../view-mode'
import { invalidateCached } from '../../../../lib/use-cached'

type Result = { file: File; status: 'pending' | 'uploading' | 'success' | 'error'; message?: string; id?: string }

const ACCEPT = '.pdf,.docx,.txt,.md,.markdown,.csv,.json,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown,text/csv,application/json'
const field = 'w-full px-3 py-2 border border-neutral-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-800 text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-primary-500'

export default function KnowledgeUploadPage() {
  const router = useRouter()
  const { agents } = useAgents()
  const { advanced } = useViewMode()
  const [mode, setMode] = useState<'files' | 'write'>('files')
  const [chosen, setChosen] = useState<'all' | string[]>('all')
  const [results, setResults] = useState<Result[]>([])
  const [uploading, setUploading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)

  const addFiles = (list: FileList | null) => {
    const files = Array.from(list ?? [])
    if (files.length) setResults((prev) => [...prev.filter((r) => r.status !== 'success'), ...files.map((file) => ({ file, status: 'pending' as const }))])
  }

  const upload = async () => {
    setUploading(true)
    for (let i = 0; i < results.length; i++) {
      if (results[i].status === 'success') continue
      setResults((prev) => prev.map((r, k) => (k === i ? { ...r, status: 'uploading', message: undefined } : r)))
      const form = new FormData()
      form.append('file', results[i].file)
      form.append('agents', chosen === 'all' ? 'all' : JSON.stringify(chosen))
      try {
        const res = await fetch('/api/knowledge', { method: 'POST', body: form })
        const body = await res.json().catch(() => ({}))
        if (res.ok) invalidateCached('/api/knowledge')
        setResults((prev) => prev.map((r, k) => (k === i ? (res.ok ? { ...r, status: 'success', id: body.id } : { ...r, status: 'error', message: body.error ?? 'Upload failed' }) : r)))
      } catch {
        setResults((prev) => prev.map((r, k) => (k === i ? { ...r, status: 'error', message: 'Upload failed: check your connection' } : r)))
      }
    }
    setUploading(false)
  }

  const saveWritten = async () => {
    setSaving(true)
    setError(null)
    try {
      const res = await fetch('/api/knowledge', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, content, agents: chosen }) })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) { setError(body.error ?? 'Could not save'); return }
      invalidateCached('/api/knowledge')
      router.push(`/dashboard/knowledge/${body.id}`)
    } finally {
      setSaving(false)
    }
  }

  const pending = results.filter((r) => r.status === 'pending' || r.status === 'error').length
  const tab = (active: boolean) => `inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg ${active ? 'bg-primary-600 text-white' : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'}`

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center gap-4">
        <Link href="/dashboard/knowledge" aria-label="Back to Business information" className="p-2 text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-50">Add a document</h1>
          <p className="text-neutral-600 dark:text-neutral-400">Anything the team should know: fees, opening hours, policies, common questions.</p>
        </div>
      </div>

      <div role="tablist" aria-label="How to add it" className="flex flex-wrap gap-2">
        <button role="tab" aria-selected={mode === 'files'} onClick={() => setMode('files')} className={tab(mode === 'files')}><Upload className="w-4 h-4" />Upload files</button>
        <button role="tab" aria-selected={mode === 'write'} onClick={() => setMode('write')} className={tab(mode === 'write')}><PenLine className="w-4 h-4" />Write or paste</button>
      </div>

      <Card>
        <CardContent className="p-4 sm:p-6 space-y-6">
          {mode === 'files' ? (
            <>
              <div
                className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors ${dragging ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20' : 'border-neutral-300 dark:border-neutral-600'}`}
                onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => { e.preventDefault(); setDragging(false); addFiles(e.dataTransfer.files) }}
              >
                <input ref={input} type="file" multiple accept={ACCEPT} onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} className="sr-only" id="file-upload" />
                <Upload className="w-12 h-12 text-neutral-400 mx-auto mb-4" aria-hidden="true" />
                <p className="text-neutral-700 dark:text-neutral-300 mb-1">Drag files here, or choose them</p>
                <p className="text-sm text-neutral-500 dark:text-neutral-400">PDF, Word (.docx) or text files (.txt, .md, .csv), up to 10 MB each. The text is read out of the file; pictures are left out.</p>
                <Button type="button" variant="outline" onClick={() => input.current?.click()} className="mt-4">Choose files</Button>
              </div>

              {results.length > 0 && (
                <ul className="space-y-2" aria-label="Files">
                  {results.map((r, i) => (
                    <li key={`${r.file.name}-${i}`} className="flex flex-wrap items-center gap-3 p-3 bg-neutral-50 dark:bg-neutral-800 rounded-lg">
                      <FileText className="w-5 h-5 shrink-0 text-primary-600" aria-hidden="true" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-neutral-900 dark:text-neutral-50 truncate">{r.file.name}</p>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400">{(r.file.size / 1024).toFixed(1)} KB</p>
                        {r.status === 'error' && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{r.message}</p>}
                      </div>
                      {r.status === 'pending' && <span className="text-xs text-neutral-500">Ready</span>}
                      {r.status === 'uploading' && <span className="inline-flex items-center gap-1 text-xs text-primary-700 dark:text-primary-300"><Loader2 className="w-3 h-3 animate-spin" />Uploading…</span>}
                      {r.status === 'success' && <Link href={`/dashboard/knowledge/${r.id}`} className="inline-flex items-center gap-1 text-xs font-medium text-green-700 dark:text-green-400 hover:underline"><CheckCircle2 className="w-4 h-4" />Added: view</Link>}
                      {r.status === 'error' && <XCircle className="w-4 h-4 text-red-600" aria-label="Not added" />}
                      {r.status !== 'uploading' && r.status !== 'success' && (
                        <button onClick={() => setResults((prev) => prev.filter((_, k) => k !== i))} aria-label={`Remove ${r.file.name}`} className="p-1 text-neutral-400 hover:text-red-600"><X className="w-4 h-4" /></button>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              {advanced && <AgentPicker agents={agents} value={chosen} onChange={setChosen} disabled={uploading} />}

              <div className="flex flex-wrap justify-end gap-3">
                {results.some((r) => r.status === 'success') && <Button variant="outline" onClick={() => router.push('/dashboard/knowledge')}>Done</Button>}
                <Button onClick={upload} isLoading={uploading} disabled={!pending || (chosen !== 'all' && !chosen.length)}>
                  <Upload className="w-4 h-4 mr-2" />{pending ? `Add ${pending} file${pending > 1 ? 's' : ''}` : 'Add files'}
                </Button>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1.5">
                <label htmlFor="new-title" className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Title</label>
                <input id="new-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="e.g. Christmas opening hours" className={field} />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="new-content" className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Text</label>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">Write it as you&apos;d explain it to a new staff member. Start a line with ## for a heading and - for a bullet point.</p>
                <textarea id="new-content" value={content} onChange={(e) => setContent(e.target.value)} rows={16} placeholder={'## Christmas opening hours\nWe close at 1pm on Christmas Eve and reopen on 2 January.\n- Emergencies: call (02) 5550 0100 and leave a message.'} className={`${field} font-mono leading-relaxed`} />
              </div>
              {advanced && <AgentPicker agents={agents} value={chosen} onChange={setChosen} disabled={saving} />}
              {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
              <div className="flex justify-end">
                <Button onClick={saveWritten} isLoading={saving} disabled={!title.trim() || !content.trim() || (chosen !== 'all' && !chosen.length)}>Save document</Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
