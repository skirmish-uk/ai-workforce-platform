/**
 * The guided tour (TourPlayer.tsx): Ava walks a visitor through the demo clinic's real pages, in
 * her own voice, and acts out the parts that aren't connected yet (a call to the clinic's phone
 * number, an email arriving, paying by card), each marked "Simulated" on screen. Shared by the
 * page and the speech route, which only ever voices these lines (never text from the browser).
 */
export type TourVoice = 'ava' | 'caller'
export type TourSim = 'intro' | 'phone' | 'inbox' | 'checkout' | 'outro'

export interface TourLine {
  voice: TourVoice
  text: string
}

export interface TourStep {
  href: string
  title: string
  /** Text on the page to point at (a heading or label), if it is there. */
  spot?: string
  /** An acted-out scene shown over the page, for something not connected yet. */
  sim?: TourSim
  lines: TourLine[]
}

/** Cartesia stock voices (packages/executor STOCK_VOICES): Ava's own, and a caller for the acted-out call. */
export const TOUR_VOICES: Record<TourVoice, { voiceId: string; provider: 'cartesia'; name: string }> = {
  ava: { voiceId: '391f4c0a-f1a8-4c21-9aa2-7a07f0a4b0dc', provider: 'cartesia', name: 'Ava' },
  caller: { voiceId: '12e85709-099c-480a-ba3e-875c41a9611a', provider: 'cartesia', name: 'Caller' },
}

const ava = (text: string): TourLine => ({ voice: 'ava', text })
const caller = (text: string): TourLine => ({ voice: 'caller', text })

export const TOUR: TourStep[] = [
  {
    href: '/dashboard',
    title: 'Meet the team',
    sim: 'intro',
    lines: [
      ava("Hi, I'm Ava, one of the AI staff at Demo Family Dental. It's a made-up clinic we use to show how this works."),
      ava("In the next few minutes I'll show you what an AI team does for a small business, and why owners love it. Anything that isn't connected yet, I'll act out for you, and you'll see it marked as simulated."),
    ],
  },
  {
    href: '/dashboard',
    title: 'A call to the clinic',
    sim: 'phone',
    lines: [
      ava("Let's start with the phone, because a missed call is often a patient who books somewhere else. Here's someone calling after hours."),
      caller("Hi, I've cracked a tooth. It's not too painful, but I'd like someone to have a look at it."),
      ava("Oh, I'm sorry to hear that. I'm Ava, the clinic's AI receptionist. Can I get your name?"),
      caller("Yeah, it's Tom."),
      ava("Thanks, Tom. We keep emergency times free every day. I've got today at two, or tomorrow at nine thirty. Which suits you?"),
      caller('Today at two would be great.'),
      ava("Lovely, Tom. I've passed that on, and the team will call you to confirm today at two. Bye for now!"),
      ava("No hold music, no voicemail, and the team starts the day with the booking already written up. I'll answer the clinic's own number, day and night. Today I take calls in the browser, and the phone line is coming next."),
    ],
  },
  {
    href: '/dashboard',
    title: 'The owner\u2019s home page',
    lines: [
      ava("This is the owner's home page. Every number here comes from real work, not a mock-up: jobs finished, hours saved, what each job cost, usually a few cents, and anything that needs a person."),
    ],
  },
  {
    href: '/dashboard/agents',
    title: 'The team',
    lines: [
      ava('Here\u2019s the team. Each of us has one job, like real staff, so each of us is easy to check and easy to trust.'),
      ava('I answer questions and calls, Riley handles appointments, Sarah looks after new patients, and Iris sorts the inbox. Casey keeps contact details tidy, Penny chases unpaid accounts, Jordan answers website enquiries, and Morgan, the practice manager, keeps an eye on all of us.'),
    ],
  },
  {
    href: '/dashboard/agents/demo-assistant-1',
    title: 'Talk to any of us',
    spot: 'Start call',
    lines: [
      ava("You can talk to any of us, by voice or by typing, just like a colleague. This is my page. Press start call and I'll answer, right here."),
      ava("Every conversation is kept, and you can open any answer to see exactly how I got there, step by step. Nothing is a black box."),
    ],
  },
  {
    href: '/dashboard/cases',
    title: 'An email arrives',
    sim: 'inbox',
    lines: [
      ava("Now an email arrives in the clinic's inbox. A family of four wants check-ups before school goes back."),
      ava('Iris reads it and works out what it needs. She hands it to Sarah, who writes back and adds the family to the records, and Riley, who finds four appointments together.'),
      ava('Nobody has to sort the inbox first thing in the morning. Connecting the clinic\u2019s real inbox is the one part acted out here. The team passing work along is real.'),
    ],
  },
  {
    href: '/dashboard/cases',
    title: 'Work moving through the team',
    lines: [
      ava("Team cases show that work moving through the team. This morning Iris sorted the inbox, put a patient in pain first, and passed the rest to Sarah and Riley. You can see who did what, and nothing falls through the cracks."),
    ],
  },
  {
    href: '/dashboard/approvals',
    title: 'Nothing goes out without a yes',
    lines: [
      ava("Nothing leaves the clinic without a yes. Every email, booking and reminder waits here, written out in full. Staff approve it in one click, or say no and why, and we remember the reason next time."),
      ava("So you get the time back without giving up control. As we prove ourselves, you can choose to let simple jobs go out on their own."),
    ],
  },
  {
    href: '/dashboard/clients',
    title: 'The clinic\u2019s own records',
    lines: [
      ava("These are the clinic's own records: patients, appointments, accounts and notes, kept in one place. We look things up here, and add new patients with a person's okay."),
    ],
  },
  {
    href: '/dashboard/accounts',
    title: 'Unpaid accounts',
    lines: [
      ava("Chasing money is the job everyone puts off. Penny doesn't. She finds overdue invoices, writes each person a kind reminder, and tells staff who should get a phone call instead."),
    ],
  },
  {
    href: '/dashboard/reports',
    title: 'The month in plain numbers',
    lines: [
      ava('Reports show the month in plain numbers: money in, money owed, appointments, new patients, and how much the AI team did.'),
    ],
  },
  {
    href: '/dashboard/memory',
    title: 'Tell us once',
    lines: [
      ava("Tell one of us something once, like new Friday hours, and the whole team knows it. No retraining, no updating eight systems. And anything a caller says waits for staff to confirm, so nobody can change the rules over the phone."),
    ],
  },
  {
    href: '/dashboard/improvements',
    title: 'Getting better by ourselves',
    lines: [
      ava("Most software stays as good as the day you bought it. We get better. When staff kept turning down Jordan's replies for the same reason, Morgan worked out why and wrote a fix."),
      ava("It was tested before it was used, and if it hadn't done at least as well, it wouldn't have gone in. It's watched for three days, and undoing it is one click."),
    ],
  },
  {
    href: '/dashboard/onboarding',
    title: 'Set up in an afternoon',
    lines: [
      ava("Setting up takes an afternoon, not months. Give us the clinic's website, and in about a minute we know the treatments, prices, hours and common questions, and we list what's missing for you to fill in."),
    ],
  },
  {
    href: '/dashboard/team',
    title: 'You stay in charge',
    spot: 'Stop all',
    lines: [
      ava("And you're always in charge: a spending limit, a record of every action, and one button that stops all of us at once."),
    ],
  },
  {
    href: '/dashboard/billing',
    title: 'Plans',
    sim: 'checkout',
    lines: [
      ava('Plans start at two hundred and ninety-nine dollars a month for up to five AI staff, and seven hundred and ninety-nine for up to twenty. That\u2019s about what a part-time receptionist earns in a week, for a team that never takes a day off.'),
      ava("Here's a clinic moving up to the bigger plan. Paying by card is acted out, because it's being connected next. No card is charged."),
    ],
  },
  {
    href: '/dashboard',
    title: 'Thanks for watching',
    sim: 'outro',
    lines: [
      ava("That's a day with our team: every call answered, the inbox sorted, the money chased, and you in charge of all of it."),
      ava("You can start a free fourteen-day trial with no card needed, or ask whoever showed you this to set one up with your own business. Thanks for watching!"),
    ],
  },
]

export function tourLine(step: number, line: number): TourLine | null {
  return TOUR[step]?.lines[line] ?? null
}
