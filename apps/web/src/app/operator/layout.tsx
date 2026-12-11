'use client'

import { ReactNode, useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useSession, signOut } from 'next-auth/react'
import { Menu, X, LogOut, User, Settings, Bot, LayoutDashboard, Building, Server, AlertTriangle, ClipboardList, DollarSign, Activity, Moon, Sun } from 'lucide-react'
import clsx from 'clsx'
import { useTheme } from '../theme'
import { Tip } from '../dashboard/DashboardNav'

const navigation = [
  { name: 'Overview', href: '/operator', icon: LayoutDashboard },
  { name: 'Tenants', href: '/operator/tenants', icon: Building },
  { name: 'Agents', href: '/operator/agents', icon: Bot },
  { name: 'Runtimes', href: '/operator/runtimes', icon: Server },
  { name: 'Incidents', href: '/operator/incidents', icon: AlertTriangle },
  { name: 'Requests', href: '/operator/requests', icon: ClipboardList },
  { name: 'Costs', href: '/operator/costs', icon: DollarSign },
]

const adminNavigation = [
  { name: 'Settings', href: '/operator/settings', icon: Settings },
]

const iconButton = 'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-neutral-600 dark:text-neutral-300 hover:bg-neutral-900/[0.06] hover:text-neutral-900 dark:hover:bg-white/10 dark:hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 transition-colors'

/** The platform operator console, in the same look as the dashboard: a floating rounded menu, no top bar. */
export default function OperatorLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const { data: session, status } = useSession()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const { dark, toggle } = useTheme()
  useEffect(() => { setSidebarOpen(false) }, [pathname])

  const user = session?.user

  if (status === 'loading') return null
  if (!['PLATFORM_ADMIN', 'PLATFORM_OPERATOR'].includes(user?.role || '')) {
    return (
      <div className="min-h-screen grid place-items-center p-4">
        <div className="rounded-[1.75rem] bg-white/75 dark:bg-neutral-900/60 p-8 text-center shadow-[0_10px_30px_-12px_rgb(15_23_42/0.14)]">
          <p className="text-lg font-semibold text-neutral-900 dark:text-neutral-50">This area is for platform staff.</p>
          <Link href="/dashboard" className="mt-4 inline-flex rounded-full bg-primary-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-primary-700">Go to your dashboard</Link>
        </div>
      </div>
    )
  }

  const items = [...navigation, ...(user?.role === 'PLATFORM_ADMIN' ? adminNavigation : [])]

  return (
    <div className="min-h-screen">
      {sidebarOpen && <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setSidebarOpen(false)} aria-hidden="true" />}

      <aside
        className={clsx(
          'fixed inset-y-0 left-0 z-50 w-64 rounded-r-[1.75rem] lg:inset-y-3 lg:left-3 lg:rounded-[1.75rem] bg-white dark:bg-neutral-900 lg:bg-white/70 lg:dark:bg-neutral-900/70 lg:backdrop-blur-2xl shadow-[0_10px_40px_-12px_rgb(15_23_42/0.2)] dark:shadow-[0_10px_40px_-12px_rgb(0_0_0/0.6)] transform transition-transform duration-200 ease-in-out lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        )}
        aria-label="Operator navigation"
      >
        <div className="flex flex-col h-full">
          <div className="flex items-center justify-between h-16 px-4">
            <Link href="/operator" className="flex items-center gap-2">
              <svg className="w-8 h-8 text-primary-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
              <span className="text-xl font-bold text-neutral-900 dark:text-neutral-50 whitespace-nowrap">Operator Console</span>
            </Link>
            <button className={clsx(iconButton, 'lg:hidden')} onClick={() => setSidebarOpen(false)} aria-label="Close sidebar"><X className="w-5 h-5" /></button>
          </div>

          <div className="px-4 py-2">
            <div className="flex items-center gap-2 text-sm">
              <Activity className="w-4 h-4 text-neutral-400" aria-hidden="true" />
              <span className="font-medium text-neutral-900 dark:text-neutral-50">Platform operations</span>
            </div>
          </div>

          <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Operator">
            {items.map((item) => {
              const isActive = pathname === item.href || (item.href !== '/operator' && pathname.startsWith(item.href + '/'))
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  className={clsx(
                    'flex items-center gap-3 px-4 py-2.5 rounded-2xl text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-white dark:bg-white/10 shadow-[0_6px_20px_-10px_rgb(15_23_42/0.25)] text-primary-700 dark:text-primary-300'
                      : 'text-neutral-700 dark:text-neutral-300 hover:bg-white/60 dark:hover:bg-white/5 hover:text-neutral-900 dark:hover:text-neutral-100'
                  )}
                  aria-current={isActive ? 'page' : undefined}
                >
                  <item.icon className="w-5 h-5 flex-shrink-0" aria-hidden="true" />
                  {item.name}
                </Link>
              )
            })}
          </nav>

          <div className="p-3 space-y-2">
            <div className="flex items-center gap-3 px-3 py-2">
              <div className="w-8 h-8 shrink-0 rounded-full bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center">
                <User className="w-4 h-4 text-primary-600 dark:text-primary-400" aria-hidden="true" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-neutral-900 dark:text-neutral-50 truncate">{user?.name || user?.email}</p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 capitalize">{user?.role?.toLowerCase().replace('_', ' ')}</p>
              </div>
            </div>
            <div className="flex items-center gap-1 px-1">
              <Tip label={dark ? 'Light mode' : 'Dark mode'} side="above">
                <button onClick={toggle} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'} aria-pressed={dark === true} className={iconButton}>
                  {dark ? <Sun className="w-5 h-5" aria-hidden="true" /> : <Moon className="w-5 h-5" aria-hidden="true" />}
                </button>
              </Tip>
              <Tip label="Dashboard" side="above">
                <Link href="/dashboard" aria-label="Dashboard" className={iconButton}><LayoutDashboard className="w-5 h-5" aria-hidden="true" /></Link>
              </Tip>
              <Tip label="Sign out" side="above">
                <button onClick={() => signOut({ callbackUrl: '/' })} aria-label="Sign out" className={iconButton}><LogOut className="w-5 h-5" aria-hidden="true" /></button>
              </Tip>
            </div>
          </div>
        </div>
      </aside>

      <div className="lg:pl-[17.5rem]">
        <button
          className="lg:hidden fixed top-3 left-3 z-30 inline-flex h-12 w-12 items-center justify-center rounded-full bg-white/80 dark:bg-neutral-900/80 backdrop-blur-xl text-neutral-700 dark:text-neutral-200 shadow-[0_8px_30px_-12px_rgb(15_23_42/0.35)]"
          onClick={() => setSidebarOpen(true)}
          aria-label="Open sidebar"
          aria-expanded={sidebarOpen}
        >
          <Menu className="w-6 h-6" aria-hidden="true" />
        </button>
        <main className="px-4 pb-4 pt-20 sm:px-6 sm:pb-6 lg:p-8" role="main">
          {children}
        </main>
      </div>
    </div>
  )
}
