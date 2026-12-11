import { z } from 'zod'
import { prisma } from '@ai-workforce/db'
import { BaseIntegrationAdapter } from './base'

/**
 * The business's own records (patients, appointments, accounts) for its agents: tools
 * `practice-records__*`. Reads run straight away; creating or changing anything is a write, so
 * it follows the agent's permissions and autonomy like any other tool (approval-gated in the
 * demo). Internal: no outside service, so the "credentials" are the tenant the tool executor
 * runs it for (packages/tools executeOnTenantConnection), never anything the model supplies.
 * Every query is scoped to that tenant.
 */
const tenantOf = (credentials: Record<string, unknown>): string => {
  const tenantId = credentials.tenantId
  if (typeof tenantId !== 'string' || !tenantId) throw new Error('Practice records are not available for this business.')
  return tenantId
}

const dollars = (cents: number) => Math.round(cents) / 100
const owing = (i: { amountCents: number; paidCents: number; status: string }) => (i.status === 'open' ? Math.max(0, i.amountCents - i.paidCents) : 0)
const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null)

/** A client as agents see it: contact details, status and what they owe, no internal ids beyond their own. */
function summarise(c: { id: string; firstName: string; lastName: string; email: string | null; phone: string | null; status: string; fund: string | null; summary: string | null; lastVisitAt: Date | null; nextDueAt: Date | null }) {
  return { id: c.id, name: `${c.firstName} ${c.lastName}`, email: c.email, phone: c.phone, status: c.status, fund: c.fund, notes: c.summary, lastVisit: day(c.lastVisitAt), nextDue: day(c.nextDueAt) }
}

const searchInput = z.object({
  query: z.string().max(200).optional().describe('A name, email or phone number. Empty lists everyone (most recent first).'),
  status: z.enum(['lead', 'active', 'inactive']).optional(),
  dueBefore: z.string().optional().describe('Only people whose next check-up is due before this date (YYYY-MM-DD), for reminders.'),
  limit: z.number().int().min(1).max(50).default(20),
})

const clientIdInput = z.object({ clientId: z.string().min(1).max(100) })

const createInput = z.object({
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  email: z.string().email().max(200).optional(),
  phone: z.string().max(40).optional(),
  fund: z.string().max(100).optional().describe('Their health fund, if they said.'),
  notes: z.string().max(1000).optional().describe('Practical notes only ("prefers mornings"), never health details.'),
})

const updateInput = z.object({
  clientId: z.string().min(1).max(100),
  email: z.string().email().max(200).optional(),
  phone: z.string().max(40).optional(),
  fund: z.string().max(100).optional(),
  status: z.enum(['lead', 'active', 'inactive']).optional(),
  nextDue: z.string().optional().describe('When their next check-up is due (YYYY-MM-DD).'),
})

const noteInput = z.object({ clientId: z.string().min(1).max(100), note: z.string().trim().min(1).max(2000) })

const unpaidInput = z.object({ overdueOnly: z.boolean().default(false), limit: z.number().int().min(1).max(50).default(20) })

function parseDay(value: string | undefined, field: string): Date | undefined {
  if (value === undefined) return undefined
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) throw new Error(`${field} must be a date like 2027-03-16.`)
  return date
}

export class PracticeRecordsAdapter extends BaseIntegrationAdapter {
  /** Runs on the business's own database: the tool executor supplies the tenant, not a login. */
  readonly internal = true

  constructor() {
    super('internal', 'Practice Records', "The business's own client records: contact details, appointments and accounts", [])

    this.registerAction({
      name: 'search_clients',
      description: "Find clients (patients) by name, email or phone, or list those due for a check-up. Returns contact details, status and when they're next due.",
      inputSchema: searchInput,
      outputSchema: z.any(),
      execute: async (raw, credentials) => {
        const tenantId = tenantOf(credentials)
        const input = searchInput.parse(raw)
        const q = input.query?.trim()
        const words = q ? q.split(/\s+/).slice(0, 4) : []
        const clients = await prisma.client.findMany({
          where: {
            tenantId,
            ...(input.status ? { status: input.status } : {}),
            ...(input.dueBefore ? { nextDueAt: { lt: parseDay(input.dueBefore, 'dueBefore') } } : {}),
            AND: words.map((w) => ({ OR: [{ firstName: { contains: w, mode: 'insensitive' as const } }, { lastName: { contains: w, mode: 'insensitive' as const } }, { email: { contains: w, mode: 'insensitive' as const } }, { phone: { contains: w } }] })),
          },
          orderBy: input.dueBefore ? { nextDueAt: 'asc' } : { updatedAt: 'desc' },
          take: input.limit,
        })
        return { clients: clients.map(summarise), total: clients.length }
      },
    })

    this.registerAction({
      name: 'get_client',
      description: "One client's full record: contact details, upcoming and recent appointments, what they owe (invoice by invoice) and the latest notes.",
      inputSchema: clientIdInput,
      outputSchema: z.any(),
      execute: async (raw, credentials) => {
        const tenantId = tenantOf(credentials)
        const { clientId } = clientIdInput.parse(raw)
        const client = await prisma.client.findFirst({
          where: { id: clientId, tenantId },
          include: {
            appointments: { orderBy: { startsAt: 'desc' }, take: 10 },
            invoices: { orderBy: { issuedAt: 'desc' }, take: 10 },
            notes: { orderBy: { createdAt: 'desc' }, take: 5 },
          },
        })
        if (!client) return { error: 'No client with that id. Use search_clients to find them.' }
        const now = Date.now()
        return {
          ...summarise(client),
          appointments: client.appointments.map((a) => ({ when: a.startsAt.toISOString(), what: a.kind, with: a.staffName, status: a.status, upcoming: a.startsAt.getTime() > now })),
          account: {
            owing: dollars(client.invoices.reduce((sum, i) => sum + owing(i), 0)),
            invoices: client.invoices.map((i) => ({ number: i.number, description: i.description, issued: day(i.issuedAt), due: day(i.dueAt), amount: dollars(i.amountCents), paid: dollars(i.paidCents), owing: dollars(owing(i)), status: i.status === 'open' && i.dueAt.getTime() < now && owing(i) > 0 ? 'overdue' : i.status, lastReminder: day(i.remindedAt) })),
          },
          recentNotes: client.notes.map((n) => ({ at: n.createdAt.toISOString(), note: n.body, by: n.agentId ? 'agent' : 'staff' })),
        }
      },
    })

    this.registerAction({
      name: 'list_unpaid_invoices',
      description: 'Invoices with money still owing (or only overdue ones), oldest due first, with who owes it and when they were last reminded.',
      inputSchema: unpaidInput,
      outputSchema: z.any(),
      execute: async (raw, credentials) => {
        const tenantId = tenantOf(credentials)
        const input = unpaidInput.parse(raw)
        const now = new Date()
        const invoices = await prisma.clientInvoice.findMany({
          where: { tenantId, status: 'open', ...(input.overdueOnly ? { dueAt: { lt: now } } : {}) },
          include: { client: true },
          orderBy: { dueAt: 'asc' },
          take: input.limit,
        })
        const rows = invoices.filter((i) => owing(i) > 0).map((i) => ({
          number: i.number,
          client: { id: i.client.id, name: `${i.client.firstName} ${i.client.lastName}`, email: i.client.email, phone: i.client.phone },
          description: i.description,
          due: day(i.dueAt),
          daysOverdue: Math.max(0, Math.floor((now.getTime() - i.dueAt.getTime()) / 86_400_000)),
          owing: dollars(owing(i)),
          lastReminder: day(i.remindedAt),
        }))
        return { invoices: rows, totalOwing: dollars(rows.reduce((sum, r) => sum + r.owing * 100, 0)) }
      },
    })

    this.registerAction({
      name: 'create_client',
      description: 'Add a new client (patient) with their contact details. Check with search_clients first so nobody is added twice.',
      inputSchema: createInput,
      outputSchema: z.any(),
      execute: async (raw, credentials) => {
        const tenantId = tenantOf(credentials)
        const input = createInput.parse(raw)
        if (input.email) {
          const existing = await prisma.client.findFirst({ where: { tenantId, email: { equals: input.email, mode: 'insensitive' } } })
          if (existing) return { duplicate: true, client: summarise(existing), message: 'Someone with this email is already on file; nothing was added.' }
        }
        const client = await prisma.client.create({
          data: { tenantId, firstName: input.firstName, lastName: input.lastName, email: input.email ?? null, phone: input.phone ?? null, fund: input.fund ?? null, summary: input.notes ?? null, status: 'lead' },
        })
        return { created: true, client: summarise(client) }
      },
    })

    this.registerAction({
      name: 'update_client',
      description: "Change a client's contact details, status or when their next check-up is due. Only the fields given change.",
      inputSchema: updateInput,
      outputSchema: z.any(),
      execute: async (raw, credentials) => {
        const tenantId = tenantOf(credentials)
        const input = updateInput.parse(raw)
        const found = await prisma.client.findFirst({ where: { id: input.clientId, tenantId }, select: { id: true } })
        if (!found) return { error: 'No client with that id.' }
        const client = await prisma.client.update({
          where: { id: found.id },
          data: {
            ...(input.email !== undefined ? { email: input.email } : {}),
            ...(input.phone !== undefined ? { phone: input.phone } : {}),
            ...(input.fund !== undefined ? { fund: input.fund } : {}),
            ...(input.status !== undefined ? { status: input.status } : {}),
            ...(input.nextDue !== undefined ? { nextDueAt: parseDay(input.nextDue, 'nextDue') } : {}),
          },
        })
        return { updated: true, client: summarise(client) }
      },
    })

    this.registerAction({
      name: 'add_note',
      description: "Add a short note to a client's record (what was done or agreed, e.g. \"Reminder sent about invoice INV-1042\"). Practical notes only, never diagnoses.",
      inputSchema: noteInput,
      outputSchema: z.any(),
      execute: async (raw, credentials) => {
        const tenantId = tenantOf(credentials)
        const input = noteInput.parse(raw)
        const found = await prisma.client.findFirst({ where: { id: input.clientId, tenantId }, select: { id: true } })
        if (!found) return { error: 'No client with that id.' }
        const agentId = typeof credentials.agentId === 'string' ? credentials.agentId : null
        const note = await prisma.clientNote.create({ data: { tenantId, clientId: found.id, body: input.note, agentId } })
        // A note about a reminder marks the client's overdue invoices as reminded today.
        if (/remind/i.test(input.note)) {
          await prisma.clientInvoice.updateMany({ where: { tenantId, clientId: found.id, status: 'open', dueAt: { lt: new Date() } }, data: { remindedAt: new Date() } })
        }
        return { added: true, at: note.createdAt.toISOString() }
      },
    })
  }

  async validateCredentials(): Promise<boolean> {
    return true
  }
}

export const practiceRecordsAdapter = new PracticeRecordsAdapter()
