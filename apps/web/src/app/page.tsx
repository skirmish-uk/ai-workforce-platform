import { redirect } from 'next/navigation'
import { getServerSession } from 'next-auth'
import { authOptions } from '@ai-workforce/auth'
import Link from 'next/link'
import { BadgeCheck, CalendarDays, CheckCircle2, Globe, Headphones, Inbox, MessageSquare, OctagonX, Play, ScrollText, Sparkles, UserPlus, Users, Wallet } from 'lucide-react'
import { ThemeToggle } from './theme'

const TOUR = '/auth/signin?callbackUrl=%2Fdashboard%3Ftour%3D1'

const TEAM = [
  { icon: Headphones, role: 'Receptionist', does: 'Answers questions by voice or chat from your own prices, hours and policies, day and night.' },
  { icon: CalendarDays, role: 'Appointments', does: 'Finds free times in your calendar and books people in, ready for your OK.' },
  { icon: UserPlus, role: 'New customers', does: 'Writes back to every new enquiry, adds them to your records and books the first visit.' },
  { icon: Inbox, role: 'Inbox', does: 'Sorts the morning email, puts anything urgent first and passes the rest to the right teammate.' },
  { icon: Wallet, role: 'Accounts', does: 'Finds overdue invoices, writes kind reminders, and tells you who needs a phone call instead.' },
  { icon: Globe, role: 'Website enquiries', does: 'Replies to website forms within minutes with accurate answers and an invitation to book.' },
  { icon: Users, role: 'Contact details', does: 'Keeps your customer list tidy: finds duplicates and missing details and suggests the fix.' },
  { icon: Sparkles, role: 'Practice manager', does: 'Watches the team, spots a mistake that keeps happening and writes a tested fix.' },
]

const STEPS = [
  { title: 'Give us your website', body: 'In about a minute we learn your services, prices, hours and common questions, and list anything missing for you to fill in.' },
  { title: 'Meet your team', body: 'Each AI staff member has one job, with your rules built in. Talk to any of them by voice or by typing, like a colleague.' },
  { title: 'Approve, and get the time back', body: 'Emails, bookings and reminders wait for your yes. As the team proves itself, you choose what can go out on its own.' },
]

const TRUST = [
  { icon: BadgeCheck, title: 'Nothing goes out without a yes', body: 'Every email, booking and reminder is written out in full for you to approve, change or turn down. Say why, and the team remembers.' },
  { icon: Sparkles, title: 'Gets better by itself', body: 'Changes are tested before they are used, watched for three days, and undone in one click if results slip.' },
  { icon: ScrollText, title: 'A record of everything', body: 'See who did what, why, and what it cost, usually a few cents a job. Set a spending limit and the team stops when it is reached.' },
  { icon: OctagonX, title: 'One button stops it all', body: 'Pause one AI staff member or the whole team at once, any time. You are always in charge.' },
]

const PLANS = [
  { name: 'Starter', price: '$299', staff: 'Up to 5 AI staff', extras: ['2 staff logins', 'Email support'] },
  { name: 'Growth', price: '$799', staff: 'Up to 20 AI staff', extras: ['10 staff logins', 'Priority support', 'Custom connections'], popular: true },
  { name: 'Enterprise', price: '$2,499', staff: 'Unlimited AI staff', extras: ['Unlimited staff logins', 'Dedicated support', 'Custom connections'] },
]

const card = 'rounded-[1.75rem] bg-white/75 dark:bg-neutral-900/60 backdrop-blur-xl shadow-[0_1px_2px_rgb(15_23_42/0.04),0_10px_30px_-12px_rgb(15_23_42/0.14)]'
const primaryButton = 'inline-flex items-center justify-center gap-2 px-8 py-3.5 bg-primary-600 text-white text-lg font-medium rounded-full shadow-[0_10px_30px_-10px_rgb(2_132_199/0.6)] hover:bg-primary-700 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2'
const secondaryButton = 'inline-flex items-center justify-center gap-2 px-8 py-3.5 bg-white/75 dark:bg-white/10 text-neutral-800 dark:text-neutral-100 text-lg font-medium rounded-full shadow-[0_10px_30px_-12px_rgb(15_23_42/0.2)] hover:bg-white dark:hover:bg-white/15 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2'

export default async function HomePage() {
  const session = await getServerSession(authOptions)

  if (session) {
    redirect('/dashboard')
  }

  return (
    <main className="min-h-screen flex flex-col">
      {/* A floating frosted bar, the same look as the app. */}
      <header className="sticky top-0 z-30 px-3 pt-3">
        <div className="max-w-7xl mx-auto px-4 sm:px-5 h-14 flex items-center justify-between gap-3 rounded-full bg-white/70 dark:bg-neutral-900/60 backdrop-blur-xl shadow-[0_8px_30px_-12px_rgb(15_23_42/0.25)] dark:shadow-[0_8px_30px_-12px_rgb(0_0_0/0.6)]">
          <div className="flex items-center gap-2">
            <svg className="w-8 h-8 text-primary-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
            </svg>
            <span className="text-xl font-bold text-neutral-900 dark:text-neutral-50 whitespace-nowrap">AI Workforce</span>
          </div>
          <nav className="flex items-center gap-1 sm:gap-3" aria-label="Main">
            <a href="#how" className="hidden md:inline px-3 py-2 rounded-full text-sm font-medium text-neutral-700 dark:text-neutral-300 hover:bg-white/70 dark:hover:bg-white/10">How it works</a>
            <a href="#pricing" className="hidden md:inline px-3 py-2 rounded-full text-sm font-medium text-neutral-700 dark:text-neutral-300 hover:bg-white/70 dark:hover:bg-white/10">Pricing</a>
            <Link href="/auth/signin" className="px-3 py-2 rounded-full text-sm font-medium text-neutral-700 dark:text-neutral-300 hover:bg-white/70 dark:hover:bg-white/10">
              Sign in
            </Link>
            <ThemeToggle />
            <Link href="/auth/signup" className="hidden sm:inline-flex px-5 py-2 bg-primary-600 text-white text-sm font-medium rounded-full hover:bg-primary-700 transition-colors">
              Try it free
            </Link>
          </nav>
        </div>
      </header>

      <section className="px-4 pt-20 pb-16 sm:pt-28">
        <div className="max-w-4xl mx-auto text-center">
          <p className="inline-flex items-center gap-2 rounded-full bg-primary-50 dark:bg-primary-900/30 px-4 py-1.5 text-sm font-medium text-primary-700 dark:text-primary-200 mb-6">
            AI staff for small businesses, built in Australia
          </p>
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50 mb-6">
            An AI team for your front desk, <span className="text-primary-600">with you in charge</span>
          </h1>
          <p className="text-lg sm:text-xl text-neutral-600 dark:text-neutral-400 mb-10 max-w-2xl mx-auto">
            They answer enquiries, sort the inbox, book appointments and chase unpaid accounts, using your own prices, hours and rules. Anything that goes out waits for your yes.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link href={TOUR} className={`w-full sm:w-auto ${primaryButton}`}>
              <Play className="w-5 h-5" aria-hidden="true" />Watch the 5-minute tour
            </Link>
            <Link href="/auth/signup" className={`w-full sm:w-auto ${secondaryButton}`}>
              Start a free trial
            </Link>
          </div>
          <p className="mt-5 text-sm text-neutral-500 dark:text-neutral-400">14 days free · no card needed · set up in an afternoon</p>
        </div>
      </section>

      <section id="team" aria-labelledby="team-heading" className="py-16 px-4">
        <div className="max-w-7xl mx-auto">
          <h2 id="team-heading" className="text-3xl sm:text-4xl font-bold text-center text-neutral-900 dark:text-neutral-50">Meet the team</h2>
          <p className="mt-3 text-center text-lg text-neutral-600 dark:text-neutral-400 max-w-2xl mx-auto">Each one has a single job, like real staff, so each is easy to check and easy to trust. They pass work to each other so nothing falls through the cracks.</p>
          <ul className="mt-12 grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {TEAM.map(({ icon: Icon, role, does }) => (
              <li key={role} className={`${card} p-6`}>
                <span className="w-11 h-11 bg-primary-100 dark:bg-primary-900/30 rounded-2xl flex items-center justify-center mb-4"><Icon className="w-5 h-5 text-primary-600" aria-hidden="true" /></span>
                <h3 className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">{role}</h3>
                <p className="mt-1.5 text-neutral-600 dark:text-neutral-400">{does}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="how" aria-labelledby="how-heading" className="py-16 px-4">
        <div className="max-w-6xl mx-auto">
          <h2 id="how-heading" className="text-3xl sm:text-4xl font-bold text-center text-neutral-900 dark:text-neutral-50">Up and running in an afternoon</h2>
          <ol className="mt-12 grid md:grid-cols-3 gap-5">
            {STEPS.map((step, i) => (
              <li key={step.title} className={`${card} p-7`}>
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-600 text-white font-bold" aria-hidden="true">{i + 1}</span>
                <h3 className="mt-4 text-xl font-semibold text-neutral-900 dark:text-neutral-50">{step.title}</h3>
                <p className="mt-2 text-neutral-600 dark:text-neutral-400">{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="trust" aria-labelledby="trust-heading" className="py-16 px-4">
        <div className="max-w-6xl mx-auto">
          <h2 id="trust-heading" className="text-3xl sm:text-4xl font-bold text-center text-neutral-900 dark:text-neutral-50">Why owners trust it</h2>
          <ul className="mt-12 grid sm:grid-cols-2 gap-5">
            {TRUST.map(({ icon: Icon, title, body }) => (
              <li key={title} className={`${card} p-7 flex gap-4`}>
                <span className="w-11 h-11 shrink-0 bg-primary-100 dark:bg-primary-900/30 rounded-2xl flex items-center justify-center"><Icon className="w-5 h-5 text-primary-600" aria-hidden="true" /></span>
                <div>
                  <h3 className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">{title}</h3>
                  <p className="mt-1.5 text-neutral-600 dark:text-neutral-400">{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="pricing" aria-labelledby="pricing-heading" className="py-16 px-4">
        <div className="max-w-6xl mx-auto">
          <h2 id="pricing-heading" className="text-3xl sm:text-4xl font-bold text-center text-neutral-900 dark:text-neutral-50">Simple pricing</h2>
          <p className="mt-3 text-center text-lg text-neutral-600 dark:text-neutral-400">Australian dollars a month. Every plan starts with 14 days free.</p>
          <ul className="mt-12 grid md:grid-cols-3 gap-5">
            {PLANS.map((plan) => (
              <li key={plan.name} className={`${card} p-7 flex flex-col ${plan.popular ? 'ring-2 ring-primary-500' : ''}`}>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xl font-semibold text-neutral-900 dark:text-neutral-50">{plan.name}</h3>
                  {plan.popular && <span className="rounded-full bg-primary-600 px-3 py-1 text-xs font-medium text-white">Most popular</span>}
                </div>
                <p className="mt-4"><span className="text-4xl font-bold text-neutral-900 dark:text-neutral-50">{plan.price}</span><span className="text-neutral-500"> /month</span></p>
                <ul className="mt-5 space-y-2.5 flex-1">
                  {[plan.staff, ...plan.extras].map((line) => (
                    <li key={line} className="flex items-start gap-2 text-neutral-700 dark:text-neutral-300"><CheckCircle2 className="w-5 h-5 mt-0.5 shrink-0 text-primary-600" aria-hidden="true" />{line}</li>
                  ))}
                </ul>
                <Link href="/auth/signup" className={`mt-6 min-h-[48px] rounded-full inline-flex items-center justify-center font-medium transition-colors ${plan.popular ? 'bg-primary-600 text-white hover:bg-primary-700' : 'bg-neutral-900/[0.05] dark:bg-white/10 text-neutral-900 dark:text-neutral-100 hover:bg-neutral-900/10 dark:hover:bg-white/15'}`}>
                  Start free
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="cta-heading" className="py-20 px-4">
        <div className={`${card} max-w-4xl mx-auto p-10 sm:p-14 text-center`}>
          <MessageSquare className="w-10 h-10 mx-auto text-primary-600" aria-hidden="true" />
          <h2 id="cta-heading" className="mt-4 text-3xl sm:text-4xl font-bold text-neutral-900 dark:text-neutral-50">See it work in five minutes</h2>
          <p className="mt-3 text-lg text-neutral-600 dark:text-neutral-400 max-w-xl mx-auto">Ava, our AI receptionist, shows you around a demo clinic in her own voice: calls, the inbox, approvals, accounts and more.</p>
          <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link href={TOUR} className={`w-full sm:w-auto ${primaryButton}`}><Play className="w-5 h-5" aria-hidden="true" />Watch the tour</Link>
            <Link href="/auth/signup" className={`w-full sm:w-auto ${secondaryButton}`}>Start a free trial</Link>
          </div>
        </div>
      </section>

      <footer className="py-12 px-4">
        <div className="max-w-7xl mx-auto text-center text-neutral-500 dark:text-neutral-400 text-sm">
          <p>AI Workforce Platform · Built in Australia for small businesses</p>
        </div>
      </footer>
    </main>
  )
}
