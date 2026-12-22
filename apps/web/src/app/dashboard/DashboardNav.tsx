'use client'

import { ReactNode, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useSession, signOut } from 'next-auth/react'
import { Menu, X, LogOut, User, Settings, Bot, Brain, BookOpen, Zap, Shield, BarChart2, LayoutDashboard, Building2, Users, Building, CheckCircle2, Sparkles, Network, Workflow, Lightbulb, Home, Inbox, GitBranch, SlidersHorizontal, Moon, Sun, PanelLeftClose, PanelLeftOpen, Contact, Wallet, BarChart3, UserCog } from 'lucide-react'
import { useViewMode } from './view-mode'
import { useTheme } from '../theme'
import { useCached } from '../../lib/use-cached'
import clsx from 'clsx'
import { cn } from '@ai-workforce/ui'

interface NavItem {
  name: string
  href: string
  icon: string
  /** In the simple view (the default). */
  simple?: boolean
  /** A live count next to the name. */
  badge?: 'approvals' | 'overdue'
  /** A heading the item sits under (simple view). */
  section?: string
  /** Named with the business's own word (e.g. "Patients"). */
  term?: 'clients'
  /** Practice managers (and platform staff) only. */
  managersOnly?: boolean
}

interface DashboardNavProps {
  navigation: NavItem[]
  adminNavigation: Array<{ name: string; href: string; icon: string }>
  children: ReactNode
}

const iconMap: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  Bot,
  Zap,
  Brain,
  BookOpen,
  Shield,
  BarChart2,
  Building2,
  Users,
  Building,
  Menu,
  X,
  LogOut,
  User,
  Settings,
  CheckCircle2,
  Sparkles,
  Network,
  Workflow,
  Lightbulb,
  Home,
  Inbox,
  GitBranch,
  Contact,
  Wallet,
  BarChart3,
  UserCog,
}

/** How many things are waiting for a decision (approvals plus requests handed to a person). */
function useWaitingCount(): number {
  // Same request as Home's (7 days), so the two share one cached answer.
  const { data } = useCached<{ waiting?: { approvals?: number; handovers?: number } }>('/api/impact?days=7', { refreshMs: 30_000 })
  return (data?.waiting?.approvals ?? 0) + (data?.waiting?.handovers ?? 0)
}

export function DashboardNav({ 
  navigation, 
  adminNavigation, 
  children 
}: DashboardNavProps) {
  const pathname = usePathname()
  const { data: session } = useSession()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const menuButtonHidden = useHideOnScrollDown()
  const { advanced, setAdvanced } = useViewMode()
  const waiting = useWaitingCount()
  const { dark, toggle: toggleTheme } = useTheme()
  const { data: records } = useCached<{ terms: { many: string }; overdueInvoices: number; isManager: boolean }>('/api/records', { refreshMs: 60_000 })
  const [collapsed, setCollapsed] = useCollapsed()
  // Close the menu on a phone after choosing a page.
  useEffect(() => { setSidebarOpen(false) }, [pathname])
  // While the phone menu is open, the demo guide button steps aside (it would sit on top of it).
  useEffect(() => {
    document.body.dataset.menuOpen = sidebarOpen ? 'true' : 'false'
    return () => { delete document.body.dataset.menuOpen }
  }, [sidebarOpen])

  const user = session?.user
  const tenantName = user?.tenantSlug || 'Platform'

  const Icon = (iconName: string) => {
    const Component = iconMap[iconName]
    if (!Component) return null
    return <Component className="w-5 h-5" aria-hidden="true" />
  }

  return (
    <div className="min-h-screen">
      {/* Mobile sidebar backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={clsx(
          // A rounded panel: floating just inside the window on wide screens, rounded on its open side on phones.
          'fixed inset-y-0 left-0 z-50 w-64 rounded-r-[1.75rem] lg:inset-y-3 lg:left-3 lg:rounded-[1.75rem] bg-white dark:bg-neutral-900 lg:bg-white/70 lg:dark:bg-neutral-900/70 lg:backdrop-blur-2xl shadow-[0_10px_40px_-12px_rgb(15_23_42/0.2)] dark:shadow-[0_10px_40px_-12px_rgb(0_0_0/0.6)] transform transition-transform duration-200 ease-in-out lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full',
          // Folded to icons only (wide screens; a phone always gets the full menu).
          collapsed && 'lg:w-20',
          'motion-safe:transition-[transform,width]'
        )}
        aria-label="Main navigation"
      >
        <div className="flex flex-col h-full">
          {/* Header */}
          <div className={clsx('flex items-center justify-between h-16 px-4', collapsed && 'lg:flex-col lg:justify-center lg:h-auto lg:gap-2 lg:pt-4 lg:px-0')}>
            <Link href="/dashboard" aria-label="Home" className="flex items-center gap-2">
              <svg className="w-8 h-8 text-primary-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
              </svg>
              <span className={clsx('text-xl font-bold text-neutral-900 dark:text-neutral-50 whitespace-nowrap', collapsed && 'lg:hidden')}>AI Workforce</span>
            </Link>
            <Tip label={collapsed ? 'Show the menu names' : 'Show icons only'} side={collapsed ? 'right' : 'below'} className="max-lg:hidden">
              <button
                onClick={() => setCollapsed(!collapsed)}
                aria-label={collapsed ? 'Expand the menu' : 'Collapse the menu to icons'}
                aria-expanded={!collapsed}
                className={iconButton}
              >
                {collapsed ? <PanelLeftOpen className="w-5 h-5" aria-hidden="true" /> : <PanelLeftClose className="w-5 h-5" aria-hidden="true" />}
              </button>
            </Tip>
            <button
              className="lg:hidden p-2 rounded-lg text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close sidebar"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Tenant indicator */}
          <div className={clsx('px-4 py-3', (!advanced || collapsed) && 'hidden', collapsed && advanced && 'lg:hidden max-lg:block')}>
            <div className="flex items-center gap-2 text-sm">
              <Building2 className="w-4 h-4 text-neutral-400" />
              <span className="font-medium text-neutral-900 dark:text-neutral-50 truncate">{tenantName}</span>
              {user?.role === 'PLATFORM_ADMIN' && (
                <span className="ml-auto px-2 py-0.5 text-xs bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 rounded-full">
                  Platform
                </span>
              )}
            </div>
          </div>

          {/* Navigation */}
          {/* Scrolls when the window is too short for it (labels are drawn on top of the page, so they aren't clipped). */}
          <nav className="flex-1 min-h-0 px-3 py-4 space-y-1 overflow-y-auto overflow-x-hidden [scrollbar-width:thin]" aria-label="Main">
            {navigation.filter((item) => item.simple && !item.section).map((item) => <NavLink key={item.name} item={item} pathname={pathname} big={!advanced} collapsed={collapsed} count={item.badge === 'approvals' ? waiting : 0} icon={Icon(item.icon)} />)}
            {Array.from(new Set(navigation.filter((item) => item.simple && item.section).map((item) => item.section!))).map((section) => (
              <div key={section} className="pt-4 space-y-1">
                <p className={clsx('px-4 pb-1 text-xs font-semibold uppercase tracking-wider text-neutral-400', collapsed && 'lg:sr-only')}>{section}</p>
                {collapsed && <hr aria-hidden="true" className="hidden lg:block mb-2 mx-3 border-neutral-200/70 dark:border-white/10" />}
                {navigation
                  .filter((item) => item.section === section && (!item.managersOnly || ['CUSTOMER_ADMIN', 'PLATFORM_ADMIN', 'PLATFORM_OPERATOR'].includes(user?.role ?? '')))
                  .map((item) => {
                    const many = records?.terms.many
                    const named = item.term === 'clients' && many ? { ...item, name: many.charAt(0).toUpperCase() + many.slice(1) } : item
                    return <NavLink key={item.name} item={named} pathname={pathname} big={!advanced} collapsed={collapsed} count={item.badge === 'overdue' ? records?.overdueInvoices ?? 0 : 0} countLabel={item.badge === 'overdue' ? 'overdue' : undefined} icon={Icon(item.icon)} />
                  })}
              </div>
            ))}
            {advanced && (
              <>
                <p className={clsx('px-3 pt-5 pb-1 text-xs font-semibold uppercase tracking-wider text-neutral-400', collapsed && 'lg:sr-only')}>Advanced</p>
                {collapsed && <hr aria-hidden="true" className="hidden lg:block my-3 mx-3 border-neutral-200/70 dark:border-white/10" />}
                {navigation.filter((item) => !item.simple).map((item) => <NavLink key={item.name} item={item} pathname={pathname} collapsed={collapsed} icon={Icon(item.icon)} />)}
              </>
            )}
            {advanced && ['PLATFORM_ADMIN', 'PLATFORM_OPERATOR'].includes(user?.role || '') && adminNavigation.map((item) => <NavLink key={item.name} item={item} pathname={pathname} collapsed={collapsed} icon={Icon(item.icon)} />)}
          </nav>

          {/* Who's signed in, and the settings as icon buttons with labels on hover. */}
          <div className={clsx('p-3 space-y-2 shrink-0', collapsed && 'lg:space-y-0')}>
            {/* Folded: no avatar (it only decorates); the name is in the Sign out label. */}
            <div className={clsx('flex items-center gap-3 px-3 py-2', collapsed && 'lg:hidden')}>
              <div className="w-8 h-8 shrink-0 rounded-full bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center" title={collapsed ? (user?.name || user?.email || '') : undefined}>
                <User className="w-4 h-4 text-primary-600 dark:text-primary-400" aria-hidden="true" />
              </div>
              <div className={clsx('flex-1 min-w-0', collapsed && 'lg:hidden')}>
                <p className="text-sm font-medium text-neutral-900 dark:text-neutral-50 truncate">{user?.name || user?.email}</p>
                {advanced && <p className="text-xs text-neutral-500 dark:text-neutral-400 capitalize">{user?.role?.toLowerCase().replace('_', ' ')}</p>}
              </div>
            </div>
            <div className={clsx('flex items-center gap-1 px-1', collapsed && 'lg:flex-col lg:gap-0.5 lg:px-0')}>
              <Tip label={dark ? 'Light mode' : 'Dark mode'} side={collapsed ? 'right' : 'above'}>
                <button onClick={toggleTheme} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'} aria-pressed={dark === true} className={iconButton}>
                  {dark ? <Sun className="w-5 h-5" aria-hidden="true" /> : <Moon className="w-5 h-5" aria-hidden="true" />}
                </button>
              </Tip>
              <Tip label={advanced ? 'Hide advanced options' : 'Show advanced options'} side={collapsed ? 'right' : 'above'}>
                <button onClick={() => setAdvanced(!advanced)} aria-label={advanced ? 'Hide advanced options' : 'Show advanced options'} aria-pressed={advanced} className={cn(iconButton, advanced && 'bg-primary-600 text-white hover:bg-primary-700 hover:text-white dark:text-white dark:hover:bg-primary-500 dark:hover:text-white')}>
                  <SlidersHorizontal className="w-5 h-5" aria-hidden="true" />
                </button>
              </Tip>
              <Tip label="Settings" side={collapsed ? 'right' : 'above'}>
                <Link href="/dashboard/settings" aria-label="Settings" className={iconButton}>
                  <Settings className="w-5 h-5" aria-hidden="true" />
                </Link>
              </Tip>
              <Tip label={collapsed && (user?.name || user?.email) ? `Sign out (${user?.name || user?.email})` : 'Sign out'} side={collapsed ? 'right' : 'above'}>
                <button onClick={() => signOut({ callbackUrl: '/' })} aria-label="Sign out" className={iconButton}>
                  <LogOut className="w-5 h-5" aria-hidden="true" />
                </button>
              </Tip>
            </div>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <div className={clsx('motion-safe:transition-[padding] motion-safe:duration-200', collapsed ? 'lg:pl-[6.5rem]' : 'lg:pl-[17.5rem]')}>
        {/* No top bar: on a phone, one floating button opens the menu (it slides away while scrolling down). */}
        <button
          className={clsx(
            'lg:hidden fixed top-3 left-3 z-30 inline-flex h-12 w-12 items-center justify-center rounded-full bg-white/80 dark:bg-neutral-900/80 backdrop-blur-xl text-neutral-700 dark:text-neutral-200 shadow-[0_8px_30px_-12px_rgb(15_23_42/0.35)] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 motion-safe:transition-transform motion-safe:duration-200',
            menuButtonHidden && !sidebarOpen && '-translate-y-20'
          )}
          onClick={() => setSidebarOpen(true)}
          aria-label="Open sidebar"
          aria-expanded={sidebarOpen}
        >
          <Menu className="w-6 h-6" aria-hidden="true" />
        </button>

        {/* Page content */}
        <main className="px-4 pb-4 pt-20 sm:px-6 sm:pb-6 lg:p-8" role="main">
          {children}
        </main>
      </div>
    </div>
  )
}

/**
 * The phone menu button gets out of the way once the page is scrolled down (more room for a
 * long conversation, e.g. a call with Ava) and comes back after a short scroll up or at the top.
 */
function useHideOnScrollDown(): boolean {
  const [hidden, setHidden] = useState(false)
  useEffect(() => {
    const BAR = 64
    let last = window.scrollY
    let upBy = 0
    let frame = 0
    const update = () => {
      frame = 0
      const y = window.scrollY
      if (y <= BAR) {
        setHidden(false)
        upBy = 0
      } else if (y > last) {
        setHidden(true)
        upBy = 0
      } else {
        upBy += last - y
        if (upBy > BAR) setHidden(false)
      }
      last = y
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [])
  return hidden
}

function NavLink({ item, pathname, icon, big, count, collapsed, countLabel = 'waiting' }: { item: NavItem; pathname: string; icon: ReactNode; big?: boolean; count?: number; collapsed?: boolean; countLabel?: string }) {
  const isActive = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href + '/'))
  const link = (
    <Link
      href={item.href}
      aria-label={collapsed ? `${item.name}${count ? `, ${count} ${countLabel}` : ''}` : undefined}
      className={clsx(
        'relative flex w-full items-center gap-3 px-4 rounded-2xl font-medium transition-colors',
        big ? 'py-3.5 text-base' : 'py-2.5 text-sm',
        collapsed && 'lg:justify-center lg:px-0',
        isActive
          ? 'bg-white dark:bg-white/10 shadow-[0_6px_20px_-10px_rgb(15_23_42/0.25)] text-primary-700 dark:text-primary-300'
          : 'text-neutral-700 dark:text-neutral-300 hover:bg-white/60 dark:hover:bg-white/5 hover:text-neutral-900 dark:hover:text-neutral-100'
      )}
      aria-current={isActive ? 'page' : undefined}
    >
      {icon}
      <span className={clsx('flex-1 whitespace-nowrap', collapsed && 'lg:hidden')}>{item.name}</span>
      {count ? (
        <span
          className={clsx('min-w-[1.5rem] rounded-full bg-amber-500 px-2 py-0.5 text-center text-xs font-semibold text-white', collapsed && 'lg:absolute lg:-top-1 lg:right-1 lg:min-w-[1.25rem] lg:px-1.5')}
          aria-label={collapsed ? undefined : `${count} ${countLabel}`}
          aria-hidden={collapsed ? true : undefined}
        >{count}</span>
      ) : null}
    </Link>
  )
  return collapsed ? <Tip label={item.name} side="right" wideOnly className="w-full">{link}</Tip> : link
}

/** A round icon-only button in the menu. */
const iconButton = 'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-neutral-600 dark:text-neutral-300 hover:bg-neutral-900/[0.06] hover:text-neutral-900 dark:hover:bg-white/10 dark:hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 transition-colors'

/**
 * A label that appears on hover or keyboard focus (the button or link it wraps carries the same
 * words as its accessible name, so screen readers don't depend on it). Shown only on devices that
 * can hover or when focused, never covering what it labels.
 */
/**
 * A hover/focus label. Drawn on top of the page (a portal, fixed position), so a scrolling menu
 * can't clip it: the folded menu scrolls on short windows and its labels still show beside it.
 */
export function Tip({ label, side, className, wideOnly, children }: { label: string; side: 'right' | 'above' | 'below'; className?: string; wideOnly?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  const show = () => {
    const r = ref.current?.getBoundingClientRect()
    if (!r) return
    if (side === 'right') setAt({ x: r.right + 12, y: r.top + r.height / 2 })
    else if (side === 'above') setAt({ x: r.left + r.width / 2, y: r.top - 8 })
    else setAt({ x: r.left + r.width / 2, y: r.bottom + 8 })
  }
  const hide = () => setAt(null)
  useEffect(() => {
    if (!at) return
    // A label left behind by scrolling would point at the wrong thing.
    window.addEventListener('scroll', hide, true)
    return () => window.removeEventListener('scroll', hide, true)
  }, [at])
  return (
    <span ref={ref} className={clsx('relative inline-flex', className)} onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}>
      {children}
      {at &&
        createPortal(
          <span
            role="tooltip"
            aria-hidden="true"
            style={{ left: at.x, top: at.y }}
            className={clsx(
              'pointer-events-none fixed z-[60] whitespace-nowrap rounded-full bg-neutral-900/90 px-3 py-1.5 text-xs font-medium text-white shadow-lg backdrop-blur-md dark:bg-white/90 dark:text-neutral-900 motion-safe:animate-[tipIn_120ms_ease-out]',
              wideOnly && 'max-lg:hidden',
              side === 'right' && '-translate-y-1/2',
              side === 'above' && '-translate-x-1/2 -translate-y-full',
              side === 'below' && '-translate-x-1/2'
            )}
          >
            {label}
          </span>,
          document.body
        )}
    </span>
  )
}

/** Menu folded to icons (wide screens only), remembered in this browser. */
function useCollapsed(): [boolean, (v: boolean) => void] {
  const [collapsed, setState] = useState(false)
  useEffect(() => {
    try { if (localStorage.getItem('sidebar-collapsed') === '1') setState(true) } catch { /* default: expanded */ }
  }, [])
  const set = (v: boolean) => {
    setState(v)
    try { localStorage.setItem('sidebar-collapsed', v ? '1' : '0') } catch { /* not remembered */ }
  }
  return [collapsed, set]
}

