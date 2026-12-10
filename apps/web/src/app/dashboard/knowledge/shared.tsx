'use client'

import { Fragment, useEffect, useState, type ReactNode } from 'react'

export interface AgentOption { id: string; name: string; role: string }

/** The business's agents, for choosing who uses a document. */
export function useAgents(): { agents: AgentOption[]; loading: boolean } {
  const [agents, setAgents] = useState<AgentOption[]>([])
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    fetch('/api/agents?pageSize=100')
      .then((r) => (r.ok ? r.json() : { data: [] }))
      .then((d: { data?: Array<AgentOption & { status: string }> }) => setAgents((d.data ?? []).filter((a) => a.status !== 'ARCHIVED').sort((a, b) => a.name.localeCompare(b.name))))
      .catch(() => setAgents([]))
      .finally(() => setLoading(false))
  }, [])
  return { agents, loading }
}

/**
 * Who uses the document: every agent (the default) or a chosen few. Agents only look things up
 * in the documents they've been given.
 */
export function AgentPicker({ agents, value, onChange, disabled }: { agents: AgentOption[]; value: 'all' | string[]; onChange: (v: 'all' | string[]) => void; disabled?: boolean }) {
  const chosen = value === 'all' ? agents.map((a) => a.id) : value
  const toggle = (id: string) => {
    const next = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]
    onChange(next.length === agents.length ? 'all' : next)
  }
  return (
    <fieldset disabled={disabled} className="space-y-2">
      <legend className="text-sm font-medium text-neutral-900 dark:text-neutral-100">Which agents use it</legend>
      <p className="text-xs text-neutral-500 dark:text-neutral-400">Agents only look things up in the documents they&apos;ve been given.</p>
      <label className="flex items-center gap-2 text-sm text-neutral-700 dark:text-neutral-300">
        <input type="checkbox" checked={value === 'all'} onChange={(e) => onChange(e.target.checked ? 'all' : [])} className="h-4 w-4 rounded border-neutral-300 text-primary-600 focus:ring-primary-500" />
        Every agent
      </label>
      <div className="grid gap-1.5 sm:grid-cols-2 pl-6">
        {agents.map((a) => (
          <label key={a.id} className="flex items-center gap-2 text-sm text-neutral-700 dark:text-neutral-300 min-w-0">
            <input type="checkbox" checked={chosen.includes(a.id)} onChange={() => toggle(a.id)} className="h-4 w-4 shrink-0 rounded border-neutral-300 text-primary-600 focus:ring-primary-500" />
            <span className="truncate">{a.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/** **bold** inside a line; everything else is plain text (never HTML). */
function inline(text: string): ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return parts.map((p, i) => (/^\*\*[^*]+\*\*$/.test(p) ? <strong key={i} className="font-semibold text-neutral-900 dark:text-neutral-50">{p.slice(2, -2)}</strong> : <Fragment key={i}>{p}</Fragment>))
}

/**
 * A document's text, readable: Markdown headings, bullet and numbered lists and paragraphs.
 * Plain-text documents come out as paragraphs. Text is rendered as text, never as HTML.
 */
export function DocumentText({ text }: { text: string }) {
  const blocks: ReactNode[] = []
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) { i++; continue }
    const heading = /^(#{1,4})\s+(.*)$/.exec(line)
    if (heading) {
      const level = heading[1].length
      const cls = level === 1 ? 'text-xl font-bold mt-2' : level === 2 ? 'text-lg font-semibold mt-6' : 'text-base font-semibold mt-4'
      blocks.push(<p key={i} role="heading" aria-level={Math.min(level + 1, 6)} className={`${cls} text-neutral-900 dark:text-neutral-50`}>{inline(heading[2])}</p>)
      i++
      continue
    }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]\s+/.test(line)
      const items: string[] = []
      while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*([-*•]|\d+[.)])\s+/, '')); i++ }
      const List = ordered ? 'ol' : 'ul'
      blocks.push(<List key={i} className={`${ordered ? 'list-decimal' : 'list-disc'} pl-6 space-y-1 text-neutral-700 dark:text-neutral-300`}>{items.map((it, k) => <li key={k}>{inline(it)}</li>)}</List>)
      continue
    }
    const para: string[] = []
    while (i < lines.length && lines[i].trim() && !/^(#{1,4})\s+/.test(lines[i]) && !/^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) { para.push(lines[i].trim()); i++ }
    blocks.push(<p key={i} className="text-neutral-700 dark:text-neutral-300 leading-relaxed">{inline(para.join(' '))}</p>)
  }
  return <div className="space-y-3 max-w-3xl">{blocks}</div>
}

export function friendlyType(contentType: string): string {
  if (contentType === 'application/pdf') return 'PDF'
  if (contentType.includes('wordprocessingml')) return 'Word document'
  if (contentType.includes('markdown')) return 'Text document'
  if (contentType.includes('csv')) return 'Spreadsheet (CSV)'
  if (contentType.includes('json')) return 'Data (JSON)'
  if (contentType.startsWith('text/')) return 'Text document'
  return contentType
}
