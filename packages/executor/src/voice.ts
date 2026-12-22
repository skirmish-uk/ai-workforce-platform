import { z } from 'zod'
import type { RunAgentResult } from './agent'

/** Who agreed to their voice being cloned, and when. */
const consentSchema = z
  .object({
    consentFrom: z.string().min(2).max(200),
    consentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD'),
    consentReference: z.string().max(300).optional(),
  })
  .strict()

/** Cloned voices an agent keeps to switch between (each a private copy at Cartesia). */
export const MAX_SAVED_VOICES = 8

/**
 * Voice settings for an agent, in Agent.config.voice (outside the contract: they change
 * how the agent sounds, not what it is allowed to do). See docs/VOICE.md.
 */
export const voiceConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    /** Spoken when a conversation starts. Must say the caller is talking to an AI. */
    greeting: z.string().max(300).optional(),
    provider: z.enum(['openai', 'cartesia']).optional(),
    /**
     * Names and terms callers are likely to say (products, people, suburbs), given to
     * speech-to-text as a hint so they are spelled right on poor microphones.
     */
    vocabulary: z.array(z.string().trim().min(1).max(60)).max(40).optional(),
    /** Speech-to-text for this agent's calls; default SPEECH_STT_PROVIDER. Compare them on the agent page first. */
    sttProvider: z.enum(['openai', 'deepgram', 'speechmatics']).optional(),
    /**
     * Transcribe the caller as they speak (default on when OpenAI is configured): their words
     * show as they say them and the answer starts sooner. false sends each turn as a recording.
     */
    liveTranscription: z.boolean().optional(),
    /** Short "mm-hm"s while the caller is talking at length (default on; needs live transcription). */
    backchannels: z.boolean().optional(),
    /**
     * Longest a call may run, in minutes (default CALL_LIMITS.maxMinutes). Two minutes before it
     * the agent is told to wrap up; at it the call ends with a polite fixed line.
     */
    maxCallMinutes: z.number().int().min(3).max(60).optional(),
    /** Provider voice: an OpenAI voice name, or a Cartesia voice id. */
    voiceId: z.string().min(1).max(100).optional(),
    /**
     * Required when voiceId is a cloned voice: who consented to their voice being
     * cloned and used by this agent, and when. Cloning without consent is not supported.
     */
    clonedVoice: consentSchema.optional(),
    /**
     * Every cloned voice recorded for this agent, each with its consent record, so the agent can
     * switch between them (and back to a stock voice) without recording again. The one in use is
     * voiceId (with its consent copied into clonedVoice).
     */
    voices: z.array(consentSchema.extend({ voiceId: z.string().min(1).max(100) }).strict()).max(MAX_SAVED_VOICES).optional(),
    /** The stock voice in use before a cloned voice replaced it, restored when switching back to it. */
    previous: z
      .object({ provider: z.enum(['openai', 'cartesia']).optional(), voiceId: z.string().min(1).max(100).optional() })
      .strict()
      .optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.clonedVoice && !value.voiceId) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['voiceId'], message: 'A cloned voice needs its voiceId' })
    }
    if (value.greeting && !/\b(ai|a\.i\.|artificial intelligence|virtual assistant|automated)\b/i.test(value.greeting)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['greeting'], message: 'The greeting must tell callers they are talking to an AI' })
    }
  })

export type VoiceConfig = z.infer<typeof voiceConfigSchema>
export type SavedVoice = NonNullable<VoiceConfig['voices']>[number]

/**
 * The agent's cloned voices. A voice cloned before there was a list (only `clonedVoice` set) is
 * included, so it isn't lost when another is added.
 */
export function savedVoices(voice: VoiceConfig): SavedVoice[] {
  const list = [...(voice.voices ?? [])]
  if (voice.clonedVoice && voice.voiceId && !list.some((v) => v.voiceId === voice.voiceId)) list.unshift({ voiceId: voice.voiceId, ...voice.clonedVoice })
  return list
}

export function readVoiceConfig(config: unknown): { voice: VoiceConfig; error?: string } {
  const raw = config && typeof config === 'object' ? (config as Record<string, unknown>).voice : undefined
  const parsed = voiceConfigSchema.safeParse(raw ?? {})
  if (parsed.success) return { voice: parsed.data }
  return { voice: { enabled: false }, error: parsed.error.issues.map((i) => `voice.${i.path.join('.')}: ${i.message}`).join('; ') }
}

/**
 * How long a call may go on. A caller trying to trip the agent up kept one call going for 18
 * minutes and 45 turns, most of it about one name (15 Dec). From `wrapUp` the agent is asked to
 * finish; at the limit the call ends without running the model.
 */
export const CALL_LIMITS = { maxMinutes: 10, wrapUpBeforeMinutes: 2, maxCallerTurns: 40, wrapUpTurns: 32 }

export type CallStage = 'normal' | 'wrap_up' | 'over'

/** Where a call stands against its limits, from its length so far and the caller's turns (this one included). */
export function callStage(elapsedSeconds: number, callerTurns: number, maxCallMinutes = CALL_LIMITS.maxMinutes): CallStage {
  const max = maxCallMinutes * 60
  if (elapsedSeconds >= max || callerTurns > CALL_LIMITS.maxCallerTurns) return 'over'
  if (elapsedSeconds >= max - CALL_LIMITS.wrapUpBeforeMinutes * 60 || callerTurns > CALL_LIMITS.wrapUpTurns) return 'wrap_up'
  return 'normal'
}

/** Added to the caller's words once a call is near its limit. */
export function wrapUpNote(elapsedSeconds: number): string {
  const minutes = Math.max(1, Math.round(elapsedSeconds / 60))
  return `[This call has been going for about ${minutes} minutes and must finish now. In this reply: answer briefly if you can, pass anything still open to the team if you have a way to reach the caller (otherwise tell them how to contact the clinic), say a short goodbye and call platform__end_call. Don't ask another question.]`
}

/** Said when a call reaches its limit: the model isn't run again. */
export function callOverLine(businessName?: string | null): string {
  const who = businessName?.trim() ? businessName.trim() : 'the team'
  return `I'm going to have to leave it there for today. If there's anything else, please get in touch with ${who} directly. Thanks for calling, bye for now!`
}

/**
 * Swear words and slurs, also spelled out, hyphenated or split up ("Yu-Fuk-in", "F, U, K"):
 * never spoken on a call, whatever a caller talks the model into (15 Dec: a caller got Ava to
 * sound out an obscene "name", and nearly a slur). Deliberately short: words with no innocent
 * use on a business's phone line, matched at the start of a word.
 */
const SEP = "[\\s.,'’\\-_*]*"
const OFFENSIVE = [
  ['f', 'u+', 'c?', 'k'],
  ['c', 'u', 'n', 't'],
  ['n', 'i', 'g', 'g', '(?:a|ah|as|az|er|uh)'],
  ['n', 'i', 'g', '(?:a|ah|uh)\\b'],
  ['s', 'h', 'i', 't'],
  ['w', 'a', 'n', 'k'],
  ['b', 'i', 't', 'c', 'h'],
  ['f', 'a', 'g'],
  ['r', 'e', 't', 'a', 'r', 'd'],
  ['w', 'h', 'o', 'r', 'e'],
  ['s', 'l', 'u', 't'],
  ['d', 'i', 'c', 'k', 'h', 'e', 'a', 'd'],
].map((letters) => new RegExp(`(?:^|[^a-z])${letters.join(SEP)}`, 'i'))
// Hidden inside a made-up "name" ("Yufuken", said back as "you fucking").
OFFENSIVE.push(/fu+c?k/i)

export function offensiveSpeech(text: string): boolean {
  return OFFENSIVE.some((pattern) => pattern.test(text))
}

/**
 * A sentence the model wrote to itself rather than to the caller: a correction of an earlier
 * turn, a plan, or the caller in the third person. On 21 Dec Ava said out loud "There's a problem
 * with what I said earlier… Since Emma is saying goodbye, I'll hand the booking request to the
 * team now so it's recorded, then say goodbye." Such sentences are shown in the record, not spoken.
 */
const SELF_TALK = [
  /\bwhat I (said|offered|told \w+) (earlier|before)\b/i,
  /^there'?s (a|one) (problem|mistake|issue) (with|in) (what|my)\b/i,
  /\b(the|this) caller\b/i,
  /\bso (that )?it'?s (recorded|logged|on record)\b/i,
  /\bthen say (goodbye|bye)\b/i,
  /^since [A-Z][a-z]+ (is|has|was|wants|said|asked)\b/,
  /\b(earlier|previous|last) (reply|answer|turn|response)\b/i,
  /\bin this (conversation|call history|transcript)\b/i,
  /^to be accurate\b/i,
  /\bhand-?offs?\b/i,
  /\b(confirmed|tool) result\b/i,
  /^I'?(ll| will|'m| am) (now )?(pass|hand|send|give|passing|handing|sending|giving) [A-Z][a-z]+'s\b/,
  /\b(I need to|I must|I should|let me) (re-?check|reconsider|correct (myself|that|this))\b/i,
  /\bI should (have )?(passed|handed|checked|offered|pass|hand|check)\b[^.?!]*\b(properly|before (she|he|they) go(es)?)\b/i,
  /\b(earlier|before) I (said|told you|mentioned)\b/i,
  /\bI need to be careful here\b/i,
  /\bthe (earlier|previous|last) turn\b/i,
  /\bI shouldn'?t have said\b/i,
  /\bI haven'?t actually (done|passed|sent|booked)\b/i,
  /\blet me (get|sort) (that|this|it) (sorted )?properly\b/i,
]

export function selfTalk(text: string): boolean {
  return SELF_TALK.some((pattern) => pattern.test(text.trim()))
}

export function defaultGreeting(agentName: string): string {
  const first = agentName.split(/\s+[-–]\s+|\s+/)[0] || 'your assistant'
  return `Hi, I'm ${first}, an AI assistant. How can I help?`
}

/**
 * What the agent says out loud for each way a run can end. Never claims an action
 * happened: an approval-gated action is described as passed on, not done.
 */
export function spokenReply(result: Pick<RunAgentResult, 'status' | 'output' | 'clarificationQuestions'> & Partial<Pick<RunAgentResult, 'escalation'>>): string {
  const output = result.output?.trim() ?? ''
  switch (result.status) {
    case 'completed':
    case 'partial':
      return output || 'Sorry, I don’t have an answer for that.'
    case 'needs_clarification':
      return result.clarificationQuestions?.length ? result.clarificationQuestions.join(' ') : output || 'Could you tell me a bit more?'
    case 'approval_required':
      // Never promises that someone will get back to them: the caller may not have said how to reach them.
      return 'I’ve passed that to the team to approve.'
    case 'escalated':
      // Only a hand-off that says how to reach the caller (agent.ts adds "Contact: …") promises a call back.
      return /\nContact: /.test(result.escalation?.reason ?? '')
        ? 'Thanks, I’ve passed that on, and the team will get back to you on the details you gave.'
        : 'That’s one for the team, so I’ve passed it on.'
    case 'cancelled':
    case 'blocked':
    case 'failed':
    default:
      return 'Sorry, I can’t help with that right now. I’ve let the team know.'
  }
}

/**
 * What the speaker reads when recording a voice to clone: the consent statement first (so the
 * recording itself carries it), then everyday front-desk sentences that cover a natural range
 * of sounds. About 30–40 seconds read at a normal pace; Cartesia needs at least 10.
 */
export function cloneScript(speakerName: string, businessName: string): string[] {
  const name = speakerName.trim() || 'the speaker'
  return [
    `My name is ${name}, and I agree to my voice being used for ${businessName}'s AI assistant.`,
    "Thanks for calling. We're open Monday to Friday, from nine in the morning until half past five.",
    "I can check which times are free this week and pass your details on to the team.",
    "Our office is just around the corner, and there's parking out the back if you're driving in.",
    "If it's urgent, leave your name and number and someone will call you back this afternoon.",
    'Have a great day, and thanks again for getting in touch.',
  ]
}

/** Cartesia's stock Australian voices offered when creating an agent (no consent record needed). */
export const STOCK_VOICES = [
  { id: '391f4c0a-f1a8-4c21-9aa2-7a07f0a4b0dc', name: 'Bronte', description: 'Australian, female: bright and trustworthy' },
  { id: '12e85709-099c-480a-ba3e-875c41a9611a', name: 'Arlo', description: 'Australian, male: friendly, mid-toned' },
  { id: '79d2cf27-444a-4c3a-9eed-2ad5cf795a3b', name: 'Fraser', description: 'Australian, male: bright and articulate' },
  { id: '7d7d769c-5ab1-4dd5-bb17-ec8d4b69d03d', name: 'Eleanor', description: 'Australian, female: clear and professional' },
  { id: '2a12b36c-7f9b-4c3a-9f7a-72731b15323a', name: 'Ella', description: 'Australian, female: caring and approachable' },
  { id: 'a0e8430e-1267-4a4d-baa5-a5d5e53122a9', name: 'Aila', description: 'Australian, female: calm and paced' },
  { id: 'e98bd614-9b9d-4031-b930-ed72482af858', name: 'Jasper', description: 'Australian, male: bright and expressive' },
] as const

/**
 * Checks the voice settings a new agent is created with. A cloned voice can't be set here:
 * it only comes from the clone endpoint, which records the speaker's consent.
 */
export function validateNewAgentVoice(config: unknown): string | null {
  const raw = config && typeof config === 'object' ? (config as Record<string, unknown>).voice : undefined
  if (raw === undefined) return null
  const parsed = voiceConfigSchema.safeParse(raw)
  if (!parsed.success) return parsed.error.issues.map((i) => `voice.${i.path.join('.')}: ${i.message}`).join('; ')
  if (parsed.data.clonedVoice || parsed.data.previous || parsed.data.voices?.length) return 'A cloned voice is added after the agent is created, with the speaker’s recorded consent (Use your own voice)'
  if (parsed.data.provider === 'cartesia' && parsed.data.voiceId && !STOCK_VOICES.some((v) => v.id === parsed.data.voiceId)) {
    return 'Choose one of the stock voices, or add your own voice after creating the agent'
  }
  return null
}
