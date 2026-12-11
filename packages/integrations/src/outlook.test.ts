import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import {
  OutlookAdapter,
  OutlookCalendarAdapter,
  clearMicrosoftTokenCache,
  freeSlotsBetween,
  fromGraphTime,
  grantedMicrosoftServices,
  microsoftAccessToken,
  microsoftConnectUrl,
  newerMicrosoftCredentials,
  outlookLabelChanges,
  outlookLabels,
  parseMailQuery,
  toGraphMailQuery,
  toGraphTime,
} from './index'

/**
 * Microsoft 365 (Outlook) adapters against a fake Microsoft: global fetch is replaced, so
 * nothing leaves the machine and no account is needed. Each test lists the Graph calls it
 * expects and what they return.
 */

const ENV = { MICROSOFT_CLIENT_ID: 'client-id', MICROSOFT_CLIENT_SECRET: 'client-secret' }
const FRESH = { access_token: 'at-1', refresh_token: 'rt-1', expires_at: Date.now() + 3_600_000 }

interface Call { method: string; url: URL; body: unknown; headers: Record<string, string> }
type Responder = (call: Call) => { status?: number; json?: unknown; headers?: Record<string, string> } | undefined

const realFetch = globalThis.fetch
let calls: Call[] = []

function fakeMicrosoft(responders: Responder[]) {
  globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    const headers = Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]))
    const raw = init.body
    const body = typeof raw === 'string' ? (raw.startsWith('{') ? JSON.parse(raw) : Object.fromEntries(new URLSearchParams(raw))) : raw instanceof URLSearchParams ? Object.fromEntries(raw) : undefined
    const call: Call = { method: init.method ?? 'GET', url, body, headers }
    calls.push(call)
    for (const r of responders) {
      const res = r(call)
      if (res) return new Response(res.json === undefined ? null : JSON.stringify(res.json), { status: res.status ?? 200, headers: res.headers })
    }
    throw new Error(`unexpected call ${call.method} ${url.pathname}${url.search}`)
  }) as typeof fetch
}

const at = (method: string, path: string | RegExp, json: unknown, status = 200): Responder => (c) =>
  c.method === method && (typeof path === 'string' ? c.url.pathname === `/v1.0${path}` : path.test(c.url.pathname)) ? { json, status } : undefined

beforeEach(() => {
  calls = []
  clearMicrosoftTokenCache()
})
afterEach(() => {
  globalThis.fetch = realFetch
})

async function run(adapter: OutlookAdapter | OutlookCalendarAdapter, name: string, input: unknown, creds: Record<string, unknown> = FRESH) {
  const action = adapter.actions.find((a) => a.name === name)
  if (!action) throw new Error(`no action ${name}`)
  return (await action.execute(action.inputSchema.parse(input), creds)) as Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
}

// ------------------------------------------------------------------------------ pure helpers

test('Gmail-style queries become a Graph $filter, or $search when they name people or words', () => {
  const now = new Date('2026-12-03T00:00:00Z')
  const unread = toGraphMailQuery(parseMailQuery('is:unread newer_than:7d', now).search)
  assert.equal(unread.search, undefined)
  assert.equal(unread.filter, 'receivedDateTime ge 2026-11-26T00:00:00.000Z and isRead eq false')

  const label = toGraphMailQuery(parseMailQuery("label:Needs_reply is:starred", now).search)
  assert.match(label.filter!, /^receivedDateTime ge 1900-01-01T00:00:00.000Z and flag\/flagStatus eq 'flagged' and categories\/any\(c:c eq 'Needs reply'\)$/)

  const people = toGraphMailQuery(parseMailQuery('from:maria@cloudnine.com subject:"Q3 proposal" is:unread after:2026/11/01', now).search)
  assert.equal(people.filter, undefined)
  assert.equal(people.search, '"from:maria@cloudnine.com subject:\\"Q3 proposal\\" received>=2026-11-01"')
  assert.deepEqual(people.local, { isRead: false })

  // OData strings are quoted safely.
  assert.match(toGraphMailQuery({ keyword: "O'Brien" }).filter!, /c eq 'O''Brien'/)
})

test('labels map to read state, flag, importance and categories; folders are moves', () => {
  assert.deepEqual(outlookLabels({ isRead: false, flag: { flagStatus: 'flagged' }, importance: 'high', categories: ['Lead'] }, 'INBOX'), ['INBOX', 'UNREAD', 'STARRED', 'IMPORTANT', 'Lead'])
  assert.deepEqual(outlookLabelChanges({ categories: ['Lead', 'Old'] }, ['STARRED', 'Hot lead', 'UNREAD'], ['old', 'IMPORTANT']), {
    flag: { flagStatus: 'flagged' },
    isRead: false,
    importance: 'normal',
    categories: ['Lead', 'Hot lead'],
  })
  assert.deepEqual(outlookLabelChanges({}, [], ['UNREAD']), { isRead: true })
  assert.throws(() => outlookLabelChanges({}, [], ['INBOX']), /outlook__move_email/)
  assert.throws(() => outlookLabelChanges({}, ['a,b']), /category/)
})

test('times go to Graph in UTC and come back as ISO; free slots follow the Google rule', () => {
  assert.deepEqual(toGraphTime('2026-12-10T13:00:00+11:00'), { dateTime: '2026-12-10T02:00:00.000', timeZone: 'UTC' })
  assert.equal(fromGraphTime({ dateTime: '2026-12-10T02:00:00.0000000', timeZone: 'UTC' }), '2026-12-10T02:00:00.000Z')
  const slots = freeSlotsBetween(
    [{ start: '2026-12-10T01:00:00.000Z', end: '2026-12-10T02:00:00.000Z' }, { start: '2026-12-09T23:00:00.000Z', end: '2026-12-09T23:30:00.000Z' }],
    '2026-12-09T22:00:00.000Z',
    '2026-12-10T03:00:00.000Z',
    30
  )
  assert.deepEqual(slots, [
    { start: '2026-12-09T22:00:00.000Z', end: '2026-12-09T22:30:00.000Z' },
    { start: '2026-12-09T23:30:00.000Z', end: '2026-12-10T00:00:00.000Z' },
    { start: '2026-12-10T02:00:00.000Z', end: '2026-12-10T02:30:00.000Z' },
  ])
})

test('the sign-in link asks for a refresh token and mail + calendar; granted scopes are matched either way they are written', () => {
  const url = new URL(microsoftConnectUrl('https://x.example/api/integrations/microsoft/callback', 'STATE', ['mail', 'calendar'], ENV))
  assert.equal(url.origin + url.pathname, 'https://login.microsoftonline.com/organizations/oauth2/v2.0/authorize')
  assert.equal(url.searchParams.get('state'), 'STATE')
  assert.equal(url.searchParams.get('scope'), 'offline_access openid profile email User.Read Mail.ReadWrite Mail.Send Calendars.ReadWrite')
  assert.deepEqual(grantedMicrosoftServices('https://graph.microsoft.com/Mail.ReadWrite https://graph.microsoft.com/Mail.Send User.Read', ['mail', 'calendar']), { granted: ['mail'], missing: ['calendar'] })
  assert.deepEqual(grantedMicrosoftServices('mail.readwrite mail.send calendars.readwrite', ['mail', 'calendar']).granted, ['mail', 'calendar'])
})

// ------------------------------------------------------------------------------ tokens

test('an expired access token is refreshed once for concurrent calls, and the newer tokens are handed back to be stored', async () => {
  const expired = { access_token: 'old', refresh_token: 'rt-1', expires_at: Date.now() - 1000, account: 'me@biz.com.au' }
  let refreshes = 0
  fakeMicrosoft([
    (c) => {
      if (!c.url.pathname.endsWith('/oauth2/v2.0/token')) return undefined
      refreshes++
      assert.deepEqual(c.body, { client_id: 'client-id', client_secret: 'client-secret', grant_type: 'refresh_token', refresh_token: 'rt-1' })
      return { json: { access_token: 'at-2', refresh_token: 'rt-2', expires_in: 3600, scope: 'Mail.ReadWrite' } }
    },
  ])
  const tokens = await Promise.all([microsoftAccessToken(expired, { env: ENV }), microsoftAccessToken(expired, { env: ENV })])
  assert.deepEqual(tokens, ['at-2', 'at-2'])
  assert.equal(refreshes, 1)
  const newer = newerMicrosoftCredentials(expired)
  assert.equal(newer?.access_token, 'at-2')
  assert.equal(newer?.refresh_token, 'rt-2')
  assert.equal(newer?.account, 'me@biz.com.au', 'other stored fields are kept')
  // Once stored, there is nothing newer.
  assert.equal(newerMicrosoftCredentials(newer!), null)
})

test('a revoked connection says to reconnect', async () => {
  fakeMicrosoft([(c) => (c.url.pathname.endsWith('/token') ? { status: 400, json: { error: 'invalid_grant', error_description: 'AADSTS70008: expired' } } : undefined)])
  await assert.rejects(microsoftAccessToken({ refresh_token: 'rt-x', expires_at: 0 }, { env: ENV }), /Reconnect it on the Integrations page/)
})

test('a rejected token is refreshed and the call retried once', async () => {
  const outlook = new OutlookAdapter(ENV)
  let graphCalls = 0
  fakeMicrosoft([
    (c) => (c.url.pathname.endsWith('/token') ? { json: { access_token: 'at-new', refresh_token: 'rt-new', expires_in: 3600 } } : undefined),
    (c) => {
      if (c.url.pathname !== '/v1.0/me/mailFolders') return undefined
      graphCalls++
      return c.headers.authorization === 'Bearer at-new' ? { json: { value: [] } } : { status: 401, json: { error: { code: 'InvalidAuthenticationToken', message: 'expired' } } }
    },
    at('GET', /^\/v1\.0\/me\/mailFolders\/\w+$/, { id: 'x' }),
  ])
  const result = await run(outlook, 'list_folders', {})
  assert.deepEqual(result.folders, [])
  assert.equal(graphCalls, 2)
  assert.equal(outlook.updatedCredentials(FRESH)?.refresh_token, 'rt-new')
})

// ------------------------------------------------------------------------------ email

test('list_emails reads the inbox newest first with immutable ids, in the same shape as Gmail', async () => {
  const outlook = new OutlookAdapter(ENV)
  fakeMicrosoft([
    at('GET', '/me/mailFolders/inbox', { id: 'INBOX-ID', displayName: 'Inbox' }),
    at('GET', '/me/mailFolders/INBOX-ID/messages', {
      value: [{ id: 'AAMk1', conversationId: 'conv1', subject: 'Proposal', from: { emailAddress: { name: 'Maria Lopez', address: 'maria@cloudnine.com' } }, isRead: false, importance: 'normal', categories: ['Lead'], bodyPreview: 'Hi there,\n  can we talk', receivedDateTime: '2026-12-02T23:00:00Z' }],
    }),
  ])
  const result = await run(outlook, 'list_emails', { query: 'is:unread', maxResults: 5 })
  assert.deepEqual(result.messages, [{ id: 'AAMk1', threadId: 'conv1', labelIds: ['INBOX', 'UNREAD', 'Lead'], snippet: 'Hi there, can we talk', from: 'Maria Lopez <maria@cloudnine.com>', to: '', subject: 'Proposal', date: '2026-12-02T23:00:00Z' }])
  const list = calls.find((c) => c.url.pathname.endsWith('/messages'))!
  assert.equal(list.url.searchParams.get('$filter'), 'receivedDateTime ge 1900-01-01T00:00:00.000Z and isRead eq false')
  assert.equal(list.url.searchParams.get('$orderby'), 'receivedDateTime desc')
  assert.equal(list.url.searchParams.get('$top'), '5')
  assert.match(list.headers.prefer, /IdType="ImmutableId"/)
})

test('a reply is created from the original so it stays in the conversation, with exactly the approved recipients and subject', async () => {
  const outlook = new OutlookAdapter(ENV)
  fakeMicrosoft([
    at('GET', '/me/messages', { value: [{ id: 'ORIG' }] }),
    at('POST', '/me/messages/ORIG/createReply', { id: 'DRAFT' }),
    at('PATCH', '/me/messages/DRAFT', { id: 'DRAFT', conversationId: 'conv1', internetMessageId: '<reply@outlook>' }),
    at('POST', '/me/messages/DRAFT/send', undefined, 202),
  ])
  const sent = await run(outlook, 'send_email', { to: ['maria@cloudnine.com'], cc: ['sam@cloudnine.com'], subject: 'Re: Proposal', body: 'Thursday at 10 works.', inReplyTo: '<orig@cloudnine.com>' })
  assert.deepEqual(sent, { id: '<reply@outlook>', messageId: '<reply@outlook>', threadId: 'conv1', labelIds: ['SENT'], threaded: true })
  assert.equal(calls[0].url.searchParams.get('$filter'), "internetMessageId eq '<orig@cloudnine.com>'")
  assert.deepEqual(calls[1].body, { comment: 'Thursday at 10 works.' })
  assert.deepEqual(calls[2].body, { subject: 'Re: Proposal', toRecipients: [{ emailAddress: { address: 'maria@cloudnine.com' } }], ccRecipients: [{ emailAddress: { address: 'sam@cloudnine.com' } }], bccRecipients: [] })
})

test('a new email is a draft that is then sent; a failed send removes the draft', async () => {
  const outlook = new OutlookAdapter(ENV)
  fakeMicrosoft([
    at('POST', '/me/messages', { id: 'D1', conversationId: 'c', internetMessageId: '<d1@outlook>' }),
    at('POST', '/me/messages/D1/send', { error: { code: 'ErrorQuotaExceeded', message: 'quota' } }, 403),
    at('DELETE', '/me/messages/D1', undefined, 204),
  ])
  await assert.rejects(run(outlook, 'send_email', { to: ['a@b.com'], subject: 'Hello', body: 'Hi' }), /refused access/)
  assert.deepEqual(calls[0].body, { subject: 'Hello', toRecipients: [{ emailAddress: { address: 'a@b.com' } }], ccRecipients: [], bccRecipients: [], body: { contentType: 'text', content: 'Hi' } })
  assert.equal(calls.at(-1)!.method, 'DELETE')
})

test('move_email files into the mailbox\'s own Archive, or a named folder', async () => {
  const outlook = new OutlookAdapter(ENV)
  fakeMicrosoft([
    at('GET', '/me/mailFolders/archive', { id: 'ARCH', displayName: 'Archive' }),
    at('GET', '/me/mailFolders', { value: [{ id: 'CLIENTS', displayName: 'Clients' }] }),
    at('GET', '/me/mailFolders/CLIENTS/childFolders', { value: [{ id: 'C9', displayName: 'CloudNine' }] }),
    (c) => (c.method === 'POST' && c.url.pathname.endsWith('/move') ? { json: { id: 'SAME-ID' } } : undefined),
  ])
  assert.deepEqual(await run(outlook, 'move_email', { id: 'M1', folder: 'archive' }), { id: 'SAME-ID', folder: 'Archive', previousId: 'M1' })
  assert.deepEqual(await run(outlook, 'move_email', { id: 'M2', folder: 'Clients/CloudNine' }), { id: 'SAME-ID', folder: 'Clients/CloudNine', previousId: 'M2' })
  assert.deepEqual(calls.filter((c) => c.method === 'POST').map((c) => c.body), [{ destinationId: 'ARCH' }, { destinationId: 'C9' }])
})

// ------------------------------------------------------------------------------ calendar

test('calendar events are created in UTC and returned in Google Calendar\'s shape; free time skips busy events', async () => {
  const cal = new OutlookCalendarAdapter(ENV)
  fakeMicrosoft([
    at('POST', '/me/events', { id: 'EV1', subject: 'Intro call', start: { dateTime: '2026-12-10T02:00:00.0000000', timeZone: 'UTC' }, end: { dateTime: '2026-12-10T02:30:00.0000000', timeZone: 'UTC' }, webLink: 'https://outlook.office.com/x', attendees: [{ emailAddress: { address: 'maria@cloudnine.com' }, status: { response: 'none' } }] }),
    at('GET', '/me/calendarView', {
      value: [
        { start: { dateTime: '2026-12-10T00:00:00.0000000' }, end: { dateTime: '2026-12-10T01:00:00.0000000' }, showAs: 'busy' },
        { start: { dateTime: '2026-12-10T01:00:00.0000000' }, end: { dateTime: '2026-12-10T02:00:00.0000000' }, showAs: 'free' },
      ],
    }),
  ])
  const created = await run(cal, 'create_event', { summary: 'Intro call', startTime: '2026-12-10T13:00:00+11:00', endTime: '2026-12-10T13:30:00+11:00', attendees: [{ email: 'maria@cloudnine.com' }] })
  assert.deepEqual(calls[0].body, { subject: 'Intro call', start: { dateTime: '2026-12-10T02:00:00.000', timeZone: 'UTC' }, end: { dateTime: '2026-12-10T02:30:00.000', timeZone: 'UTC' }, attendees: [{ emailAddress: { address: 'maria@cloudnine.com' }, type: 'required' }] })
  assert.equal(created.start.dateTime, '2026-12-10T02:00:00.000Z')
  assert.equal(created.htmlLink, 'https://outlook.office.com/x')
  assert.deepEqual(created.attendees, [{ email: 'maria@cloudnine.com', displayName: undefined, responseStatus: 'needsAction' }])

  const free = await run(cal, 'find_free_time', { timeMin: '2026-12-10T11:00:00+11:00', timeMax: '2026-12-10T13:00:00+11:00', durationMinutes: 30 })
  assert.deepEqual(free.freeSlots, [{ start: '2026-12-10T01:00:00.000Z', end: '2026-12-10T01:30:00.000Z' }])

  await assert.rejects(run(cal, 'create_event', { summary: 'x', startTime: '2026-12-10T13:00:00+11:00', endTime: '2026-12-10T13:30:00+11:00', recurrence: ['RRULE:FREQ=WEEKLY'] }), /Repeating events/)
})

test('deleting a meeting you organised sends attendees a cancellation, unless told not to', async () => {
  const cal = new OutlookCalendarAdapter(ENV)
  fakeMicrosoft([
    at('GET', '/me/events/EV1', { isOrganizer: true, attendees: [{ emailAddress: { address: 'a@b.com' } }] }),
    at('POST', '/me/events/EV1/cancel', undefined, 202),
    at('DELETE', '/me/events/EV1', undefined, 204),
  ])
  assert.deepEqual(await run(cal, 'delete_event', { eventId: 'EV1' }), { success: true, attendeesNotified: true })
  assert.deepEqual(await run(cal, 'delete_event', { eventId: 'EV1', sendUpdates: 'none' }), { success: true, attendeesNotified: false })
  assert.deepEqual(calls.filter((c) => c.method !== 'GET').map((c) => c.method), ['POST', 'DELETE'])
})
