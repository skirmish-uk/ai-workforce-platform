import { prisma } from '@ai-workforce/db'
import { z } from 'zod'

/** Longest document text we accept (characters). Agents are given at most 16,000 per call anyway. */
export const MAX_DOCUMENT_CHARS = 200_000
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024

/** "all" = every agent in the business; otherwise these agent ids. */
export const agentChoiceSchema = z.union([z.literal('all'), z.array(z.string().min(1)).max(200)])
export type AgentChoice = z.infer<typeof agentChoiceSchema>

const TEXT_EXTENSIONS = ['txt', 'md', 'markdown', 'csv', 'json']

/**
 * The text of an uploaded file, or why it can't be used. Only text formats: a PDF or Word file
 * read as text is binary noise, which the agents would then be given as "knowledge".
 */
export async function readUploadedText(file: File): Promise<{ text: string } | { error: string }> {
  const ext = file.name.toLowerCase().split('.').pop() ?? ''
  if (['pdf', 'doc', 'docx', 'rtf', 'pages', 'odt'].includes(ext)) {
    return { error: `${file.name}: PDF and Word files can't be read yet. Open it, copy the text, and use "Write or paste" instead (or save it as a .txt file).` }
  }
  if (!TEXT_EXTENSIONS.includes(ext) && !file.type.startsWith('text/') && file.type !== 'application/json') {
    return { error: `${file.name}: only text files (.txt, .md, .csv, .json) can be uploaded.` }
  }
  if (file.size > MAX_UPLOAD_BYTES) return { error: `${file.name} is larger than 10 MB.` }
  const text = await file.text()
  if (text.includes('\u0000')) return { error: `${file.name} doesn't look like a text file.` }
  if (!text.trim()) return { error: `${file.name} is empty.` }
  if (text.length > MAX_DOCUMENT_CHARS) return { error: `${file.name} is too long (more than ${MAX_DOCUMENT_CHARS.toLocaleString()} characters). Split it into smaller documents.` }
  return { text }
}

/** A friendly title from a file name: "patient-faq_2027.md" -> "Patient faq 2027". */
export function titleFromFileName(name: string): string {
  const base = name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim()
  return base ? base[0].toUpperCase() + base.slice(1) : 'Untitled document'
}

/**
 * Sets which of the tenant's agents use a document (agents only search the documents attached to
 * them). Ids from other tenants, sandbox candidates and archived agents are ignored.
 */
export async function setDocumentAgents(tenantId: string, documentId: string, choice: AgentChoice): Promise<number> {
  const agents = await prisma.agent.findMany({
    where: { tenantId, isCandidate: false, status: { not: 'ARCHIVED' }, ...(choice === 'all' ? {} : { id: { in: choice } }) },
    select: { id: true },
  })
  const ids = agents.map((a) => a.id)
  await prisma.$transaction([
    prisma.agentKnowledgeSource.deleteMany({ where: { documentId, agentId: { notIn: ids } } }),
    prisma.agentKnowledgeSource.createMany({ data: ids.map((agentId) => ({ agentId, documentId, priority: 1 })), skipDuplicates: true }),
  ])
  return ids.length
}
