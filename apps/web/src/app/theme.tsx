'use client'

import { useEffect, useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import clsx from 'clsx'

import { THEME_KEY as KEY } from './theme-script'

function apply(dark: boolean) {
  const root = document.documentElement
  root.classList.toggle('dark', dark)
  root.style.colorScheme = dark ? 'dark' : 'light'
}

/** Whether dark mode is on, and a function to flip it (remembered in this browser). */
export function useTheme(): { dark: boolean | null; toggle: () => void } {
  const [dark, setDark] = useState<boolean | null>(null)
  useEffect(() => {
    setDark(document.documentElement.classList.contains('dark'))
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const follow = (e: MediaQueryListEvent) => {
      let saved: string | null = null
      try { saved = localStorage.getItem(KEY) } catch { /* no storage */ }
      if (!saved) { apply(e.matches); setDark(e.matches) }
    }
    media.addEventListener('change', follow)
    return () => media.removeEventListener('change', follow)
  }, [])
  const toggle = () => {
    const next = !document.documentElement.classList.contains('dark')
    apply(next)
    setDark(next)
    try { localStorage.setItem(KEY, next ? 'dark' : 'light') } catch { /* not remembered */ }
  }
  return { dark, toggle }
}

/** Light/dark button (an icon: the moon switches to dark, the sun back to light). Until someone uses it, the app follows the device. */
export function ThemeToggle({ className }: { className?: string }) {
  const { dark, toggle } = useTheme()
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode'
  return (
    <button
      aria-label={label}
      aria-pressed={dark === true}
      onClick={toggle}
      className={clsx('inline-flex h-10 w-10 items-center justify-center rounded-full text-neutral-600 dark:text-neutral-300 hover:bg-neutral-900/[0.06] hover:text-neutral-900 dark:hover:bg-white/10 dark:hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 transition-colors', className)}
    >
      {dark ? <Sun className="w-5 h-5" aria-hidden="true" /> : <Moon className="w-5 h-5" aria-hidden="true" />}
    </button>
  )
}
