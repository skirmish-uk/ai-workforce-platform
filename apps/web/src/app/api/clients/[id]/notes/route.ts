import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@ai-workforce/db'
import { audit, recordsSession } from '../../../../../lib/records'

const noteSchema = z.object({ body: z.string().trim().min(1, 'Write a note first').max(2000) })

/** POST /api/clients/[id]/notes — a staff note on the record. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const s = await recordsSession(request)
  if (s instanceof NextResponse) return s
  const { id } = await params
  const found = await prisma.client.findFirst({ where: { id, tenantId: s.tenantId }, select: { id: true } })
  if (!found) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const parsed = noteSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Write a note first' }, { status: 400 })
  const note = await prisma.clientNote.create({ data: { tenantId: s.tenantId, clientId: found.id, body: parsed.data.body, userId: s.userId } })
  await audit(s, 'CLIENT_NOTE_ADDED', 'Client', found.id, { noteId: note.id })
  return NextResponse.json(note, { status: 201 })
}
