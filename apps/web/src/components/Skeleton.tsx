import clsx from 'clsx'
import type { ReactNode } from 'react'

/** A grey placeholder shaped like the content that is loading. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={clsx('rounded-xl bg-neutral-200/70 dark:bg-white/10 motion-safe:animate-pulse', className)} />
}

/** Wraps a page's placeholders so screen readers hear "Loading" once, not every shape. */
export function Loading({ label = 'Loading', children, className }: { label?: string; children: ReactNode; className?: string }) {
  return (
    <div role="status" aria-live="polite" className={className}>
      <span className="sr-only">{label}…</span>
      {children}
    </div>
  )
}

/** A card-shaped placeholder: a round picture, two lines, and a row of buttons. */
export function CardSkeleton() {
  return (
    <div className="rounded-[1.75rem] bg-white/60 dark:bg-white/5 p-5 space-y-4">
      <div className="flex items-center gap-4">
        <Skeleton className="h-14 w-14 rounded-full" />
        <div className="space-y-2 flex-1">
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-4 w-32" />
        </div>
      </div>
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-4/5" />
      <div className="flex gap-3 pt-2">
        <Skeleton className="h-12 flex-1 rounded-full" />
        <Skeleton className="h-12 flex-1 rounded-full" />
      </div>
    </div>
  )
}
