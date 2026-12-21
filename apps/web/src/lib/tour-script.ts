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
      ava("In the next few minutes I'll show you what our team does in a day. Anything that isn't connected yet, I'll act out for you, and you'll see it marked as simulated."),
    ],
  },
  {
    href: '/dashboard',
    title: 'A call to the clinic',
    sim: 'phone',
    lines: [
      ava("Let's start with the phone. Here's a patient calling the clinic after hours."),
      caller("Hi, I've cracked a tooth. It's not too painful, but I'd like someone to have a look at it."),
      ava("Oh, I'm sorry to hear that. I'm Ava, the clinic's AI receptionist. Can I get your name?"),
      caller("Yeah, it's Tom."),
      ava("Thanks, Tom. We keep emergency times free every day. I've got today at two, or tomorrow at nine thirty. Which suits you?"),
      caller('Today at two would be great.'),
      ava("Lovely, Tom. I've passed that on, and the team will call you to confirm today at two. Bye for now!"),
      ava("That's how I'll answer the clinic's own phone number, day and night. Today I answer calls in the browser, and the phone line is coming next."),
    ],
  },
  {
    href: '/dashboard',
    title: 'The owner’s home page',
    lines: [
      ava("This is the owner's home page. Every number here comes from real work: jobs finished, time saved, what each job cost, and what's waiting for a person."),
    ],
  },
  {
    href: '/dashboard/agents',
    title: 'The team',
    lines: [
      ava('Here’s the team. Each of us has one job. I answer questions and calls, Riley handles appointments, Sarah looks after new patients, and Iris sorts the inbox.'),
      ava('Casey keeps contact details tidy, Penny chases unpaid accounts, Jordan answers website enquiries, and Morgan, the practice manager, keeps an eye on all of us.'),
    ],
  },
  {
    href: '/dashboard/cases',
    title: 'An email arrives',
    sim: 'inbox',
    lines: [
      ava("Now an email arrives in the clinic's inbox. A family of four wants check-ups before school goes back."),
      ava('Iris reads it and works out what it needs. She hands it to Sarah, who writes back and adds the family to the records, and Riley, who finds four appointments together.'),
      ava('Connecting the clinic’s real inbox is the one part acted out here. The team passing work along is real.'),
    ],
  },
  {
    href: '/dashboard/cases',
    title: 'Work moving through the team',
    lines: [
      ava('Team cases show that work moving through the team, step by step, so nothing falls through the cracks and you can always see who did what.'),
    ],
  },
  {
    href: '/dashboard/approvals',
    title: 'Nothing goes out without a yes',
    lines: [
      ava("Nothing leaves the clinic without a yes. Every email, booking and reminder waits here. Staff approve it in one click, change it, or say no and why, and we remember the reason next time."),
    ],
  },
  {
    href: '/dashboard/clients',
    title: 'The clinic’s own records',
    lines: [
      ava("These are the clinic's own records: patients, appointments, accounts and notes. We look things up here, and add new patients with a person's okay."),
    ],
  },
  {
    href: '/dashboard/accounts',
    title: 'Unpaid accounts',
    lines: [
      ava('Penny looks after accounts. She finds overdue invoices, writes each person a kind reminder, and tells staff who needs a phone call instead.'),
    ],
  },
  {
    href: '/dashboard/memory',
    title: 'Tell us once',
    lines: [
      ava("Tell one of us something once, like new Friday hours, and the whole team knows it. Anything a caller says waits for staff to confirm, so nobody can change the rules over the phone."),
    ],
  },
  {
    href: '/dashboard/improvements',
    title: 'Getting better by ourselves',
    lines: [
      ava("We get better by ourselves. Morgan spots a mistake one of us keeps making and writes a fix. It's tested before it's used, and if it isn't at least as good, it doesn't go in. Undoing it is one click."),
    ],
  },
  {
    href: '/dashboard/onboarding',
    title: 'Set up in an afternoon',
    lines: [
      ava("Setting up takes an afternoon. Give us the clinic's website, and in about a minute we know the treatments, prices, hours and common questions, and we list what's missing for you to fill in."),
    ],
  },
  {
    href: '/dashboard/team',
    title: 'You stay in charge',
    spot: 'Stop all',
    lines: [
      ava("And you're always in charge: spending limits, a record of every action, and one button that stops all of us at once."),
    ],
  },
  {
    href: '/dashboard/billing',
    title: 'Plans',
    sim: 'checkout',
    lines: [
      ava('Plans start at two hundred and ninety-nine dollars a month for up to five AI staff, and seven hundred and ninety-nine for up to twenty.'),
      ava("Here's a clinic moving up to the bigger plan. Paying by card is acted out, because it's being connected next. No card is charged."),
    ],
  },
  {
    href: '/dashboard',
    title: 'Thanks for watching',
    sim: 'outro',
    lines: [
      ava("That's a day with our team. You can start a free fourteen-day trial with no card needed, or ask whoever showed you this to set one up with your own clinic's details."),
      ava('Thanks for watching. I hope to answer your phone soon!'),
    ],
  },
]

export function tourLine(step: number, line: number): TourLine | null {
  return TOUR[step]?.lines[line] ?? null
}
