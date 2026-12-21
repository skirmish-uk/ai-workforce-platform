import type { PrismaClient } from '@prisma/client'

/**
 * Demo Family Dental's own records (docs/PRACTICE_RECORDS.md): a dozen fictional patients with six
 * months of appointments, invoices and payments, so Patients, Accounts and Reports have something
 * real to show and the agents something to work with. Dates are relative to the day the seed
 * runs, so "overdue" and "next week" stay true. Created only when the business has no records
 * yet: reseeding never duplicates them or undoes changes made in the demo (a full reset starts
 * them again). Phone numbers are from the ranges set aside for fiction.
 */
const DAY = 86_400_000

type Patient = {
  key: string
  firstName: string
  lastName: string
  email?: string
  phone?: string
  status?: 'lead' | 'active' | 'inactive'
  fund?: string
  summary?: string
  /** Days ago of the last visit (none = never seen). */
  lastVisit?: number
  /** Days from now that the next check-up is due (negative = overdue). */
  nextDue?: number
}

const PATIENTS: Patient[] = [
  { key: 'margaret', firstName: 'Margaret', lastName: 'Wilson', email: 'margaret.wilson@example.com', phone: '02 5550 0101', fund: 'Bupa', summary: 'Prefers morning appointments and a phone call rather than email.', lastVisit: 170, nextDue: 12 },
  // Entered twice by mistake (same email): something for Casey to find.
  { key: 'maggie', firstName: 'Maggie', lastName: 'Wilson', email: 'margaret.wilson@example.com', status: 'active' },
  { key: 'tom', firstName: 'Tom', lastName: 'Nguyen', email: 'tom.nguyen@example.net', phone: '0491 570 156', fund: 'Medibank', summary: 'Brings his two children (7 and 10) for their check-ups together.', lastVisit: 60, nextDue: 120 },
  { key: 'linda', firstName: 'Linda', lastName: 'Harris', email: 'linda.harris@example.org', phone: '0491 570 110', status: 'lead', summary: 'Nervous about dentists: offer Dr Nguyen and extra time.' },
  { key: 'george', firstName: 'George', lastName: 'Papadopoulos', email: 'george.p@example.com', phone: '02 5550 0144', fund: 'HCF', summary: 'Has a partial denture.', lastVisit: 25, nextDue: 155 },
  { key: 'robert', firstName: 'Robert', lastName: 'King', email: 'robert.king@example.net', lastVisit: 48, nextDue: 132 },
  { key: 'helen', firstName: 'Helen', lastName: 'Clarke', email: 'helen.clarke@example.com', phone: '0491 570 157', fund: 'nib', summary: 'Pensioner: 10% off check-ups and cleans.', lastVisit: 200, nextDue: -20 },
  { key: 'david', firstName: 'David', lastName: 'Chen', email: 'david.chen@example.org', phone: '0491 570 158', fund: 'Bupa', lastVisit: 14, nextDue: 166 },
  { key: 'aisha', firstName: 'Aisha', lastName: 'Rahman', email: 'aisha.rahman@example.com', phone: '0491 570 159', lastVisit: 95, nextDue: 85 },
  { key: 'peter', firstName: 'Peter', lastName: "O'Brien", email: 'peter.obrien@example.net', phone: '02 5550 0177', fund: 'Medibank', summary: 'New full dentures fitted last month: free adjustments until the end of this month.', lastVisit: 30, nextDue: 150 },
  { key: 'sophie', firstName: 'Sophie', lastName: 'Tran', email: 'sophie.tran@example.com', phone: '0491 570 313', lastVisit: 7, nextDue: 173 },
  { key: 'ken', firstName: 'Ken', lastName: 'Murray', email: 'ken.murray@example.org', phone: '02 5550 0188', fund: 'HCF', lastVisit: 40, nextDue: 140 },
  { key: 'joan', firstName: 'Joan', lastName: 'Fitzgerald', email: 'joan.fitz@example.com', phone: '02 5550 0199', status: 'inactive', summary: 'Moved to Queensland in 2025.', lastVisit: 400 },
]

/** [patient, days from now (negative = past), hour, kind, with, minutes, status] */
const APPOINTMENTS: Array<[string, number, number, string, string, number, 'booked' | 'completed' | 'cancelled' | 'no_show']> = [
  ['margaret', -170, 9, 'Check-up and clean', 'Sophie Martin', 45, 'completed'],
  ['margaret', 12, 9, 'Check-up and clean', 'Sophie Martin', 45, 'booked'],
  // Today (or the next weekday): Home's "Coming up" always has something to show.
  ['helen', 0, 10, 'Check-up and clean', 'Sophie Martin', 45, 'booked'],
  ['robert', 0, 14, 'Filling', 'Dr Daniel Ross', 30, 'booked'],
  ['tom', 1, 15, "Children's check-ups (2)", 'Grace Lee', 60, 'booked'],
  ['tom', -60, 15, "Children's check-ups (2)", 'Grace Lee', 60, 'completed'],
  ['george', -25, 8, 'Emergency: broken tooth', 'Dr Daniel Ross', 30, 'completed'],
  ['george', -18, 10, 'Filling', 'Dr Daniel Ross', 30, 'completed'],
  ['george', 9, 11, 'Denture adjustment', 'Dr Emily Nguyen', 30, 'booked'],
  ['robert', -48, 14, 'Check-up and clean', 'Sophie Martin', 45, 'completed'],
  ['robert', -20, 14, 'Filling', 'Dr Daniel Ross', 30, 'no_show'],
  ['helen', -200, 10, 'Check-up and clean', 'Sophie Martin', 45, 'completed'],
  ['david', -14, 16, 'Check-up and clean', 'Sophie Martin', 45, 'completed'],
  ['david', 3, 16, 'Teeth whitening (in the chair)', 'Dr Emily Nguyen', 60, 'booked'],
  ['aisha', -95, 11, 'Check-up and clean', 'Sophie Martin', 45, 'completed'],
  ['aisha', -6, 11, 'Root canal (first visit)', 'Dr Emily Nguyen', 60, 'cancelled'],
  ['aisha', 5, 11, 'Root canal (first visit)', 'Dr Emily Nguyen', 60, 'booked'],
  ['peter', -58, 9, 'Denture impressions', 'Dr Emily Nguyen', 45, 'completed'],
  ['peter', -30, 9, 'Denture fitting', 'Dr Emily Nguyen', 45, 'completed'],
  ['sophie', -7, 13, 'Check-up and clean', 'Sophie Martin', 45, 'completed'],
  ['ken', -40, 15, 'Denture reline', 'Dr Daniel Ross', 30, 'completed'],
  ['ken', 2, 8, 'Check-up and clean', 'Sophie Martin', 45, 'booked'],
  ['joan', -400, 10, 'Check-up and clean', 'Sophie Martin', 45, 'completed'],
]

/** [patient, days ago issued, days to pay, description, amount $, health fund paid $, paid by patient $ (and how)] */
const INVOICES: Array<[string, number, number, string, number, number, number, string?]> = [
  ['margaret', 170, 14, 'Check-up and clean', 220, 160, 60, 'card'],
  ['tom', 60, 14, "Children's check-ups (2)", 240, 240, 0],
  ['george', 25, 14, 'Emergency appointment', 95, 0, 0],
  ['george', 18, 14, 'Filling (white)', 180, 90, 0],
  ['robert', 48, 14, 'Check-up and clean', 220, 0, 0],
  ['helen', 200, 14, 'Check-up and clean (pensioner 10% off)', 198, 140, 58, 'cash'],
  ['david', 14, 14, 'Check-up and clean', 220, 160, 60, 'card'],
  ['aisha', 95, 14, 'Check-up and clean', 220, 0, 220, 'bank_transfer'],
  ['peter', 58, 30, 'Full dentures (upper and lower)', 2800, 1200, 800, 'card'],
  ['sophie', 7, 14, 'Check-up and clean', 220, 0, 0],
  ['ken', 40, 14, 'Denture reline', 180, 60, 0],
  ['joan', 400, 14, 'Check-up and clean', 220, 150, 70, 'cash'],
]

/** [patient, days ago, note] — written by staff. */
const NOTES: Array<[string, number, string]> = [
  ['margaret', 170, 'Asked to be reminded by phone, not email.'],
  ['george', 25, 'Came in same day with a broken back tooth. Booked the filling for next week.'],
  ['robert', 20, 'Missed his filling appointment. Left a voicemail.'],
  ['peter', 30, 'Dentures fitted. Told him adjustments are free for the first month.'],
  ['linda', 1, 'Rang to ask about a first visit; very nervous. Said we would email some times.'],
]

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

export async function seedPracticeRecords(prisma: PrismaClient, tenantId: string): Promise<void> {
  if (await prisma.client.count({ where: { tenantId } })) return
  const now = Date.now()
  // That day at `hour` o'clock Sydney time (daylight saving included).
  // The Sydney calendar day `days` from now (not the UTC one: from 1 pm to midnight UTC they
  // differ, which put "weekday" appointments on Sundays, 21 Dec).
  const at = (days: number, hour = 9) => {
    const [y, mo, da] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now + days * DAY)).split('-').map(Number)
    const d = new Date(Date.UTC(y, mo - 1, da, 12))
    const offset = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', timeZoneName: 'longOffset' }).formatToParts(d).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT+10:00'
    const hours = Number(/GMT([+-]\d{1,2})/.exec(offset)?.[1] ?? 10)
    d.setUTCHours(hour - hours, 0, 0, 0)
    return d
  }
  const ids = new Map<string, string>()
  for (const p of PATIENTS) {
    const created = await prisma.client.create({
      data: {
        tenantId,
        firstName: p.firstName,
        lastName: p.lastName,
        email: p.email ?? null,
        phone: p.phone ?? null,
        status: p.status ?? 'active',
        fund: p.fund ?? null,
        summary: p.summary ?? null,
        lastVisitAt: p.lastVisit !== undefined ? at(-p.lastVisit) : null,
        nextDueAt: p.nextDue !== undefined ? at(p.nextDue, 0) : null,
        createdAt: p.lastVisit !== undefined ? at(-p.lastVisit - 30) : at(-1),
      },
    })
    ids.set(p.key, created.id)
  }
  // Appointments fall on weekdays: one that lands on a weekend moves to the Monday.
  // ...and never on a public holiday: the next open day instead.
  const weekday = (days: number) => {
    for (let n = days; n < days + 10; n++) {
      const [y, mo, da] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now + n * DAY)).split('-').map(Number)
      const dow = new Date(Date.UTC(y, mo - 1, da)).getUTCDay()
      if (dow !== 0 && dow !== 6 && !closedForHoliday(y, mo, da)) return n
    }
    return days
  }
  await prisma.clientAppointment.createMany({
    data: APPOINTMENTS.map(([key, days, hour, kind, staffName, durationMinutes, status]) => ({ tenantId, clientId: ids.get(key)!, startsAt: at(weekday(days), hour), kind, staffName, durationMinutes, status })),
  })
  let number = 1001
  for (const [key, ago, terms, description, amount, fund, paidByPatient, method] of INVOICES) {
    const amountCents = Math.round(amount * 100)
    const fundCents = Math.round(fund * 100)
    const paidCents = fundCents + Math.round(paidByPatient * 100)
    const invoice = await prisma.clientInvoice.create({
      data: {
        tenantId,
        clientId: ids.get(key)!,
        number: `INV-${number++}`,
        description,
        issuedAt: at(-ago, 12),
        dueAt: at(-ago + terms, 17),
        amountCents,
        fundCents,
        paidCents,
        status: paidCents >= amountCents ? 'paid' : 'open',
      },
    })
    if (fundCents) await prisma.clientPayment.create({ data: { tenantId, invoiceId: invoice.id, amountCents: fundCents, method: 'health_fund', paidAt: at(-ago, 12) } })
    if (paidByPatient) await prisma.clientPayment.create({ data: { tenantId, invoiceId: invoice.id, amountCents: Math.round(paidByPatient * 100), method: method ?? 'card', paidAt: at(-ago + Math.min(terms, 5), 13) } })
  }
  await prisma.clientNote.createMany({
    data: NOTES.map(([key, ago, body]) => ({ tenantId, clientId: ids.get(key)!, body, createdAt: at(-ago, 14) })),
  })
}
