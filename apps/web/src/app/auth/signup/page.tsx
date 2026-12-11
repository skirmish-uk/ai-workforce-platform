'use client'

import { useEffect, useState } from 'react'
import { signIn } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Loader2, Eye, EyeOff, Check } from 'lucide-react'
import { ThemeToggle } from '../../theme'

const field =
  'w-full px-4 py-2.5 border border-neutral-300 dark:border-neutral-600 rounded-2xl bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-colors'
const label = 'block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1.5'

export default function SignUpPage() {
  const router = useRouter()
  const [form, setForm] = useState({ businessName: '', industry: '', name: '', email: '', password: '', website: '' })
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [open, setOpen] = useState<boolean | null>(null)
  const [trialDays, setTrialDays] = useState(14)

  useEffect(() => {
    fetch('/api/signup')
      .then((r) => r.json())
      .then((d) => {
        setOpen(Boolean(d.open))
        if (d.trialDays) setTrialDays(d.trialDays)
      })
      .catch(() => setOpen(true))
  }, [])

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value })

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
      const res = await fetch('/api/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, timeZone }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(data.error || 'Couldn’t create your account just now. Try again in a moment.')
        return
      }
      const result = await signIn('credentials', { email: form.email.trim().toLowerCase(), password: form.password, redirect: false })
      if (result?.error) {
        // The account exists; only the automatic sign-in failed.
        router.push('/auth/signin?created=1')
        return
      }
      router.push('/dashboard/onboarding')
      router.refresh()
    } catch {
      setError('Couldn’t create your account just now. Try again in a moment.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-12">
      <ThemeToggle className="fixed top-4 right-4 bg-white/70 dark:bg-white/10 backdrop-blur-xl shadow-sm" />
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center gap-2 mb-6">
            <svg className="w-10 h-10 text-primary-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
            </svg>
            <span className="text-2xl font-bold text-neutral-900 dark:text-neutral-50">AI Workforce</span>
          </Link>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-50">Try it free for {trialDays} days</h1>
          <p className="text-neutral-600 dark:text-neutral-400 mt-2">Set up your business’s AI team. No card needed.</p>
        </div>

        <div className="bg-white/75 dark:bg-neutral-900/60 backdrop-blur-xl rounded-[1.75rem] p-6 sm:p-8 shadow-[0_1px_2px_rgb(15_23_42/0.04),0_10px_30px_-12px_rgb(15_23_42/0.14)]">
          {open === false ? (
            <div className="text-center space-y-4">
              <p className="text-neutral-700 dark:text-neutral-300">New sign-ups are closed at the moment. Get in touch and we’ll set you up.</p>
              <Link href="/auth/signin" className="inline-block text-primary-600 hover:text-primary-500 font-medium">Sign in instead</Link>
            </div>
          ) : (
            <>
              {error && (
                <div role="alert" className="mb-6 p-4 bg-red-50 dark:bg-red-900/20 rounded-2xl text-red-700 dark:text-red-300 text-sm">
                  {error}
                </div>
              )}

              <form onSubmit={submit} className="space-y-5">
                <div>
                  <label htmlFor="businessName" className={label}>Business name</label>
                  <input id="businessName" value={form.businessName} onChange={set('businessName')} required minLength={2} maxLength={100} autoComplete="organization" placeholder="Smith Street Dental" className={field} />
                </div>
                <div>
                  <label htmlFor="industry" className={label}>What kind of business? <span className="font-normal text-neutral-500">(optional)</span></label>
                  <input id="industry" value={form.industry} onChange={set('industry')} maxLength={100} placeholder="Dental clinic, physio, law firm…" className={field} />
                </div>
                <div>
                  <label htmlFor="name" className={label}>Your name</label>
                  <input id="name" value={form.name} onChange={set('name')} required maxLength={100} autoComplete="name" className={field} />
                </div>
                <div>
                  <label htmlFor="email" className={label}>Your email</label>
                  <input id="email" type="email" value={form.email} onChange={set('email')} required maxLength={200} autoComplete="email" className={field} />
                </div>
                <div>
                  <label htmlFor="password" className={label}>Choose a password</label>
                  <div className="relative">
                    <input id="password" type={showPassword ? 'text' : 'password'} value={form.password} onChange={set('password')} required minLength={10} maxLength={200} autoComplete="new-password" aria-describedby="password-hint" className={`${field} pr-12`} />
                    <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300">
                      {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                  <p id="password-hint" className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">At least 10 characters.</p>
                </div>
                {/* Left empty by people; only bots fill it. */}
                <div aria-hidden="true" className="absolute -left-[9999px] w-px h-px overflow-hidden">
                  <label htmlFor="website">Website</label>
                  <input id="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} />
                </div>

                <ul className="space-y-1.5 text-sm text-neutral-600 dark:text-neutral-400">
                  {['Starter plan: up to 5 AI agents', 'Nothing is sent to anyone until you approve it', 'A spending cap keeps the trial free of surprises'].map((t) => (
                    <li key={t} className="flex gap-2"><Check className="w-4 h-4 mt-0.5 text-primary-600 shrink-0" aria-hidden="true" />{t}</li>
                  ))}
                </ul>

                <button type="submit" disabled={busy || open === null} className="w-full py-3 px-4 bg-primary-600 text-white font-medium rounded-full hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2">
                  {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Create my account'}
                </button>
              </form>
            </>
          )}
        </div>

        <p className="mt-6 text-center text-sm text-neutral-500 dark:text-neutral-400">
          Already have an account?{' '}
          <Link href="/auth/signin" className="text-primary-600 hover:text-primary-500 font-medium">Sign in</Link>
        </p>
      </div>
    </div>
  )
}
