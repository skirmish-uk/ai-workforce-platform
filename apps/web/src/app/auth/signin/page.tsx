'use client'

import { useState, Suspense } from 'react'
import { signIn } from 'next-auth/react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { Loader2, Eye, EyeOff, Building2 } from 'lucide-react'
import { ThemeToggle } from '../../theme'

function SignInForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const callbackUrl = searchParams.get('callbackUrl') || '/dashboard'
  const error = searchParams.get('error')
  const created = searchParams.get('created') === '1'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [tenantSlug, setTenantSlug] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [formError, setFormError] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError('')
    setIsLoading(true)

    try {
      const result = await signIn('credentials', {
        email: email.trim(),
        password,
        // Only send a tenant when one was typed: an undefined value is sent as the text "undefined".
        ...(tenantSlug.trim() ? { tenantSlug: tenantSlug.trim() } : {}),
        redirect: false,
      })

      if (result?.status === 429 || /too many/i.test(result?.error ?? '')) {
        setFormError('Too many sign-in attempts. Wait a few minutes, then try again.')
      } else if (result?.error) {
        setFormError('Invalid credentials. Please check your email, password, and tenant.')
      } else {
        router.push(callbackUrl)
        router.refresh()
      }
    } catch {
      setFormError('Couldn’t sign in just now. Wait a moment and try again.')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-12">
      <ThemeToggle className="fixed top-4 right-4 bg-white/70 dark:bg-white/10 backdrop-blur-xl shadow-sm" />
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center gap-2 mb-6">
            <svg className="w-10 h-10 text-primary-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
            </svg>
            <span className="text-2xl font-bold text-neutral-900 dark:text-neutral-50">AI Workforce</span>
          </Link>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-50">Sign in to your workspace</h1>
          <p className="text-neutral-600 dark:text-neutral-400 mt-2">Enter your credentials to access your AI employee</p>
        </div>

        <div className="bg-white/75 dark:bg-neutral-900/60 backdrop-blur-xl rounded-[1.75rem] p-6 sm:p-8 shadow-[0_1px_2px_rgb(15_23_42/0.04),0_10px_30px_-12px_rgb(15_23_42/0.14)]">
          {created && !error && !formError && (
            <div role="status" className="mb-6 p-4 bg-primary-50 dark:bg-primary-900/20 rounded-2xl text-primary-800 dark:text-primary-200 text-sm">
              Your account is ready. Sign in with the email and password you just chose.
            </div>
          )}
          {(error || formError) && (
            <div role="alert" className="mb-6 p-4 bg-red-50 dark:bg-red-900/20 rounded-2xl text-red-700 dark:text-red-300 text-sm">
              {formError || 'Invalid credentials. Please try again.'}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="tenantSlug" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                Tenant (optional)
              </label>
              <div className="relative">
                <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-neutral-400" />
                <input
                  id="tenantSlug"
                  type="text"
                  value={tenantSlug}
                  onChange={(e) => setTenantSlug(e.target.value)}
                  placeholder="demo-agency"
                  className="w-full pl-10 pr-4 py-2.5 border border-neutral-300 dark:border-neutral-600 rounded-2xl bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-colors"
                />
              </div>
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">Leave blank for platform admin</p>
            </div>

            <div>
              <label htmlFor="email" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                Email
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@demo-agency.local"
                required
                autoComplete="email"
                className="w-full px-4 py-2.5 border border-neutral-300 dark:border-neutral-600 rounded-2xl bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-colors"
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  className="w-full px-4 py-2.5 pr-12 border border-neutral-300 dark:border-neutral-600 rounded-2xl bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-300"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3 px-4 bg-primary-600 text-white font-medium rounded-full hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
            >
              {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Sign in'}
            </button>
          </form>

          <div className="mt-6 pt-6 border-t border-neutral-200/60 dark:border-white/10">
            <p className="text-sm text-neutral-600 dark:text-neutral-400 text-center mb-4">Demo accounts:</p>
            <div className="space-y-2 text-sm">
              <div className="p-3 bg-neutral-50 dark:bg-white/5 rounded-2xl font-mono text-neutral-700 dark:text-neutral-300">
                Platform Admin: admin@platform.local / admin123
              </div>
              <div className="p-3 bg-neutral-50 dark:bg-white/5 rounded-2xl font-mono text-neutral-700 dark:text-neutral-300">
                Demo Admin: admin@demo-agency.local / demo123 (tenant: demo-agency)
              </div>
              <div className="p-3 bg-neutral-50 dark:bg-white/5 rounded-2xl font-mono text-neutral-700 dark:text-neutral-300">
                Demo Staff: staff@demo-agency.local / demo123 (tenant: demo-agency)
              </div>
            </div>
          </div>
        </div>

        <p className="mt-6 text-center text-sm text-neutral-500 dark:text-neutral-400">
          Don&apos;t have an account?{' '}
          <Link href="/auth/signup" className="text-primary-600 hover:text-primary-500 font-medium">
            Try it free
          </Link>
        </p>
      </div>
    </div>
  )
}

export default function SignInPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-primary-600" /></div>}>
      <SignInForm />
    </Suspense>
  )
}
