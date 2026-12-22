import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@ai-workforce/auth'
import { prisma } from '@ai-workforce/db'
import { tenantFor } from '../../../lib/tenant'

export const dynamic = 'force-dynamic'

/** The activity log is the largest part; past this many rows the export says so instead of timing out. */
const MAX_AUDIT_ROWS = 50_000

/**
 * GET /api/data-export — everything held about the business, as one JSON file to download:
 * its people (no password hashes), clients and their appointments, accounts and notes, documents,
 * team notes, agents and their playbooks, cases, approvals, the activity log and its plan.
 * Connection secrets (OAuth tokens, mailbox passwords) are never included. Practice managers
 * (and platform staff, with ?tenantId=). docs/PRACTICE_RECORDS.md "Your data".
 */
export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!['CUSTOMER_ADMIN', 'PLATFORM_ADMIN', 'PLATFORM_OPERATOR'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Only a practice manager can download the business’s data.' }, { status: 403 })
  }
  const tenantId = tenantFor(session, request)
  const where = { tenantId }
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } })
  if (!tenant) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const [users, agents, skills, documents, memories, clients, appointments, invoices, payments, notes, cases, tasks, approvals, handovers, workflows, workflowRuns, schedules, evaluations, revisions, integrations, subscriptions, auditCount] = await Promise.all([
    prisma.user.findMany({ where, select: { id: true, email: true, name: true, role: true, createdAt: true, updatedAt: true } }),
    prisma.agent.findMany({ where: { ...where, isCandidate: false }, include: { skills: true, permissions: true, knowledgeSources: true } }),
    prisma.skill.findMany({ where }),
    prisma.knowledgeDocument.findMany({ where, select: { id: true, title: true, content: true, contentType: true, metadata: true, createdAt: true, updatedAt: true } }),
    prisma.memory.findMany({ where }),
    prisma.client.findMany({ where }),
    prisma.clientAppointment.findMany({ where }),
    prisma.clientInvoice.findMany({ where }),
    prisma.clientPayment.findMany({ where }),
    prisma.clientNote.findMany({ where }),
    prisma.teamCase.findMany({ where }),
    prisma.agentTask.findMany({ where }),
    prisma.approval.findMany({ where }),
    prisma.handover.findMany({ where }),
    prisma.workflow.findMany({ where }),
    prisma.workflowRun.findMany({ where }),
    prisma.schedule.findMany({ where: { agent: { tenantId } } }),
    prisma.evaluation.findMany({ where: { agent: { tenantId } } }),
    prisma.agentRevision.findMany({ where }),
    // Never the credentials: those are the business's keys to other services.
    prisma.integration.findMany({ where, select: { id: true, name: true, provider: true, isActive: true, scopes: true, createdAt: true, updatedAt: true } }),
    prisma.subscription.findMany({ where }),
    prisma.auditLog.count({ where }),
  ])
  const auditLog = await prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, take: MAX_AUDIT_ROWS })

  await prisma.auditLog.create({ data: { action: 'DATA_EXPORTED', entityType: 'Tenant', entityId: tenantId, tenantId, userId: session.user.id, newData: { auditRows: auditLog.length } } })

  const exportedAt = new Date().toISOString()
  const body = JSON.stringify({
    exportedAt,
    note: 'Everything the platform holds about this business, except passwords and connection secrets.' + (auditCount > MAX_AUDIT_ROWS ? ` The activity log has ${auditCount} entries; the newest ${MAX_AUDIT_ROWS} are included (ask for the rest).` : ''),
    business: { id: tenant.id, name: tenant.name, slug: tenant.slug, industry: tenant.industry, geography: tenant.geography, settings: tenant.settings, createdAt: tenant.createdAt },
    people: users,
    clients, appointments, invoices, payments, clientNotes: notes,
    documents, teamNotes: memories,
    agents, playbooks: skills, schedules, evaluations, revisions,
    cases, tasks, approvals, handovers, workflows, workflowRuns,
    connections: integrations, subscriptions,
    activityLog: auditLog,
  }, null, 2)
  const file = `${tenant.slug}-data-${exportedAt.slice(0, 10)}.json`
  return new NextResponse(body, {
    headers: { 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="${file}"`, 'cache-control': 'no-store' },
  })
}
