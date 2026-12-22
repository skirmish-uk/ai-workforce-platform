'use client'

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'

/**
 * Simple or advanced view. Simple (the default) shows what a person running the business needs:
 * talk to the team, decide what's waiting, keep the information up to date. Advanced adds the
 * technical detail (models, versions, playbooks, test results, costs, every settings page).
 * Remembered in this browser only.
 */
const KEY = 'dashboard-view'
const ViewModeContext = createContext<{ advanced: boolean; setAdvanced: (on: boolean) => void }>({ advanced: false, setAdvanced: () => undefined })

export function ViewModeProvider({ children }: { children: ReactNode }) {
  const [advanced, setAdvancedState] = useState(false)
  useEffect(() => {
    try {
      if (localStorage.getItem(KEY) === 'advanced') setAdvancedState(true)
    } catch { /* storage blocked: stay simple */ }
  }, [])
  const setAdvanced = useCallback((on: boolean) => {
    setAdvancedState(on)
    try { localStorage.setItem(KEY, on ? 'advanced' : 'simple') } catch { /* not remembered */ }
  }, [])
  return <ViewModeContext.Provider value={{ advanced, setAdvanced }}>{children}</ViewModeContext.Provider>
}

export function useViewMode() {
  return useContext(ViewModeContext)
}

/** Shown only in the advanced view. */
export function AdvancedOnly({ children }: { children: ReactNode }) {
  return useViewMode().advanced ? <>{children}</> : null
}

/** Shown only in the simple view. */
export function SimpleOnly({ children }: { children: ReactNode }) {
  return useViewMode().advanced ? null : <>{children}</>
}
