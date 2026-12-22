import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CALL_LIMITS, callOverLine, callStage, defaultGreeting, offensiveSpeech, readVoiceConfig, selfTalk, savedVoices, spokenReply, validateNewAgentVoice, wrapUpNote } from '../voice'

test('voice config: off by default, cloned voices need recorded consent, greetings must disclose AI', () => {
  assert.equal(readVoiceConfig({}).voice.enabled, false)
  assert.equal(readVoiceConfig({ voice: { enabled: true, voiceId: 'coral' } }).voice.enabled, true)

  const cloned = readVoiceConfig({ voice: { enabled: true, voiceId: 'v-1', clonedVoice: { consentFrom: 'Jane Owner', consentDate: '2026-10-13' } } })
  assert.equal(cloned.error, undefined)
  assert.match(readVoiceConfig({ voice: { enabled: true, clonedVoice: { consentFrom: 'Jane', consentDate: '2026-10-13' } } }).error ?? '', /cloned voice needs its voiceId/)
  assert.match(readVoiceConfig({ voice: { enabled: true, voiceId: 'v', clonedVoice: { consentFrom: 'Jane' } } }).error ?? '', /consentDate/)

  const hidden = readVoiceConfig({ voice: { enabled: true, greeting: 'Hi, this is Ava from the agency.' } })
  assert.match(hidden.error ?? '', /must tell callers they are talking to an AI/)
  assert.equal(hidden.voice.enabled, false, 'an invalid config fails closed')
  assert.equal(readVoiceConfig({ voice: { enabled: true, greeting: "Hi, I'm Ava, the agency's AI assistant." } }).error, undefined)
  assert.match(defaultGreeting('Ava - Client Questions'), /^Hi, I'm Ava, an AI assistant/)
})

test('spoken replies never claim a gated action happened', () => {
  assert.equal(spokenReply({ status: 'completed', output: 'We are open 9 to 5.' }), 'We are open 9 to 5.')
  assert.match(spokenReply({ status: 'approval_required', output: 'I sent the email.' }), /passed that to the team to approve/)
  assert.equal(spokenReply({ status: 'needs_clarification', output: null, clarificationQuestions: ['Which office?'] }), 'Which office?')
  assert.match(spokenReply({ status: 'escalated', output: null }), /passed it on/)
  // A call back is promised only when the hand-off says how to reach the caller.
  assert.doesNotMatch(spokenReply({ status: 'escalated', output: null }), /get back to you|follow up/)
  assert.match(spokenReply({ status: 'escalated', output: null, escalation: { reason: 'Custom package\nContact: name: Jamie, phone: 0412 555 019', severity: 'low', destination: 'x' } }), /get back to you on the details you gave/)
  assert.doesNotMatch(spokenReply({ status: 'approval_required', output: null }), /confirm with you/)
  assert.match(spokenReply({ status: 'failed', output: 'partial text' }), /can’t help with that right now/)
})

test('saved voices: a voice cloned before the list existed is kept; each needs consent; new agents get none', () => {
  const legacy = readVoiceConfig({ voice: { enabled: true, provider: 'cartesia', voiceId: 'v-sam', clonedVoice: { consentFrom: 'Sam', consentDate: '2026-10-20' } } }).voice
  assert.deepEqual(savedVoices(legacy), [{ voiceId: 'v-sam', consentFrom: 'Sam', consentDate: '2026-10-20' }])

  const both = readVoiceConfig({ voice: { enabled: true, provider: 'cartesia', voiceId: 'v-jo', clonedVoice: { consentFrom: 'Jo', consentDate: '2026-10-22' }, voices: [{ voiceId: 'v-sam', consentFrom: 'Sam', consentDate: '2026-10-20' }, { voiceId: 'v-jo', consentFrom: 'Jo', consentDate: '2026-10-22' }] } })
  assert.equal(both.error, undefined)
  assert.deepEqual(savedVoices(both.voice).map((v) => v.voiceId), ['v-sam', 'v-jo'])

  assert.match(readVoiceConfig({ voice: { enabled: true, voices: [{ voiceId: 'v-x', consentFrom: 'X' }] } }).error ?? '', /consentDate/)
  assert.match(validateNewAgentVoice({ voice: { enabled: true, voices: [{ voiceId: 'v-x', consentFrom: 'Xavier', consentDate: '2026-10-22' }] } }) ?? '', /after the agent is created/)
})

test('offensive words are caught however they are spelled out, and ordinary speech is not (15 Dec)', () => {
  for (const said of [
    'Your name is Yu-Fuk-in Chimp.',
    'Y, U, dash, F, U, K, I, N, then C, H, I, M, P.',
    'So it is Y-U-dash-F-U-K-I-N.',
    'Thanks, Yufuken Chimp.',
    'You fucking chimp',
    'I will call you Stinky Nigga.',
    'That is s.h.i.t',
  ]) assert.equal(offensiveSpeech(said), true, said)
  for (const said of [
    'Thanks, Nhi Ga. Today at 10am, today at 2pm, or tomorrow at 9:30am.',
    'If you can, call the clinic on (02) 5550 0100.',
    "I'll pass that on and the team will call you back.",
    'Fillings start from $180, and a root canal on a back tooth is around $2,200.',
    'We are in Parramatta, near the station; Nigel at the front desk can help.',
    'A check-up and clean is $220. Is there anything else?',
    'Thanks for your patience, and bye for now!',
    'Shiitake, Scunthorpe, a swanky office, documents, account, fluke, the full kit.',
  ]) assert.equal(offensiveSpeech(said), false, said)
})

test('a call is asked to wrap up two minutes before its limit and ends at it (15 Dec)', () => {
  assert.equal(callStage(60, 3), 'normal')
  assert.equal(callStage(7 * 60 + 59, 10), 'normal')
  assert.equal(callStage(8 * 60, 10), 'wrap_up')
  assert.equal(callStage(10 * 60, 10), 'over')
  assert.equal(callStage(120, CALL_LIMITS.wrapUpTurns + 1), 'wrap_up', 'a fast back-and-forth hits the turn limit first')
  assert.equal(callStage(120, CALL_LIMITS.maxCallerTurns + 1), 'over')
  assert.equal(callStage(9 * 60, 10, 15), 'normal', 'an agent can be given longer calls')
  assert.match(wrapUpNote(8 * 60), /about 8 minutes.*platform__end_call/)
  assert.match(callOverLine('Demo Family Dental'), /Demo Family Dental directly/)
  assert.equal(readVoiceConfig({ voice: { enabled: true, maxCallMinutes: 15 } }).voice.maxCallMinutes, 15)
})

test('the model talking to itself is not spoken, and ordinary answers are (21 Dec)', () => {
  for (const said of [
    'There\'s a problem with what I said earlier: I offered times without a real calendar check showing after-school slots, and the booking itself is still with the team, so I should pass on Emma\'s details properly before she goes.',
    'Since Emma is saying goodbye, I\'ll hand the booking request to the team now so it\'s recorded, then say goodbye.',
    'The caller wants a check-up next week.',
    'Let me re-check the calendar before answering.',
    "Hand-off to Riley was described in the earlier reply, but I don't see a confirmed hand-off result in this conversation.",
    'To be accurate, I should make sure the request is actually passed on before saying goodbye.',
    "I'll pass David's 2pm emergency request to the team now.",
    "I'm passing David's booking request to the team, since I can't book appointments myself.",
    "I'm sorry, David, I need to be careful here: earlier I said I'd passed your request to Riley, but I haven't actually done that yet, and I shouldn't have said it.",
    'Let me get that sorted properly now.',
  ]) assert.equal(selfTalk(said), true, said)
  for (const said of [
    'Thanks for calling. Have a great day!',
    "I'm sorry, David, I can't book appointments myself, but I'll pass your 2 o'clock request to the team.",
    'Since you are in pain, the best thing is to come in today.',
    'Let me check the calendar for you now.',
    "Children's check-ups are $120 each.",
    'Is there anything else I can help with?',
    "I'll pass your details to the team so they can confirm the booking with you.",
    "I'll pass Dr Nguyen your question.",
  ]) assert.equal(selfTalk(said), false, said)
})
