import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@ai-workforce/auth'
import { prisma } from '@ai-workforce/db'
import { hasPermission, canAccessTenant } from '@ai-workforce/domain'
import { UserRole } from '@prisma/client'
import { z } from 'zod'
import { enqueueEmbedDocument } from '@ai-workforce/queue'
import { MAX_DOCUMENT_CHARS, agentChoiceSchema, setDocumentAgents } from '../shared'

async function checkDocAccess(session: { user: { id: string; role: string; tenantId: string } }, docId: string) {
  const doc = await prisma.knowledgeDocument.findUnique({ where: { id: docId } })
  if (!doc) throw new Error('NOT_FOUND')
  
  if (!canAccessTenant(session.user.role as UserRole, session.user.tenantId, doc.tenantId)) {
    throw new Error('FORBIDDEN')
  }
  return doc
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { id } = await params
    await checkDocAccess(session, id)

    const doc = await prisma.knowledgeDocument.findUnique({
      where: { id },
      include: {
        sources: { include: { agent: { select: { id: true, name: true, role: true } } } },
      },
    })

    if (!doc) {
      return NextResponse.json({ error: 'Document not found' }, { status: 404 })
    }

    return NextResponse.json(doc)
  } catch (error) {
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
    if (error instanceof Error && error.message === 'NOT_FOUND') {
      return NextResponse.json({ error: 'Document not found' }, { status: 404 })
    }
    console.error('Error fetching document:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

const updateSchema = z.object({
  title: z.string().trim().min(1, 'Give the document a title').max(200).optional(),
  content: z.string().trim().min(1, 'The document needs some text').max(MAX_DOCUMENT_CHARS, 'The text is too long: split it into smaller documents').optional(),
  agents: agentChoiceSchema.optional(),
})

/**
 * PUT /api/knowledge/[id] { title?, content?, agents? }: edit a document and which agents use it.
 * Changed text is re-chunked and re-embedded in the background (the old chunks are replaced).
 */
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    if (!hasPermission(session.user.role as UserRole, 'knowledge:write')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
    const { id } = await params
    const doc = await checkDocAccess(session, id)
    const parsed = updateSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, { status: 400 })
    const { title, content, agents } = parsed.data
    const contentChanged = content !== undefined && content !== doc.content

    const updated = await prisma.knowledgeDocument.update({
      where: { id },
      data: { ...(title !== undefined ? { title } : {}), ...(contentChanged ? { content } : {}) },
    })
    const attached = agents !== undefined ? await setDocumentAgents(doc.tenantId, id, agents) : undefined

    await prisma.auditLog.create({
      data: {
        action: 'KNOWLEDGE_UPDATE',
        entityType: 'KnowledgeDocument',
        entityId: id,
        tenantId: doc.tenantId,
        userId: session.user.id,
        oldData: { title: doc.title, characters: doc.content.length },
        newData: { title: updated.title, characters: updated.content.length, contentChanged, ...(attached !== undefined ? { agents: attached } : {}) },
      },
    })
    if (contentChanged) await enqueueEmbedDocument({ documentId: id })

    return NextResponse.json({ ...updated, contentChanged })
  } catch (error) {
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
    if (error instanceof Error && error.message === 'NOT_FOUND') {
      return NextResponse.json({ error: 'Document not found' }, { status: 404 })
    }
    console.error('Error updating document:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { id } = await params
    const doc = await checkDocAccess(session, id)

    const userRole = session.user.role as UserRole
    if (!hasPermission(userRole, 'knowledge:delete')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    await prisma.knowledgeDocument.delete({ where: { id } })

    await prisma.auditLog.create({
      data: {
        action: 'KNOWLEDGE_DELETE',
        entityType: 'KnowledgeDocument',
        entityId: id,
        tenantId: doc.tenantId,
        userId: session.user.id,
        oldData: { title: doc.title, contentType: doc.contentType, characters: doc.content.length },
      },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
    if (error instanceof Error && error.message === 'NOT_FOUND') {
      return NextResponse.json({ error: 'Document not found' }, { status: 404 })
    }
    console.error('Error deleting document:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}