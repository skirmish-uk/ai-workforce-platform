import { prisma } from '@ai-workforce/db'
import { z } from 'zod'

/** Longest document text we accept (characters). Agents are given at most 16,000 per call anyway. */
export const MAX_DOCUMENT_CHARS = 200_000
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024

/** "all" = every agent in the business; otherwise these agent ids. */
export const agentChoiceSchema = z.union([z.literal('all'), z.array(z.string().min(1)).max(200)])
export type AgentChoice = z.infer<typeof agentChoiceSchema>

const TEXT_EXTENSIONS = ['txt', 'md', 'markdown', 'csv', 'json']
const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
/** Longest PDF we read, and how long extraction may take, so one upload can't tie up the server. */
const MAX_PDF_PAGES = 300
const EXTRACT_TIMEOUT_MS = 30_000

type Extracted = { text: string; contentType: string } | { error: string }

function withTimeout<T>(work: Promise<T>, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<T>((_, reject) => { timer = setTimeout(() => reject(new Error(`${what} took too long to read`)), EXTRACT_TIMEOUT_MS) })
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer))
}

/** Tidies extracted text: no runs of spaces or blank lines, no stray control characters. */
function tidy(text: string): string {
  return text
    .split('\u0000').join('')
    .replace(/[\t\f\v\u00a0]+/g, ' ')
    .replace(/[ ]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/ {2,}/g, ' ')
    .trim()
}

/** The text of a PDF, page by page. Scanned PDFs (pictures of pages) have none. */
async function pdfText(buffer: ArrayBuffer, name: string): Promise<Extracted> {
  const { getDocumentProxy, extractText } = await import('unpdf')
  // pdf.js 6 (bundled by unpdf) never compiles code from a file (no eval / new Function), the
  // path behind the 2024 font exploit (CVE-2024-4367).
  const pdf = await withTimeout(getDocumentProxy(new Uint8Array(buffer)), name)
  try {
    if (pdf.numPages > MAX_PDF_PAGES) return { error: `${name} has ${pdf.numPages} pages; the most we read is ${MAX_PDF_PAGES}. Split it into smaller files.` }
    const { text } = await withTimeout(extractText(pdf, { mergePages: false }), name)
    const pages = (Array.isArray(text) ? text : [text]).map(tidy).filter(Boolean)
    if (!pages.join('').trim()) return { error: `${name} has no text to read: it's probably a scanned picture of the pages. Paste the text into "Write or paste" instead.` }
    return { text: pages.join('\n\n'), contentType: 'application/pdf' }
  } finally {
    // Frees pdf.js's memory for this file (the method's name differs between pdf.js versions).
    const handle = pdf as unknown as { destroy?: () => Promise<void>; cleanup?: () => Promise<void> }
    await (handle.destroy ?? handle.cleanup)?.call(pdf).catch(() => undefined)
  }
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
function decodeEntities(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ''
    }
    return ENTITIES[e.toLowerCase()] ?? m
  })
}

/**
 * A Word (.docx) file as Markdown-style text: headings stay headings and lists stay lists, so the
 * document page shows it laid out and agents see its structure. Images are left out.
 */
async function docxText(buffer: ArrayBuffer, name: string): Promise<Extracted> {
  const mammoth = (await import('mammoth')).default
  const { value: html } = await withTimeout(mammoth.convertToHtml({ buffer: Buffer.from(buffer) }, { convertImage: mammoth.images.imgElement(async () => ({ src: '' })) }), name)
  const text = tidy(
    decodeEntities(
      html
        .replace(/<img[^>]*>/gi, '')
        .replace(/<h([1-6])[^>]*>/gi, (_m, n: string) => `\n\n${'#'.repeat(Math.min(Number(n), 4))} `)
        .replace(/<\/h[1-6]>/gi, '\n\n')
        .replace(/<li[^>]*>/gi, '\n- ')
        .replace(/<\/(p|li|tr|table|ul|ol)>/gi, '\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/t[dh]>/gi, ' | ')
        .replace(/<(strong|b)>/gi, '**')
        .replace(/<\/(strong|b)>/gi, '**')
        .replace(/<[^>]+>/g, '')
    ).replace(/\*\*\s*\*\*/g, '')
  )
  if (!text) return { error: `${name} has no text in it.` }
  return { text, contentType: DOCX_TYPE }
}

/**
 * The text of an uploaded file, or why it can't be used: text files as they are, PDFs page by
 * page, Word (.docx) files with their headings and lists. Binary formats are never stored as
 * text, which would hand the agents noise as "knowledge".
 */
export async function readUploadedText(file: File): Promise<Extracted> {
  const ext = file.name.toLowerCase().split('.').pop() ?? ''
  if (file.size > MAX_UPLOAD_BYTES) return { error: `${file.name} is larger than 10 MB.` }
  if (ext === 'doc') return { error: `${file.name} is an old Word format (.doc). In Word, choose File → Save As → Word Document (.docx), then upload that.` }
  if (['rtf', 'pages', 'odt'].includes(ext)) return { error: `${file.name}: save it as a Word (.docx) or PDF file first, then upload that.` }

  let result: Extracted
  try {
    if (ext === 'pdf' || file.type === 'application/pdf') result = await pdfText(await file.arrayBuffer(), file.name)
    else if (ext === 'docx' || file.type === DOCX_TYPE) result = await docxText(await file.arrayBuffer(), file.name)
    else if (TEXT_EXTENSIONS.includes(ext) || file.type.startsWith('text/') || file.type === 'application/json') {
      const text = await file.text()
      if (text.includes('\u0000')) return { error: `${file.name} doesn't look like a text file.` }
      result = { text, contentType: /\.(md|markdown)$/i.test(file.name) ? 'text/markdown' : file.type || 'text/plain' }
    } else return { error: `${file.name}: upload a PDF, a Word file (.docx) or a text file (.txt, .md, .csv, .json).` }
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    console.warn(`[knowledge] could not read ${file.name}: ${message}`)
    return { error: /took too long/.test(message) ? message : /password/i.test(message) ? `${file.name} is password-protected. Remove the password and upload it again.` : `${file.name} couldn't be read. It may be damaged; try saving it again, or paste its text into "Write or paste".` }
  }
  if ('error' in result) return result
  if (!result.text.trim()) return { error: `${file.name} is empty.` }
  if (result.text.length > MAX_DOCUMENT_CHARS) return { error: `${file.name} has too much text (more than ${MAX_DOCUMENT_CHARS.toLocaleString()} characters). Split it into smaller documents.` }
  return result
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
