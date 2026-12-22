import { createHash } from 'node:crypto'
import { getToolRiskProfile } from './risk'

/**
 * Sandbox connections (Integration.config.sandbox = true): tools run against a small
 * fictional dataset instead of the real service. Look-ups return realistic data; actions
 * report what *would* have happened and change nothing. Used for demos and for trying
 * agents before a customer connects real accounts. Every result says it came from the
 * sandbox, and the run records it as "simulated", never as done.
 *
 * All people, companies and messages below are fictional.
 */

const CONTACTS = [
  // The clinic's patient contact list (contact details only: no health information is kept here).
  { id: '901', properties: { firstname: 'Margaret', lastname: 'Wilson', email: 'margaret.wilson@example.com', phone: '02 5550 0101', lifecyclestage: 'customer', hs_lead_status: 'CONNECTED', notes: 'Patient since 2019. Prefers morning appointments and a phone call over email.', notes_last_contacted: daysAgo(40) } },
  { id: '902', properties: { firstname: 'Tom', lastname: 'Nguyen', email: 'tom.nguyen@example.net', phone: '0491 570 156', lifecyclestage: 'customer', hs_lead_status: 'IN_PROGRESS', notes: 'Two children, aged 7 and 10.', notes_last_contacted: daysAgo(2) } },
  { id: '903', properties: { firstname: 'Linda', lastname: 'Harris', email: 'linda.harris@example.org', phone: '0491 570 110', lifecyclestage: 'lead', hs_lead_status: 'NEW', notes: 'New patient enquiry. Nervous about dentists.', notes_last_contacted: '' } },
  { id: '904', properties: { firstname: 'George', lastname: 'Papadopoulos', email: 'george.p@example.com', phone: '02 5550 0144', lifecyclestage: 'customer', hs_lead_status: 'CONNECTED', notes: 'Has a partial denture.', notes_last_contacted: daysAgo(12) } },
  // Deliberately messy, so Casey has something real to find: Margaret Wilson entered twice under a
  // different first name, and a new patient with no phone number or status.
  { id: '905', properties: { firstname: 'Maggie', lastname: 'Wilson', email: 'margaret.wilson@example.com', phone: '', lifecyclestage: 'customer', hs_lead_status: 'NEW', notes: '', notes_last_contacted: '' } },
  { id: '906', properties: { firstname: 'Robert', lastname: 'King', email: 'robert.king@example.net', phone: '', lifecyclestage: '', hs_lead_status: 'NEW', notes: '', notes_last_contacted: '' } },
]

const EMAILS = [
  { id: 'm-101', threadId: 't-101', labelIds: ['INBOX', 'UNREAD'], from: 'Linda Harris <linda.harris@example.org>', subject: 'First visit - a bit nervous', snippet: "Hi, I haven't been to a dentist in years and I'm quite nervous. Could I book a check-up? Mornings suit me best.", receivedAt: daysAgo(0) },
  { id: 'm-102', threadId: 't-102', labelIds: ['INBOX', 'UNREAD'], from: 'Dental Supplies Co <news@dentalsupplies.example>', subject: 'December specials on gloves and masks', snippet: 'Stock up before the holidays: 15% off gloves, masks and bibs this month…', receivedAt: daysAgo(1) },
  { id: 'm-103', threadId: 't-103', labelIds: ['INBOX', 'UNREAD', 'IMPORTANT'], from: 'George Papadopoulos <george.p@example.com>', subject: 'URGENT: broken tooth, a lot of pain', snippet: "I broke a back tooth on a nut last night and it's really painful. Can someone see me today?", receivedAt: daysAgo(0) },
  { id: 'm-104', threadId: 't-104', labelIds: ['INBOX'], from: 'Tom Nguyen <tom.nguyen@example.net>', subject: "Re: The kids' check-ups", snippet: "Thanks for the reminder. Could we move the kids' check-ups to after school on Thursday?", receivedAt: daysAgo(2) },
]

const FILES = [
  { id: 'f-201', name: 'New patient form.pdf', mimeType: 'application/pdf', modifiedTime: daysAgo(30) },
  { id: 'f-202', name: 'Fee schedule 2027.pdf', mimeType: 'application/pdf', modifiedTime: daysAgo(60) },
]

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString()
}

/** The demo tenant's time zone: sandbox calendar times are given in it unless the request names an offset. */
const SANDBOX_TIME_ZONE = 'Australia/Sydney'

/** "+11:00" for an ISO time with an offset ("Z" -> "+00:00"); null when it has none. */
function offsetOf(iso: string): string | null {
  const m = /([+-]\d{2}:\d{2}|Z)$/.exec(iso.trim())
  return m ? (m[1] === 'Z' ? '+00:00' : m[1]) : null
}

function zoneOffset(timeZone: string, at: Date): string {
  const name = new Intl.DateTimeFormat('en-AU', { timeZone, timeZoneName: 'longOffset' }).formatToParts(at).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT'
  const m = /GMT([+-]\d{1,2})(?::(\d{2}))?/.exec(name)
  if (!m) return '+00:00'
  const sign = m[1].startsWith('-') ? '-' : '+'
  return `${sign}${String(Math.abs(Number(m[1]))).padStart(2, '0')}:${m[2] ?? '00'}`
}

function offsetMinutes(offset: string): number {
  const sign = offset.startsWith('-') ? -1 : 1
  const [h, m] = offset.slice(1).split(':').map(Number)
  return sign * (h * 60 + m)
}

/**
 * Days the demo clinic is shut: its Christmas break (24 Dec to 1 Jan, as its hours say) and the
 * national public holidays with their Monday substitutes, so it is never booked on Christmas Day
 * (21 Dec: the demo ran in Christmas week). Easter and state holidays are left out.
 */
function closedForHoliday(y: number, m: number, d: number): boolean {
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  // The demo clinic's own break (its hours: "closed from Christmas Eve until 2 January").
  if ((m === 12 && d >= 24) || (m === 1 && d === 1)) return true
  if ((m === 1 && d === 26) || (m === 4 && d === 25)) return true
  const christmas = new Date(Date.UTC(y, 11, 25)).getUTCDay()
  if (m === 12 && (d === 27 || d === 28) && (dow === 1 || dow === 2) && [5, 6, 0].includes(christmas)) return true
  return m === 1 && (d === 2 || d === 3 || d === 27 || d === 28) && dow === 1
}

/**
 * The calendar as a business sees it: wall-clock days and times in the business's own time zone
 * (Sydney), so "10am" means 10am where the business is, whatever offset the request or the server
 * uses. A request with no offset is read as Sydney time. Starts from the request's timeMin when
 * given (that day too, if it starts before 9am), otherwise from tomorrow.
 */
class SandboxCalendar {
  readonly offset: string
  private readonly start: Date
  private readonly includeStartDay: boolean
  constructor(timeMin?: string) {
    const local = timeMin && !offsetOf(timeMin) ? `${timeMin}${zoneOffset(SANDBOX_TIME_ZONE, new Date(`${timeMin}Z`))}` : timeMin
    const parsed = local ? new Date(local) : null
    const valid = parsed !== null && !Number.isNaN(parsed.getTime())
    this.start = valid ? parsed : new Date()
    this.offset = zoneOffset(SANDBOX_TIME_ZONE, this.start)
    // The start day itself only when the request starts before the working day does.
    this.includeStartDay = valid && new Date(this.start.getTime() + offsetMinutes(this.offset) * 60_000).getUTCHours() < 9
  }
  /** Business days (Mon–Fri) from the start date, as local calendar dates. */
  businessDays(count: number, includeStartDay = this.includeStartDay): Array<{ y: number; m: number; d: number }> {
    const local = new Date(this.start.getTime() + offsetMinutes(this.offset) * 60_000)
    const days: Array<{ y: number; m: number; d: number }> = []
    const cursor = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()))
    if (includeStartDay) cursor.setUTCDate(cursor.getUTCDate() - 1)
    while (days.length < count) {
      cursor.setUTCDate(cursor.getUTCDate() + 1)
      const dow = cursor.getUTCDay()
      if (dow !== 0 && dow !== 6 && !closedForHoliday(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, cursor.getUTCDate())) days.push({ y: cursor.getUTCFullYear(), m: cursor.getUTCMonth() + 1, d: cursor.getUTCDate() })
    }
    return days
  }
  /** A time given like timeMin (no offset = Sydney time), as epoch ms; null if missing or invalid. */
  static parse(iso: string): number | null {
    if (!iso) return null
    const t = new Date(offsetOf(iso) ? iso : `${iso}${zoneOffset(SANDBOX_TIME_ZONE, new Date(`${iso}Z`))}`).getTime()
    return Number.isNaN(t) ? null : t
  }
  get startMs(): number {
    return this.start.getTime()
  }
  at(day: { y: number; m: number; d: number }, hour: number, minute = 0): string {
    const p = (n: number) => String(n).padStart(2, '0')
    return `${day.y}-${p(day.m)}-${p(day.d)}T${p(hour)}:${p(minute)}:00${this.offset}`
  }
}

function matches(haystack: Record<string, unknown>, query: string): boolean {
  const q = query.toLowerCase().trim()
  if (!q) return true
  const text = JSON.stringify(haystack).toLowerCase()
  return q.split(/\s+/).every((word) => text.includes(word.replace(/^(from|subject|is):/, '')))
}

const SANDBOX_NOTE = 'Sandbox connection: fictional demo data. Nothing real was read, sent or changed.'

function simulatedWrite(toolName: string, input: Record<string, unknown>): Record<string, unknown> {
  const id = `sbx_${createHash('sha256').update(toolName + JSON.stringify(input)).digest('hex').slice(0, 10)}`
  const what: Record<string, string> = {
    email__send_email: 'The email would have been sent.',
    email__create_draft: 'A draft would have been created.',
    email__modify_labels: 'The labels would have been changed.',
    gmail__send_email: 'The email would have been sent.',
    gmail__create_draft: 'A draft would have been created.',
    gmail__modify_labels: 'The labels would have been changed.',
    email__move_email: 'The email would have been moved.',
    'google-calendar__create_event': 'The event would have been created and invitations sent.',
    'google-calendar__update_event': 'The event would have been updated and attendees notified.',
    'google-calendar__delete_event': 'The event would have been deleted.',
    'hubspot-crm__create_contact': 'The contact would have been created.',
    'hubspot-crm__update_contact': 'The contact would have been updated.',
    'hubspot-crm__create_deal': 'The deal would have been created.',
    'hubspot-crm__create_company': 'The company would have been created.',
  }
  return { sandbox: true, id, ...(toolName === 'gmail__send_email' || toolName === 'email__send_email' ? { threadId: `t-${id}` } : {}), result: what[toolName] ?? 'The action would have run.', note: SANDBOX_NOTE }
}

/** Executes a tool against the sandbox dataset. `input` has already been validated. */
export function sandboxExecute(outsideName: string, input: unknown): Record<string, unknown> {
  // Outlook shows the same sample inbox as the IMAP mailbox, and Outlook calendar the same sample calendar.
  const toolName = outsideName.replace(/^outlook__/, 'email__').replace(/^outlook-calendar__/, 'google-calendar__')
  const args = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const str = (v: unknown) => (typeof v === 'string' ? v : '')

  if (getToolRiskProfile(toolName).risk !== 'read') return simulatedWrite(toolName, args)

  // A sandbox mailbox over IMAP shows the same sample inbox as sandbox Gmail.
  switch (toolName === 'email__list_folders' ? toolName : toolName.replace(/^email__/, 'gmail__')) {
    case 'email__list_folders':
      return { sandbox: true, folders: ['INBOX', 'Sent', 'Drafts', 'Archive', 'Junk', 'Trash'].map((path) => ({ path, name: path, specialUse: path === 'INBOX' ? null : path })), note: SANDBOX_NOTE }
    case 'hubspot-crm__search_contacts': {
      const filters = Array.isArray(args.filters) ? (args.filters as Array<{ propertyName: string; value: string }>) : []
      const results = CONTACTS.filter((c) =>
        filters.length
          ? filters.every((f) => String((c.properties as Record<string, string>)[f.propertyName] ?? '').toLowerCase() === String(f.value).toLowerCase())
          : matches(c.properties, str(args.query))
      )
      return { sandbox: true, results, total: results.length, note: SANDBOX_NOTE }
    }
    case 'hubspot-crm__get_contact': {
      const contact = CONTACTS.find((c) => c.id === str(args.id) || c.id === str(args.contactId))
      return contact ? { sandbox: true, ...contact, note: SANDBOX_NOTE } : { sandbox: true, error: 'Contact not found', note: SANDBOX_NOTE }
    }
    case 'hubspot-crm__get_deal':
      return { sandbox: true, id: str(args.id) || '701', properties: { dealname: 'Margaret Wilson - new dentures', amount: '2800', dealstage: 'presentationscheduled' }, note: SANDBOX_NOTE }
    case 'gmail__list_emails':
    case 'gmail__search_emails': {
      const query = str(args.query)
      const unreadOnly = /is:unread/.test(query)
      const messages = EMAILS.filter((m) => (!unreadOnly || m.labelIds.includes('UNREAD')) && matches(m, query.replace(/is:unread/g, '')))
      return { sandbox: true, messages, resultSizeEstimate: messages.length, note: SANDBOX_NOTE }
    }
    case 'gmail__get_email': {
      const message = EMAILS.find((m) => m.id === str(args.id) || m.id === str(args.messageId))
      return message ? { sandbox: true, ...message, body: message.snippet, note: SANDBOX_NOTE } : { sandbox: true, error: 'Message not found', note: SANDBOX_NOTE }
    }
    case 'google-calendar__find_free_time': {
      // The same sample diary every week (10:00 and 14:00 free on the first day with room, then
      // 9:30 and 14:00), from the requested day on and only inside the requested window, so
      // "Tuesday at 10am" finds Tuesday's slots rather than the days after it.
      const cal = new SandboxCalendar(str(args.timeMin))
      const minutes = typeof args.durationMinutes === 'number' && args.durationMinutes > 0 ? args.durationMinutes : 60
      const max = SandboxCalendar.parse(str(args.timeMax)) ?? cal.startMs + 14 * 86_400_000
      const slots: Array<{ start: string; end: string }> = []
      for (const day of cal.businessDays(15, true)) {
        const times = slots.length ? [[9, 30], [14, 0]] : [[10, 0], [14, 0]]
        for (const [h, m] of times) {
          const start = cal.at(day, h, m)
          const t = new Date(start).getTime()
          if (t < cal.startMs || t + minutes * 60_000 > max) continue
          const endMinute = h * 60 + m + minutes
          slots.push({ start, end: cal.at(day, Math.floor(endMinute / 60), endMinute % 60) })
        }
        if (slots.length >= 3) break
      }
      return { sandbox: true, slots: slots.slice(0, 3), note: SANDBOX_NOTE }
    }
    case 'google-calendar__list_events': {
      const cal = new SandboxCalendar(str(args.timeMin))
      const [first] = cal.businessDays(1)
      return { sandbox: true, events: [{ id: 'e-301', summary: 'Check-up and clean: Margaret Wilson', start: cal.at(first, 9), end: cal.at(first, 9, 45) }, { id: 'e-302', summary: 'Denture adjustment: George Papadopoulos', start: cal.at(first, 11, 30), end: cal.at(first, 12) }], note: SANDBOX_NOTE }
    }
    case 'google-calendar__get_event':
      return { sandbox: true, id: str(args.eventId) || 'e-302', summary: 'Denture adjustment: George Papadopoulos', note: SANDBOX_NOTE }
    case 'google-drive__list_files':
    case 'google-drive__search_files':
      return { sandbox: true, files: FILES.filter((f) => matches(f, str(args.query))), note: SANDBOX_NOTE }
    case 'google-drive__get_file':
    case 'google-drive__download_file':
      return { sandbox: true, ...(FILES.find((f) => f.id === str(args.fileId)) ?? FILES[0]), content: '(sandbox file contents)', note: SANDBOX_NOTE }
    default:
      return { sandbox: true, note: `${SANDBOX_NOTE} No sample data for ${toolName}.` }
  }
}
