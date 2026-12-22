/**
 * Gives the demo clinic a believable morning before a showcase, so every page the demo visits
 * shows real, varied work instead of being empty: run it after reset-demo (and after
 * stage-repair, once Morgan's fix is live).
 *
 *   npm run demo:warm                 # local
 *   scripts/demo-deploy.sh warm-demo  # on the server (needs the worker running)
 *
 * It clears what's left of the staged self-repair (Jordan's last flawed draft, still waiting),
 * then starts four team cases the way a person would on the Team cases page: Iris sorts the
 * inbox, Sarah takes a new patient, Penny chases overdue accounts, Riley moves an appointment.
 * The worker runs them, hand-offs included. Everything goes to sandbox connections and waits in
 * "Waiting for you", so nothing is sent; then the routine ones (notes, new patient records, extra
 * reminders) are approved, leaving one of each kind to approve live. Real model calls, roughly
 * $0.10–0.30 in all.
 */
import { config } from 'dotenv'
import path from 'node:path'
const loaded = config({ path: path.resolve(__dirname, '../.env') })
for (const [key, value] of Object.entries(loaded.parsed ?? {})) {
  if (process.env[key] === '' && value !== '') process.env[key] = value
}

import { prisma } from '@ai-workforce/db'
import { decideApproval, startCase, taskRunId } from '@ai-workforce/executor'
import { enqueueAgentTask, enqueueApprovalExecution } from '@ai-workforce/queue'
import { STAGED_REPAIR_AGENT_ID } from '../packages/db/prisma/seed-showcase'

const CASES = [
  {
    agentId: 'demo-triage-1',
    title: 'Morning emails',
    brief: 'Go through the unread emails in the clinic inbox. Sort each one, flag anything urgent (anyone in pain first), and hand each piece of work to the teammate who handles it (new patients to Sarah, bookings to Riley). Then give me the summary.',
  },
  {
    agentId: 'demo-agent-1',
    title: 'New patient: Patricia Brown',
    brief: 'New patient enquiry from the website. Patricia Brown (patricia.brown@example.com, 0491 570 157), 72, has just moved to Parramatta. Message: "My dentures are getting loose and they rub. Could I see someone next Tuesday or Wednesday morning? I have a health fund." Write back to her, get her appointment booked, and make sure she is in our patient contacts.',
  },
  {
    agentId: 'demo-accounts-1',
    title: 'Overdue accounts',
    brief: 'Check which invoices are overdue. Draft a kind reminder for each person it suits, and tell me who should get a phone call instead and why.',
  },
  {
    agentId: 'demo-scheduler-1',
    title: 'Move Margaret Wilson’s check-up',
    brief: 'Margaret Wilson (margaret.wilson@example.com) rang: she can’t make her check-up today at 9 and would like next week instead, a morning if possible. Find her a time and let her know.',
  },
]

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function main(): Promise<void> {
  const tenant = await prisma.tenant.findUnique({ where: { slug: 'demo-agency' } })
  if (!tenant) throw new Error('No demo tenant: run the seed (or reset-demo) first.')
  const admin = await prisma.user.findFirst({ where: { tenantId: tenant.id, role: 'CUSTOMER_ADMIN' }, orderBy: { createdAt: 'asc' } })
  if (!admin) throw new Error('No customer admin in the demo tenant.')

  // The staged flaw's leftovers: a draft that still pastes the whole fee list, and the person it handed over.
  const stale = await prisma.approval.updateMany({ where: { tenantId: tenant.id, agentId: STAGED_REPAIR_AGENT_ID, status: 'PENDING' }, data: { status: 'EXPIRED' } })
  const handled = await prisma.handover.updateMany({ where: { tenantId: tenant.id, agentId: STAGED_REPAIR_AGENT_ID, status: 'OPEN' }, data: { status: 'RESOLVED', resolvedAt: new Date(), resolvedById: admin.id, resolutionNote: 'Called her back.' } })
  console.log(`Cleared the staged repair's leftovers: ${stale.count} draft(s), ${handled.count} hand-over(s).`)

  const started: string[] = []
  for (const c of CASES) {
    const agent = await prisma.agent.findFirst({ where: { id: c.agentId, tenantId: tenant.id, status: { notIn: ['PAUSED', 'ARCHIVED'] } } })
    if (!agent) { console.warn(`  skipped ${c.title}: ${c.agentId} missing or paused`); continue }
    const { caseId, taskId } = await startCase({ tenantId: tenant.id, agentId: agent.id, brief: c.brief, title: c.title, userId: admin.id })
    await enqueueAgentTask({ id: taskId, runId: taskRunId(taskId), agentId: agent.id })
    started.push(caseId)
    console.log(`• ${c.title} → ${agent.name}`)
    await sleep(1500)
  }

  // Wait for the worker to finish them, hand-offs included (up to 6 minutes).
  for (let i = 0; i < 72; i++) {
    const open = await prisma.agentTask.count({ where: { caseId: { in: started }, status: { in: ['QUEUED', 'RUNNING'] } } })
    if (!open) break
    if (i % 6 === 0) console.log(`  ${open} task(s) still running…`)
    await sleep(5000)
  }
  const tasks = await prisma.agentTask.findMany({ where: { caseId: { in: started } }, select: { status: true } })
  const byStatus = tasks.reduce<Record<string, number>>((n, t) => ({ ...n, [t.status]: (n[t.status] ?? 0) + 1 }), {})

  // A person has already been through the routine ones (notes, new patient records, all but one
  // reminder per agent), so "Waiting for you" shows one of each kind to approve live, and Done isn't empty.
  const pending = await prisma.approval.findMany({ where: { tenantId: tenant.id, status: 'PENDING' }, orderBy: { createdAt: 'desc' }, select: { id: true, agentId: true, action: true, input: true } })
  const keptEmail = new Set<string>()
  const bookings = new Set<string>()
  let duplicates = 0
  let approved = 0
  for (const a of pending) {
    const routine = a.action.startsWith('practice-records__')
    const extraEmail = a.action.endsWith('__send_email') && keptEmail.has(a.agentId ?? '')
    if (a.action.endsWith('__send_email')) keptEmail.add(a.agentId ?? '')
    // Two teammates can each ask Riley to book the same person (the inbox and the new-patient case):
    // keep the newest booking per person and day, and expire the copy rather than show it twice.
    if (a.action.endsWith('__create_event')) {
      const args = ((a.input as { arguments?: { startTime?: string; attendees?: Array<{ email?: string } | string> } } | null)?.arguments) ?? {}
      const who = (args.attendees ?? []).map((x) => (typeof x === 'string' ? x : x.email ?? '')).sort().join(',')
      const key = `${who}|${(args.startTime ?? '').slice(0, 10)}`
      if (who && bookings.has(key)) {
        await prisma.approval.update({ where: { id: a.id }, data: { status: 'EXPIRED' } })
        duplicates++
        continue
      }
      bookings.add(key)
    }
    if (!routine && !extraEmail) continue
    const result = await decideApproval({ approvalId: a.id, decision: 'approve', actor: { id: admin.id, role: admin.role, tenantId: admin.tenantId } })
    if (result.status === 'APPROVED') { await enqueueApprovalExecution({ approvalId: a.id }); approved++ }
  }
  console.log(`Approved ${approved} routine item(s) as ${admin.email}${duplicates ? `; expired ${duplicates} duplicate booking(s)` : ''}.`)
  const waiting = await prisma.approval.count({ where: { tenantId: tenant.id, status: 'PENDING' } })
  console.log(`\n${started.length} cases, ${tasks.length} tasks: ${JSON.stringify(byStatus)}. ${waiting} waiting for approval.`)
  if (byStatus.QUEUED || byStatus.RUNNING) console.log('Some tasks are still going: is the worker running? They finish on their own.')
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
