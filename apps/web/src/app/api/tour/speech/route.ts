import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@ai-workforce/auth'
import { prisma } from '@ai-workforce/db'
import { safeErrorMessage } from '@ai-workforce/domain'
import { SPEECH_PCM_RATE } from '@ai-workforce/llm'
import { cachedSpeech } from '../../agents/[id]/voice/speech-cache'
import { reserveSpeech } from '../../agents/[id]/voice/tts-budget'
import { TOUR_VOICES, tourLine } from '../../../../lib/tour-script'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET /api/tour/speech?step=&line= — one line of the guided tour (lib/tour-script.ts), spoken.
 * Only the tour's own lines, never text sent by the browser. Each is voiced once and then served
 * from the speech cache (30 days), so replaying the tour costs nothing; the first time counts
 * against the signed-in business's monthly voice limit like any other speech.
 */
export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const params = request.nextUrl.searchParams
  const line = tourLine(Number(params.get('step')), Number(params.get('line')))
  if (!line) return NextResponse.json({ error: 'No such line' }, { status: 404 })
  const voice = TOUR_VOICES[line.voice]
  try {
    const tenant = await prisma.tenant.findUnique({ where: { id: session.user.tenantId }, select: { settings: true } })
    const clip = await cachedSpeech(line.text, { voiceId: voice.voiceId, provider: voice.provider }, (characters) =>
      reserveSpeech(session.user.tenantId, tenant?.settings, characters, voice.provider)
    )
    return NextResponse.json({ pcm: clip.pcm, words: clip.words, rate: SPEECH_PCM_RATE }, { headers: { 'Cache-Control': 'private, max-age=3600' } })
  } catch (error) {
    // The tour still runs without sound: the page shows the words and waits as long as reading them takes.
    return NextResponse.json({ error: safeErrorMessage(error) }, { status: 503 })
  }
}
