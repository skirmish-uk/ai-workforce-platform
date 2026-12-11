import { z } from 'zod'
import { BaseIntegrationAdapter } from './base'
import { headerValue, subjectValue } from './gmail'
import { parseMailQuery, MailboxError, type ParsedQuery } from './email'
import { OUTLOOK_CALENDAR_INTEGRATION_NAME, OUTLOOK_INTEGRATION_NAME, MICROSOFT_SERVICES, graphRequest, newerMicrosoftCredentials } from './microsoft-oauth'

/**
 * Microsoft 365 through Microsoft Graph: Outlook email (`outlook__*`) and Outlook calendar
 * (`outlook-calendar__*`). The actions and inputs are the same as Gmail's / the IMAP mailbox's
 * and Google Calendar's, so moving an agent between them is a rename
 * (packages/executor/src/mailbox-switch.ts), and outputs have the same shape (ids, threadId,
 * labelIds, snippet; Google-style events). Full write-up: docs/MICROSOFT_CONNECT.md.
 *
 * Labels on Outlook: UNREAD (read state), STARRED (flag), IMPORTANT (high importance), and
 * anything else is an Outlook category. Removing INBOX is a move (outlook__move_email).
 */

type Env = Record<string, string | undefined>
type Creds = Record<string, unknown>

const MAX_BODY_CHARS = 20_000

// ------------------------------------------------------------------------------ shared adapter

/** Microsoft adapters keep refreshed tokens in memory; the executor stores them (see tools/executor.ts). */
abstract class MicrosoftGraphAdapter extends BaseIntegrationAdapter {
  constructor(name: string, description: string, scopes: readonly string[], protected readonly env: Env = process.env) {
    super('microsoft', name, description, [...scopes])
  }

  protected graph<T = Record<string, unknown>>(credentials: Creds, path: string, req: Parameters<typeof graphRequest>[2] = {}): Promise<T> {
    return graphRequest<T>(credentials, path, req, this.env)
  }

  updatedCredentials(credentials: Creds): Creds | null {
    return newerMicrosoftCredentials(credentials)
  }

  async validateCredentials(credentials: Creds): Promise<boolean> {
    try {
      await this.graph(credentials, '/me', { query: { $select: 'id' } })
      return true
    } catch {
      return false
    }
  }
}

// ------------------------------------------------------------------------------ email helpers

interface GraphAddress { emailAddress?: { name?: string; address?: string } }
interface GraphMessage {
  id: string
  conversationId?: string
  internetMessageId?: string
  subject?: string | null
  from?: GraphAddress
  replyTo?: GraphAddress[]
  toRecipients?: GraphAddress[]
  ccRecipients?: GraphAddress[]
  receivedDateTime?: string
  isRead?: boolean
  isDraft?: boolean
  flag?: { flagStatus?: string }
  importance?: string
  categories?: string[]
  bodyPreview?: string
  body?: { contentType?: string; content?: string }
  hasAttachments?: boolean
  parentFolderId?: string
  internetMessageHeaders?: Array<{ name: string; value: string }>
}
interface GraphFolder { id: string; displayName: string; childFolderCount?: number; parentFolderId?: string }

const LIST_FIELDS = 'id,conversationId,internetMessageId,subject,from,toRecipients,receivedDateTime,isRead,isDraft,flag,importance,categories,bodyPreview,hasAttachments'

export function formatAddress(a: GraphAddress | undefined): string {
  const name = a?.emailAddress?.name?.trim()
  const address = a?.emailAddress?.address?.trim() ?? ''
  return name && name !== address ? `${name} <${address}>` : address
}
const formatAddresses = (list: GraphAddress[] | undefined) => (list ?? []).map(formatAddress).filter(Boolean).join(', ')
const recipients = (list: string[] | undefined) => (list ?? []).map((address) => ({ emailAddress: { address } }))

/** Gmail-style labels for an Outlook message. */
export function outlookLabels(m: Pick<GraphMessage, 'isRead' | 'isDraft' | 'flag' | 'importance' | 'categories'>, folder?: string): string[] {
  const labels: string[] = []
  if (folder) labels.push(folder)
  if (m.isRead === false) labels.push('UNREAD')
  if (m.flag?.flagStatus === 'flagged') labels.push('STARRED')
  if (m.importance === 'high') labels.push('IMPORTANT')
  if (m.isDraft) labels.push('DRAFT')
  labels.push(...(m.categories ?? []))
  return labels
}

/** Gmail-style label changes as an Outlook update (read state, flag, importance, categories). */
export function outlookLabelChanges(current: Pick<GraphMessage, 'categories'>, add: string[] = [], remove: string[] = []): Record<string, unknown> {
  const patch: Record<string, unknown> = {}
  const categories = new Set(current.categories ?? [])
  let categoriesChanged = false
  const apply = (label: string, adding: boolean) => {
    const name = label.trim()
    switch (name.toUpperCase()) {
      case 'UNREAD':
        patch.isRead = !adding
        return
      case 'READ':
        patch.isRead = adding
        return
      case 'STARRED':
      case 'FLAGGED':
        patch.flag = { flagStatus: adding ? 'flagged' : 'notFlagged' }
        return
      case 'IMPORTANT':
        patch.importance = adding ? 'high' : 'normal'
        return
      case 'INBOX':
      case 'SPAM':
      case 'TRASH':
      case 'ARCHIVE':
        throw new MailboxError('Outlook files email in folders: to archive, junk, delete or file an email, use outlook__move_email.', 'unsupported')
      default:
        if (!name || name.length > 255 || /[,;]/.test(name)) throw new MailboxError(`"${label}" can't be used as an Outlook category (no commas or semicolons, at most 255 characters).`, 'invalid')
        if (adding) categories.add(name)
        else for (const c of categories) if (c.toLowerCase() === name.toLowerCase()) categories.delete(c)
        categoriesChanged = true
    }
  }
  add.forEach((l) => apply(l, true))
  remove.forEach((l) => apply(l, false))
  if (categoriesChanged) patch.categories = [...categories]
  return patch
}

const odataString = (v: string) => `'${v.replace(/'/g, "''")}'`
const kqlValue = (v: string) => (/\s/.test(v) ? `"${v.replace(/"/g, '')}"` : v.replace(/"/g, ''))
const day = (d: Date) => d.toISOString().slice(0, 10)

export interface GraphMailQuery {
  /** $search (KQL): used when the query names people, a subject or words. */
  search?: string
  /** $filter (OData): used otherwise; always starts with receivedDateTime so it can be sorted by it. */
  filter?: string
  /** Checked on the results when $search is used ($search can't be combined with $filter). */
  local: { isRead?: boolean; flagged?: boolean; importance?: 'high'; category?: string }
}

/** A Gmail-style query (already parsed by parseMailQuery) as a Graph query. */
export function toGraphMailQuery(parsed: ParsedQuery['search']): GraphMailQuery {
  const local: GraphMailQuery['local'] = {}
  if (parsed.seen !== undefined) local.isRead = parsed.seen
  if (parsed.flagged) local.flagged = true
  if (typeof parsed.keyword === 'string') {
    if (parsed.keyword === '$Important') local.importance = 'high'
    else local.category = parsed.keyword.replace(/_/g, ' ')
  }
  const since = parsed.since instanceof Date ? parsed.since : undefined
  const before = parsed.before instanceof Date ? parsed.before : undefined
  const terms: string[] = []
  for (const key of ['from', 'to', 'cc', 'subject'] as const) {
    const v = parsed[key]
    if (typeof v === 'string' && v.trim()) terms.push(`${key}:${kqlValue(v.trim())}`)
  }
  if (typeof parsed.text === 'string' && parsed.text.trim()) terms.push(...parsed.text.trim().split(/\s+/).map(kqlValue))

  if (terms.length) {
    if (since) terms.push(`received>=${day(since)}`)
    if (before) terms.push(`received<${day(before)}`)
    return { search: `"${terms.join(' ').replace(/"/g, '\\"')}"`, local }
  }
  const clauses = [`receivedDateTime ge ${(since ?? new Date('1900-01-01T00:00:00Z')).toISOString()}`]
  if (before) clauses.push(`receivedDateTime lt ${before.toISOString()}`)
  if (local.isRead !== undefined) clauses.push(`isRead eq ${local.isRead}`)
  if (local.flagged) clauses.push(`flag/flagStatus eq 'flagged'`)
  if (local.importance) clauses.push(`importance eq 'high'`)
  if (local.category) clauses.push(`categories/any(c:c eq ${odataString(local.category)})`)
  return { filter: clauses.join(' and '), local: {} }
}

function matchesLocal(m: GraphMessage, local: GraphMailQuery['local']): boolean {
  if (local.isRead !== undefined && m.isRead !== local.isRead) return false
  if (local.flagged && m.flag?.flagStatus !== 'flagged') return false
  if (local.importance && m.importance !== 'high') return false
  if (local.category && !(m.categories ?? []).some((c) => c.toLowerCase() === local.category!.toLowerCase())) return false
  return true
}

/** Outlook's own folders, by the names agents use. */
const WELL_KNOWN: Record<string, string> = {
  inbox: 'inbox', archive: 'archive', junk: 'junkemail', spam: 'junkemail', 'junk email': 'junkemail', junkemail: 'junkemail',
  trash: 'deleteditems', 'deleted items': 'deleteditems', deleteditems: 'deleteditems', sent: 'sentitems', 'sent items': 'sentitems', sentitems: 'sentitems', drafts: 'drafts',
}

function summarise(m: GraphMessage, folder?: string) {
  return {
    id: m.id,
    threadId: m.conversationId ?? m.id,
    labelIds: outlookLabels(m, folder),
    snippet: (m.bodyPreview ?? '').replace(/\s+/g, ' ').trim().slice(0, 200),
    from: formatAddress(m.from),
    to: formatAddresses(m.toRecipients),
    subject: m.subject ?? '',
    date: m.receivedDateTime ?? null,
    ...(m.hasAttachments ? { hasAttachments: true } : {}),
  }
}

const addresses = z.array(z.string().email()).min(1).max(50)
const messageId = z.string().min(1).max(1000)

interface ComposeInput {
  to: string[]
  cc?: string[]
  bcc?: string[]
  subject: string
  body: string
  bodyHtml?: string
  inReplyTo?: string
}

// ------------------------------------------------------------------------------ Outlook email

export class OutlookAdapter extends MicrosoftGraphAdapter {
  readonly provider = 'microsoft'
  readonly name = OUTLOOK_INTEGRATION_NAME
  readonly description = 'Read, file and send email in a Microsoft 365 (Outlook) mailbox'

  constructor(env: Env = process.env) {
    super(OUTLOOK_INTEGRATION_NAME, 'Read, file and send email in a Microsoft 365 (Outlook) mailbox', MICROSOFT_SERVICES.mail.scopes, env)
    this.registerActions()
  }

  /** A folder's id from a name agents use: "INBOX", "archive", "Clients/CloudNine"… */
  private async folderId(credentials: Creds, name: string, create = false): Promise<{ id: string; path: string }> {
    const known = WELL_KNOWN[name.trim().toLowerCase()]
    if (known) {
      const f = await this.graph<GraphFolder>(credentials, `/me/mailFolders/${known}`, { query: { $select: 'id,displayName' } }).catch((error) => {
        throw new MailboxError(known === 'archive' ? 'This mailbox has no Archive folder yet: Outlook creates it the first time someone archives an email.' : String((error as Error).message), 'not_found')
      })
      return { id: f.id, path: known === 'inbox' ? 'INBOX' : f.displayName }
    }
    const parts = name.split('/').map((p) => p.trim()).filter(Boolean)
    if (!parts.length) throw new MailboxError('A folder name is needed.', 'invalid')
    let parent: string | null = null
    const path: string[] = []
    for (const part of parts) {
      const list: { value: GraphFolder[] } = await this.graph<{ value: GraphFolder[] }>(credentials, parent ? `/me/mailFolders/${parent}/childFolders` : '/me/mailFolders', {
        query: { $filter: `displayName eq ${odataString(part)}`, $select: 'id,displayName' },
      })
      let found: GraphFolder | undefined = list.value[0]
      if (!found) {
        if (!create) {
          const all = await this.listFolders(credentials)
          throw new MailboxError(`There is no folder "${name}". Folders: ${all.map((f) => f.path).join(', ')}.`, 'not_found')
        }
        found = await this.graph<GraphFolder>(credentials, parent ? `/me/mailFolders/${parent}/childFolders` : '/me/mailFolders', { method: 'POST', body: { displayName: part } })
      }
      parent = found.id
      path.push(found.displayName)
    }
    return { id: parent!, path: path.join('/') }
  }

  private async listFolders(credentials: Creds) {
    const special = ['inbox', 'sentitems', 'drafts', 'archive', 'junkemail', 'deleteditems']
    const [top, ...ids] = await Promise.all([
      this.graph<{ value: GraphFolder[] }>(credentials, '/me/mailFolders', { query: { $top: 100, $select: 'id,displayName,childFolderCount' } }),
      ...special.map((s) => this.graph<GraphFolder>(credentials, `/me/mailFolders/${s}`, { query: { $select: 'id' } }).then((f) => f.id).catch(() => null)),
    ])
    const use: Record<string, string> = {}
    special.forEach((s, i) => {
      if (ids[i]) use[ids[i]!] = { inbox: 'Inbox', sentitems: 'Sent', drafts: 'Drafts', archive: 'Archive', junkemail: 'Junk', deleteditems: 'Trash' }[s]!
    })
    const folders: Array<{ path: string; name: string; specialUse: string | null }> = []
    for (const f of top.value) {
      folders.push({ path: use[f.id] === 'Inbox' ? 'INBOX' : f.displayName, name: f.displayName, specialUse: use[f.id] && use[f.id] !== 'Inbox' ? use[f.id] : null })
    }
    // One level of subfolders (e.g. "Clients/CloudNine"), for the first 20 folders that have any.
    const parents = top.value.filter((f) => (f.childFolderCount ?? 0) > 0).slice(0, 20)
    const children = await Promise.all(parents.map((p) => this.graph<{ value: GraphFolder[] }>(credentials, `/me/mailFolders/${p.id}/childFolders`, { query: { $top: 100, $select: 'id,displayName' } }).catch(() => ({ value: [] as GraphFolder[] }))))
    parents.forEach((p, i) => children[i].value.forEach((c) => folders.push({ path: `${p.displayName}/${c.displayName}`, name: c.displayName, specialUse: null })))
    return folders
  }

  private async list(credentials: Creds, folderName: string, parsed: ParsedQuery, maxResults: number) {
    const folder = await this.folderId(credentials, folderName)
    const q = toGraphMailQuery(parsed.search)
    const res = await this.graph<{ value: GraphMessage[] }>(credentials, `/me/mailFolders/${folder.id}/messages`, {
      query: q.search
        ? { $search: q.search, $top: Object.keys(q.local).length ? 50 : maxResults, $select: LIST_FIELDS }
        : { $filter: q.filter, $orderby: 'receivedDateTime desc', $top: maxResults, $select: LIST_FIELDS },
    })
    const messages = res.value.filter((m) => matchesLocal(m, q.local)).slice(0, maxResults).map((m) => summarise(m, folder.path))
    return { messages, resultSizeEstimate: messages.length, mailbox: folder.path, ...(parsed.ignored.length ? { ignoredSearchTerms: parsed.ignored } : {}) }
  }

  /** A draft (new, or a reply when the original is in this mailbox), ready to send. */
  private async draft(credentials: Creds, mail: ComposeInput): Promise<{ draft: GraphMessage; threaded: boolean }> {
    const body = mail.bodyHtml ? { contentType: 'html', content: mail.bodyHtml } : { contentType: 'text', content: mail.body }
    const fields = { subject: mail.subject, toRecipients: recipients(mail.to), ccRecipients: recipients(mail.cc), bccRecipients: recipients(mail.bcc) }
    if (mail.inReplyTo) {
      const original = await this.graph<{ value: GraphMessage[] }>(credentials, '/me/messages', { query: { $filter: `internetMessageId eq ${odataString(mail.inReplyTo)}`, $select: 'id', $top: 1 } })
      if (original.value[0]) {
        // createReply keeps the conversation (In-Reply-To, References, the quoted original); the
        // recipients and subject are then set to exactly what was approved.
        const reply = await this.graph<GraphMessage>(credentials, `/me/messages/${original.value[0].id}/createReply`, { method: 'POST', body: { comment: mail.body } })
        const draft = await this.graph<GraphMessage>(credentials, `/me/messages/${reply.id}`, { method: 'PATCH', body: fields })
        return { draft, threaded: true }
      }
    }
    const draft = await this.graph<GraphMessage>(credentials, '/me/messages', { method: 'POST', body: { ...fields, body } })
    return { draft, threaded: false }
  }

  private registerActions(): void {
    this.registerAction({
      name: 'list_emails',
      description: 'List emails, newest first. query takes Gmail-style search terms (e.g. "is:unread", "from:maria subject:proposal", "newer_than:7d"); mailbox is the folder (default INBOX).',
      inputSchema: z.object({
        query: z.string().max(500).optional(),
        maxResults: z.number().int().min(1).max(50).default(10),
        mailbox: z.string().min(1).max(200).optional(),
        labelIds: z.array(z.string()).optional(),
      }),
      outputSchema: z.object({ messages: z.array(z.object({ id: z.string(), threadId: z.string(), labelIds: z.array(z.string()), snippet: z.string() }).passthrough()), resultSizeEstimate: z.number() }).passthrough(),
      execute: async (input, credentials) => {
        const { query, maxResults, mailbox, labelIds } = input as { query?: string; maxResults: number; mailbox?: string; labelIds?: string[] }
        const parsed = parseMailQuery(query)
        for (const label of labelIds ?? []) {
          if (/^unread$/i.test(label)) parsed.search.seen = false
          else if (/^inbox$/i.test(label)) parsed.mailbox ??= 'INBOX'
          else if (/^starred$/i.test(label)) parsed.search.flagged = true
          else if (/^important$/i.test(label)) parsed.search.keyword = '$Important'
          else parsed.search.keyword = label
          delete parsed.search.all
        }
        return this.list(credentials, mailbox ?? parsed.mailbox ?? 'INBOX', parsed, maxResults)
      },
    })

    this.registerAction({
      name: 'search_emails',
      description: 'Search emails with Gmail-style terms (from:, to:, subject:, is:unread, label:, in:<folder>, newer_than:, after:/before:, plain words). Searches the inbox unless in:<folder> is given.',
      inputSchema: z.object({ query: z.string().min(1).max(500), maxResults: z.number().int().min(1).max(50).default(20) }),
      outputSchema: z.object({ messages: z.array(z.object({ id: z.string(), threadId: z.string() }).passthrough()), resultSizeEstimate: z.number() }).passthrough(),
      execute: async (input, credentials) => {
        const { query, maxResults } = input as { query: string; maxResults: number }
        const parsed = parseMailQuery(query)
        return this.list(credentials, parsed.mailbox ?? 'INBOX', parsed, maxResults)
      },
    })

    this.registerAction({
      name: 'get_email',
      description: 'Read one email in full by its id. Reading does not mark it as read.',
      inputSchema: z.object({ id: messageId, format: z.enum(['full', 'metadata', 'minimal', 'raw']).default('full') }),
      outputSchema: z.object({ id: z.string(), threadId: z.string(), labelIds: z.array(z.string()), snippet: z.string() }).passthrough(),
      execute: async (input, credentials) => {
        const { id, format } = input as { id: string; format: string }
        const withBody = format !== 'minimal' && format !== 'metadata'
        const [m, inbox] = await Promise.all([
          this.graph<GraphMessage>(credentials, `/me/messages/${encodeURIComponent(id)}`, {
            query: { $select: `${LIST_FIELDS},replyTo,ccRecipients,parentFolderId,internetMessageHeaders${withBody ? ',body' : ''}` },
            prefer: ['outlook.body-content-type="text"'],
          }),
          this.graph<GraphFolder>(credentials, '/me/mailFolders/inbox', { query: { $select: 'id' } }).catch(() => null),
        ])
        const header = (name: string) => m.internetMessageHeaders?.find((h) => h.name.toLowerCase() === name)?.value?.trim() ?? null
        const references = (header('references') ?? '').split(/\s+/).filter(Boolean)
        const attachments = m.hasAttachments
          ? (await this.graph<{ value: Array<{ name?: string; contentType?: string; size?: number }> }>(credentials, `/me/messages/${encodeURIComponent(id)}/attachments`, { query: { $select: 'name,contentType,size' } }).catch(() => ({ value: [] }))).value
          : []
        const body = (m.body?.content ?? '').trim()
        return {
          ...summarise(m, inbox && m.parentFolderId === inbox.id ? 'INBOX' : undefined),
          messageId: m.internetMessageId ?? null,
          inReplyTo: header('in-reply-to'),
          references,
          replyTo: formatAddresses(m.replyTo) || null,
          cc: formatAddresses(m.ccRecipients) || null,
          ...(withBody ? { body: body.length > MAX_BODY_CHARS ? `${body.slice(0, MAX_BODY_CHARS)}\n[… cut at ${MAX_BODY_CHARS} characters]` : body } : {}),
          attachments: attachments.map((a) => ({ filename: a.name ?? null, contentType: a.contentType ?? null, size: a.size ?? null })),
        }
      },
    })

    this.registerAction({
      name: 'modify_labels',
      description: 'Add or remove labels on an email: UNREAD, STARRED (flag), IMPORTANT, or your own (Outlook categories, e.g. "Lead", "Needs reply"). To archive or file it, use move_email.',
      inputSchema: z.object({ id: messageId, addLabelIds: z.array(z.string().min(1)).max(20).optional(), removeLabelIds: z.array(z.string().min(1)).max(20).optional() }),
      outputSchema: z.object({ id: z.string(), threadId: z.string(), labelIds: z.array(z.string()) }).passthrough(),
      execute: async (input, credentials) => {
        const { id, addLabelIds, removeLabelIds } = input as { id: string; addLabelIds?: string[]; removeLabelIds?: string[] }
        const path = `/me/messages/${encodeURIComponent(id)}`
        const current = await this.graph<GraphMessage>(credentials, path, { query: { $select: 'categories' } })
        const patch = outlookLabelChanges(current, addLabelIds, removeLabelIds)
        const m = Object.keys(patch).length ? await this.graph<GraphMessage>(credentials, path, { method: 'PATCH', body: patch }) : await this.graph<GraphMessage>(credentials, path, { query: { $select: LIST_FIELDS } })
        return { id: m.id, threadId: m.conversationId ?? m.id, labelIds: outlookLabels(m) }
      },
    })

    this.registerAction({
      name: 'move_email',
      description: 'Move an email to another folder, e.g. "Archive" or "Clients/CloudNine". folder "archive", "junk" or "trash" uses the mailbox\'s own folder for that. The email keeps its id.',
      inputSchema: z.object({ id: messageId, folder: z.string().min(1).max(200), createFolder: z.boolean().default(false) }),
      outputSchema: z.object({ id: z.string(), folder: z.string() }).passthrough(),
      execute: async (input, credentials) => {
        const { id, folder, createFolder } = input as { id: string; folder: string; createFolder: boolean }
        const target = await this.folderId(credentials, folder, createFolder && !WELL_KNOWN[folder.trim().toLowerCase()])
        const moved = await this.graph<GraphMessage>(credentials, `/me/messages/${encodeURIComponent(id)}/move`, { method: 'POST', body: { destinationId: target.id } })
        return { id: moved.id, folder: target.path, previousId: id }
      },
    })

    this.registerAction({
      name: 'list_folders',
      description: 'List the mailbox\'s folders, with which one is Sent, Drafts, Archive, Junk and Trash.',
      inputSchema: z.object({}),
      outputSchema: z.object({ folders: z.array(z.object({ path: z.string() }).passthrough()) }),
      execute: async (_input, credentials) => ({ folders: await this.listFolders(credentials) }),
    })

    const composeSchema = {
      to: addresses,
      cc: z.array(z.string().email()).max(50).optional(),
      bcc: z.array(z.string().email()).max(50).optional(),
      subject: subjectValue,
      body: z.string().max(200_000),
      bodyHtml: z.string().max(500_000).optional(),
      /** Message-ID of the email being replied to (messageId from get_email), so the reply joins the conversation. */
      inReplyTo: headerValue.optional(),
      references: z.array(headerValue).max(50).optional(),
    }

    this.registerAction({
      name: 'send_email',
      description: 'Send an email from the connected Microsoft 365 mailbox (a copy goes to Sent Items). To reply, pass the original\'s messageId as inReplyTo so it joins the same conversation.',
      inputSchema: z.object({ ...composeSchema, /** Accepted for compatibility with gmail__send_email; threading uses inReplyTo. */ threadId: z.string().optional() }),
      outputSchema: z.object({ id: z.string(), threadId: z.string(), labelIds: z.array(z.string()) }).passthrough(),
      execute: async (input, credentials) => {
        const mail = input as ComposeInput
        const { draft, threaded } = await this.draft(credentials, mail)
        try {
          await this.graph(credentials, `/me/messages/${encodeURIComponent(draft.id)}/send`, { method: 'POST' })
        } catch (error) {
          // Not sent: don't leave the draft behind.
          await this.graph(credentials, `/me/messages/${encodeURIComponent(draft.id)}`, { method: 'DELETE' }).catch(() => undefined)
          throw error
        }
        return { id: draft.internetMessageId ?? draft.id, messageId: draft.internetMessageId ?? null, threadId: draft.conversationId ?? draft.id, labelIds: ['SENT'], ...(mail.inReplyTo ? { threaded } : {}) }
      },
    })

    this.registerAction({
      name: 'create_draft',
      description: 'Save an email as a draft in the mailbox\'s Drafts folder, without sending it. inReplyTo makes it a reply in the same conversation.',
      inputSchema: z.object(composeSchema),
      outputSchema: z.object({ id: z.string(), message: z.object({ id: z.string(), threadId: z.string() }) }).passthrough(),
      execute: async (input, credentials) => {
        const { draft, threaded } = await this.draft(credentials, input as ComposeInput)
        return { id: draft.id, message: { id: draft.id, threadId: draft.conversationId ?? draft.id }, folder: 'Drafts', ...((input as ComposeInput).inReplyTo ? { threaded } : {}) }
      },
    })
  }
}

// ------------------------------------------------------------------------------ Outlook calendar

interface GraphDateTime { dateTime: string; timeZone?: string }
interface GraphEvent {
  id: string
  subject?: string
  bodyPreview?: string
  location?: { displayName?: string }
  start?: GraphDateTime
  end?: GraphDateTime
  isAllDay?: boolean
  isCancelled?: boolean
  isOrganizer?: boolean
  showAs?: string
  webLink?: string
  attendees?: Array<GraphAddress & { status?: { response?: string } }>
  organizer?: GraphAddress
  onlineMeeting?: { joinUrl?: string } | null
}

/** An ISO time with an offset as Graph's { dateTime, timeZone }, in UTC. */
export function toGraphTime(iso: string): GraphDateTime {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) throw new Error(`"${iso}" isn't a date and time`)
  return { dateTime: d.toISOString().replace(/Z$/, ''), timeZone: 'UTC' }
}

/** Graph's UTC { dateTime } (no offset, up to 7 decimals) as ISO with Z. */
export function fromGraphTime(t: GraphDateTime | undefined): string | undefined {
  if (!t?.dateTime) return undefined
  const base = t.dateTime.replace(/(\.\d{3})\d*$/, '$1')
  return /[zZ]|[+-]\d\d:\d\d$/.test(base) ? new Date(base).toISOString() : new Date(`${base}Z`).toISOString()
}

const RESPONSE: Record<string, string> = { accepted: 'accepted', declined: 'declined', tentativelyAccepted: 'tentative', none: 'needsAction', notResponded: 'needsAction', organizer: 'accepted' }

/** A Graph event in Google Calendar's shape, so agents read both the same way. */
export function normaliseEvent(e: GraphEvent) {
  const start = fromGraphTime(e.start)
  const end = fromGraphTime(e.end)
  return {
    id: e.id,
    summary: e.subject ?? '',
    description: e.bodyPreview || undefined,
    location: e.location?.displayName || undefined,
    start: e.isAllDay ? { date: start?.slice(0, 10), timeZone: 'UTC' } : { dateTime: start, timeZone: 'UTC' },
    end: e.isAllDay ? { date: end?.slice(0, 10), timeZone: 'UTC' } : { dateTime: end, timeZone: 'UTC' },
    htmlLink: e.webLink ?? '',
    status: e.isCancelled ? 'cancelled' : 'confirmed',
    showAs: e.showAs,
    organizer: formatAddress(e.organizer) || undefined,
    attendees: (e.attendees ?? []).map((a) => ({ email: a.emailAddress?.address ?? '', displayName: a.emailAddress?.name, responseStatus: RESPONSE[a.status?.response ?? 'none'] ?? 'needsAction' })),
    ...(e.onlineMeeting?.joinUrl ? { meetingLink: e.onlineMeeting.joinUrl } : {}),
  }
}

const EVENT_FIELDS = 'id,subject,bodyPreview,location,start,end,isAllDay,isCancelled,isOrganizer,showAs,webLink,attendees,organizer,onlineMeeting'
const UTC = ['outlook.timezone="UTC"']

/** Free slots of `durationMinutes` between busy periods, one per gap (the same rule as Google Calendar's find_free_time). */
export function freeSlotsBetween(busy: Array<{ start: string; end: string }>, timeMin: string, timeMax: string, durationMinutes: number): Array<{ start: string; end: string }> {
  const slots: Array<{ start: string; end: string }> = []
  const length = durationMinutes * 60_000
  let cursor = new Date(timeMin).getTime()
  const endTime = new Date(timeMax).getTime()
  for (const period of [...busy].sort((a, b) => a.start.localeCompare(b.start))) {
    const s = new Date(period.start).getTime()
    const e = new Date(period.end).getTime()
    if (cursor < s && s - cursor >= length) slots.push({ start: new Date(cursor).toISOString(), end: new Date(Math.min(s, cursor + length)).toISOString() })
    cursor = Math.max(cursor, e)
  }
  if (cursor < endTime && endTime - cursor >= length) slots.push({ start: new Date(cursor).toISOString(), end: new Date(cursor + length).toISOString() })
  return slots
}

export class OutlookCalendarAdapter extends MicrosoftGraphAdapter {
  readonly provider = 'microsoft'
  readonly name = OUTLOOK_CALENDAR_INTEGRATION_NAME
  readonly description = 'Manage Outlook (Microsoft 365) calendar events and schedules'

  constructor(env: Env = process.env) {
    super(OUTLOOK_CALENDAR_INTEGRATION_NAME, 'Manage Outlook (Microsoft 365) calendar events and schedules', MICROSOFT_SERVICES.calendar.scopes, env)
    this.registerActions()
  }

  private async view(credentials: Creds, start: string, end: string, top: number, orderby: string, select = EVENT_FIELDS): Promise<GraphEvent[]> {
    const res = await this.graph<{ value: GraphEvent[] }>(credentials, '/me/calendarView', {
      query: { startDateTime: new Date(start).toISOString(), endDateTime: new Date(end).toISOString(), $top: top, $orderby: orderby, $select: select },
      prefer: UTC,
    })
    return res.value
  }

  private registerActions(): void {
    const attendee = z.object({ email: z.string().email(), displayName: z.string().optional(), responseStatus: z.enum(['needsAction', 'declined', 'tentative', 'accepted']).optional() })
    const toAttendees = (list: Array<{ email: string; displayName?: string }> | undefined) => list?.map((a) => ({ emailAddress: { address: a.email, ...(a.displayName ? { name: a.displayName } : {}) }, type: 'required' }))

    this.registerAction({
      name: 'create_event',
      description: 'Create a calendar event (Outlook sends invitations to any attendees)',
      inputSchema: z.object({
        summary: z.string().min(1),
        description: z.string().optional(),
        location: z.string().optional(),
        startTime: z.string().datetime({ offset: true }),
        endTime: z.string().datetime({ offset: true }),
        timeZone: z.string().default('UTC'),
        attendees: z.array(attendee).optional(),
        recurrence: z.array(z.string()).optional(),
        reminders: z.object({ useDefault: z.boolean().default(true), overrides: z.array(z.object({ method: z.enum(['email', 'popup']), minutes: z.number().int().positive() })).optional() }).optional(),
      }),
      outputSchema: z.object({ id: z.string(), htmlLink: z.string(), summary: z.string() }).passthrough(),
      execute: async (input, credentials) => {
        const e = input as { summary: string; description?: string; location?: string; startTime: string; endTime: string; attendees?: Array<{ email: string; displayName?: string }>; recurrence?: string[]; reminders?: { useDefault: boolean; overrides?: Array<{ minutes: number }> } }
        if (e.recurrence?.length) throw new MailboxError('Repeating events can\'t be created on Outlook yet: create a single event, and a person can make it repeat in Outlook.', 'unsupported')
        const minutes = e.reminders && !e.reminders.useDefault && e.reminders.overrides?.length ? Math.min(...e.reminders.overrides.map((o) => o.minutes)) : undefined
        const created = await this.graph<GraphEvent>(credentials, '/me/events', {
          method: 'POST',
          prefer: UTC,
          body: {
            subject: e.summary,
            ...(e.description ? { body: { contentType: 'text', content: e.description } } : {}),
            ...(e.location ? { location: { displayName: e.location } } : {}),
            start: toGraphTime(e.startTime),
            end: toGraphTime(e.endTime),
            ...(e.attendees?.length ? { attendees: toAttendees(e.attendees) } : {}),
            ...(minutes !== undefined ? { isReminderOn: true, reminderMinutesBeforeStart: minutes } : {}),
          },
        })
        return normaliseEvent(created)
      },
    })

    this.registerAction({
      name: 'list_events',
      description: 'List calendar events between timeMin and timeMax (default: the next 30 days), repeating events shown one by one',
      inputSchema: z.object({
        timeMin: z.string().datetime({ offset: true }).optional(),
        timeMax: z.string().datetime({ offset: true }).optional(),
        maxResults: z.number().min(1).max(250).default(20),
        singleEvents: z.boolean().default(true),
        orderBy: z.enum(['startTime', 'updated']).default('startTime'),
      }),
      outputSchema: z.object({ items: z.array(z.object({ id: z.string() }).passthrough()) }).passthrough(),
      execute: async (input, credentials) => {
        const { timeMin, timeMax, maxResults, orderBy } = input as { timeMin?: string; timeMax?: string; maxResults: number; orderBy: string }
        const start = timeMin ?? new Date().toISOString()
        const end = timeMax ?? new Date(new Date(start).getTime() + 30 * 86_400_000).toISOString()
        const events = await this.view(credentials, start, end, maxResults, orderBy === 'updated' ? 'lastModifiedDateTime desc' : 'start/dateTime')
        return { items: events.map(normaliseEvent), timeMin: new Date(start).toISOString(), timeMax: new Date(end).toISOString() }
      },
    })

    this.registerAction({
      name: 'get_event',
      description: 'Get a specific calendar event',
      inputSchema: z.object({ eventId: z.string().min(1).max(1000) }),
      outputSchema: z.object({ id: z.string(), summary: z.string(), htmlLink: z.string() }).passthrough(),
      execute: async (input, credentials) => {
        const { eventId } = input as { eventId: string }
        return normaliseEvent(await this.graph<GraphEvent>(credentials, `/me/events/${encodeURIComponent(eventId)}`, { query: { $select: EVENT_FIELDS }, prefer: UTC }))
      },
    })

    this.registerAction({
      name: 'update_event',
      description: 'Update a calendar event (Outlook notifies attendees of the change)',
      inputSchema: z.object({
        eventId: z.string().min(1).max(1000),
        summary: z.string().optional(),
        description: z.string().optional(),
        location: z.string().optional(),
        startTime: z.string().datetime({ offset: true }).optional(),
        endTime: z.string().datetime({ offset: true }).optional(),
        attendees: z.array(z.object({ email: z.string().email(), displayName: z.string().optional() })).optional(),
      }),
      outputSchema: z.object({ id: z.string(), summary: z.string(), htmlLink: z.string() }).passthrough(),
      execute: async (input, credentials) => {
        const u = input as { eventId: string; summary?: string; description?: string; location?: string; startTime?: string; endTime?: string; attendees?: Array<{ email: string; displayName?: string }> }
        const patch: Record<string, unknown> = {}
        if (u.summary !== undefined) patch.subject = u.summary
        if (u.description !== undefined) patch.body = { contentType: 'text', content: u.description }
        if (u.location !== undefined) patch.location = { displayName: u.location }
        if (u.startTime) patch.start = toGraphTime(u.startTime)
        if (u.endTime) patch.end = toGraphTime(u.endTime)
        if (u.attendees) patch.attendees = toAttendees(u.attendees)
        return normaliseEvent(await this.graph<GraphEvent>(credentials, `/me/events/${encodeURIComponent(u.eventId)}`, { method: 'PATCH', body: patch, prefer: UTC }))
      },
    })

    this.registerAction({
      name: 'delete_event',
      description: 'Delete a calendar event. For a meeting you organised with attendees, they get a cancellation unless sendUpdates is "none".',
      inputSchema: z.object({ eventId: z.string().min(1).max(1000), sendUpdates: z.enum(['all', 'externalOnly', 'none']).default('all') }),
      outputSchema: z.object({ success: z.boolean() }).passthrough(),
      execute: async (input, credentials) => {
        const { eventId, sendUpdates } = input as { eventId: string; sendUpdates: string }
        const path = `/me/events/${encodeURIComponent(eventId)}`
        const event = await this.graph<GraphEvent>(credentials, path, { query: { $select: 'isOrganizer,attendees' } })
        const cancel = sendUpdates !== 'none' && event.isOrganizer && (event.attendees?.length ?? 0) > 0
        if (cancel) await this.graph(credentials, `${path}/cancel`, { method: 'POST', body: { comment: '' } })
        else await this.graph(credentials, path, { method: 'DELETE' })
        return { success: true, attendeesNotified: Boolean(cancel) }
      },
    })

    this.registerAction({
      name: 'find_free_time',
      description: 'Find free time slots in the calendar between timeMin and timeMax',
      inputSchema: z.object({
        timeMin: z.string().datetime({ offset: true }),
        timeMax: z.string().datetime({ offset: true }),
        durationMinutes: z.number().int().positive().default(30),
      }),
      outputSchema: z.object({ freeSlots: z.array(z.object({ start: z.string(), end: z.string() })) }),
      execute: async (input, credentials) => {
        const { timeMin, timeMax, durationMinutes } = input as { timeMin: string; timeMax: string; durationMinutes: number }
        const events = await this.view(credentials, timeMin, timeMax, 500, 'start/dateTime', 'start,end,showAs,isCancelled')
        const busy = events
          .filter((e) => !e.isCancelled && e.showAs !== 'free' && e.showAs !== 'workingElsewhere')
          .map((e) => ({ start: fromGraphTime(e.start)!, end: fromGraphTime(e.end)! }))
          .filter((b) => b.start && b.end)
        return { freeSlots: freeSlotsBetween(busy, timeMin, timeMax, durationMinutes) }
      },
    })
  }
}

export const outlookAdapter = new OutlookAdapter()
export const outlookCalendarAdapter = new OutlookCalendarAdapter()
