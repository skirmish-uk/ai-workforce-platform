import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@ai-workforce/auth'
import { prisma } from '@ai-workforce/db'
import { hasPermission } from '@ai-workforce/domain'
import { enqueueEmbedDocument } from '@ai-workforce/queue'
import { UserRole, type Prisma } from '@prisma/client'
import { z } from 'zod'
import { MAX_DOCUMENT_CHARS, agentChoiceSchema, readUploadedText, setDocumentAgents, titleFromFileName, type AgentChoice } from './shared'
import { enforcePlanLimit } from '../../../lib/plan-limits'

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const page = parseInt(searchParams.get('page') || '1')
    const pageSize = parseInt(searchParams.get('pageSize') || '20')
    const search = searchParams.get('search') || undefined
    const tenantId = session.user.tenantId

    const userRole = session.user.role as UserRole

    if (!hasPermission(userRole, 'knowledge:read')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const where: Record<string, unknown> = { tenantId }
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { content: { contains: search, mode: 'insensitive' } },
      ]
    }

    const [documents, total] = await Promise.all([
      prisma.knowledgeDocument.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          _count: { select: { sources: true } },
        },
      }),
      prisma.knowledgeDocument.count({ where }),
    ])

    return NextResponse.json({
      data: documents,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    })
  } catch (error) {
    console.error('Error listing knowledge documents:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

/**
 * POST /api/knowledge: a new document, either an uploaded text file (multipart: "file", optional
 * "title", optional "agents" = "all" or a JSON array of agent ids) or typed text (JSON:
 * { title, content, agents }). It is attached to the chosen agents (default: every agent), since
 * agents only search the documents attached to them, then chunked and embedded in the background.
 */
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const userRole = session.user.role as UserRole

    if (!hasPermission(userRole, 'knowledge:write')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const overLimit = await enforcePlanLimit(userRole, session.user.tenantId, 'maxKnowledgeDocuments')
    if (overLimit) return overLimit

    let title: string
    let content: string
    let agents: AgentChoice = 'all'
    let metadata: Record<string, unknown>
    let contentType: string
    if ((request.headers.get('content-type') ?? '').includes('application/json')) {
      const parsed = writtenSchema.safeParse(await request.json().catch(() => null))
      if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Give the document a title and some text' }, { status: 400 })
      ;({ title, content } = parsed.data)
      agents = parsed.data.agents ?? 'all'
      metadata = { source: 'written' }
      contentType = 'text/markdown'
    } else {
      const formData = await request.formData()
      const file = formData.get('file')
      if (!(file instanceof File)) return NextResponse.json({ error: 'Choose a file to upload' }, { status: 400 })
      const read = await readUploadedText(file)
      if ('error' in read) return NextResponse.json({ error: read.error }, { status: 400 })
      content = read.text
      contentType = read.contentType
      const givenTitle = formData.get('title')
      title = (typeof givenTitle === 'string' && givenTitle.trim() && givenTitle !== file.name ? givenTitle.trim() : titleFromFileName(file.name)).slice(0, 200)
      const agentField = formData.get('agents')
      if (typeof agentField === 'string' && agentField !== 'all') {
        const choice = agentChoiceSchema.safeParse((() => { try { return JSON.parse(agentField || '[]') } catch { return null } })())
        if (!choice.success) return NextResponse.json({ error: 'Invalid agent list' }, { status: 400 })
        agents = choice.data
      }
      metadata = { source: 'upload', fileName: file.name, fileSize: file.size }
    }

    const document = await prisma.knowledgeDocument.create({
      data: { title, content, contentType, metadata: metadata as Prisma.InputJsonValue, tenantId: session.user.tenantId },
    })
    const attached = await setDocumentAgents(session.user.tenantId, document.id, agents)

    await prisma.auditLog.create({
      data: {
        action: 'KNOWLEDGE_UPLOAD',
        entityType: 'KnowledgeDocument',
        entityId: document.id,
        tenantId: session.user.tenantId,
        userId: session.user.id,
        newData: { title: document.title, contentType: document.contentType, characters: content.length, agents: attached },
      },
    })

    // Chunk + embed asynchronously; the document is searchable via keyword fallback
    // immediately, and semantically once the embed-document job completes.
    await enqueueEmbedDocument({ documentId: document.id })

    return NextResponse.json({ ...document, agentsAttached: attached }, { status: 201 })
  } catch (error) {
    console.error('Error uploading knowledge document:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

const writtenSchema = z.object({
  title: z.string().trim().min(1, 'Give the document a title').max(200),
  content: z.string().trim().min(1, 'Write or paste some text').max(MAX_DOCUMENT_CHARS, 'The text is too long: split it into smaller documents'),
  agents: agentChoiceSchema.optional(),
})
