'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { Check, ChevronLeft, ChevronRight, CreditCard, Mail, Pause, Phone, Play, RotateCcw, Volume2, VolumeX, X } from 'lucide-react'
import { TOUR, type TourSim } from '../../lib/tour-script'

/**
 * The guided tour (lib/tour-script.ts): Ava narrates in her own voice while the dashboard moves
 * from page to page by itself, and acts out what isn't connected yet, marked "Simulated".
 * Started from the Demo guide or with ?tour=1; where it is lives in this tab (sessionStorage),
 * so it survives a refresh. Audio needs a click first (browsers block sound until then).
 */
const KEY = 'guided-tour'
export const START_TOUR_EVENT = 'guided-tour:start'

type Clip = { pcm: string; rate: number } | null

function readState(): { step: number } | null {
  try { return JSON.parse(sessionStorage.getItem(KEY) ?? 'null') } catch { return null }
}
function writeState(state: { step: number } | null) {
  try { if (state) sessionStorage.setItem(KEY, JSON.stringify(state)); else sessionStorage.removeItem(KEY) } catch { /* not kept */ }
}

const wait = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  const t = setTimeout(resolve, ms)
  signal.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('aborted', 'AbortError')) }, { once: true })
})

/** How long reading a line takes, when there is no sound. */
const readingMs = (text: string) => Math.max(2200, text.split(/\s+/).length * 340)

export function TourPlayer() {
  const { data: session } = useSession()
  const router = useRouter()
  const pathname = usePathname()
  const search = useSearchParams()
  const [step, setStep] = useState<number | null>(null)
  const [line, setLine] = useState(0)
  const [started, setStarted] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [muted, setMuted] = useState(false)
  const [finished, setFinished] = useState(false)
  // Between pages: the caption waits for the new page instead of describing the old one.
  const [arriving, setArriving] = useState(false)
  const ctx = useRef<AudioContext | null>(null)
  const source = useRef<AudioBufferSourceNode | null>(null)
  const clips = useRef(new Map<string, Promise<Clip>>())
  const run = useRef<AbortController | null>(null)
  const lineRef = useRef(0)
  const mutedRef = useRef(false)
  const pathRef = useRef(pathname)
  pathRef.current = pathname
  mutedRef.current = muted

  const demo = (session?.user as { tenantSlug?: string } | undefined)?.tenantSlug === 'demo-agency'

  const unlockAudio = () => {
    try {
      if (!ctx.current) {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
        ctx.current = new AC()
      }
      void ctx.current.resume()
    } catch { /* no sound: captions only */ }
  }

  const begin = useCallback((from = 0) => {
    unlockAudio()
    setFinished(false)
    setStep(from)
    setLine(0)
    lineRef.current = 0
    setStarted(true)
    setPlaying(true)
    writeState({ step: from })
  }, [])

  // Started from the Demo guide (a click, so sound can start), with ?tour=1, or carried on after a refresh.
  useEffect(() => {
    const onStart = () => begin(0)
    window.addEventListener(START_TOUR_EVENT, onStart)
    return () => window.removeEventListener(START_TOUR_EVENT, onStart)
  }, [begin])
  // Once, when the dashboard first loads: moving between pages must not ask again (it reset the
  // tour to "Carry on?" on every page it visited).
  const checked = useRef(false)
  useEffect(() => {
    if (!demo || checked.current) return
    checked.current = true
    if (search.get('tour') === '1') { setStep(0); setStarted(false); return }
    const saved = readState()
    if (saved && typeof saved.step === 'number' && TOUR[saved.step]) { setStep(saved.step); setStarted(false) }
  }, [demo, search])

  useEffect(() => {
    document.body.dataset.tour = step !== null ? 'on' : ''
    return () => { document.body.dataset.tour = '' }
  }, [step])

  const clip = (s: number, l: number): Promise<Clip> => {
    const key = `${s}:${l}`
    let p = clips.current.get(key)
    if (!p) {
      p = fetch(`/api/tour/speech?step=${s}&line=${l}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((b) => (b?.pcm ? { pcm: b.pcm as string, rate: Number(b.rate) || 24000 } : null))
        .catch(() => null)
      clips.current.set(key, p)
    }
    return p
  }

  const stopSound = () => {
    try { source.current?.stop() } catch { /* already stopped */ }
    source.current = null
    setSpeaking(false)
  }

  const play = (c: NonNullable<Clip>, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
    const context = ctx.current
    if (!context) return resolve()
    const bytes = Uint8Array.from(atob(c.pcm), (ch) => ch.charCodeAt(0))
    const samples = new Int16Array(bytes.buffer, 0, Math.floor(bytes.length / 2))
    if (!samples.length) return resolve()
    const buffer = context.createBuffer(1, samples.length, c.rate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < samples.length; i++) data[i] = samples[i] / 32768
    const node = context.createBufferSource()
    node.buffer = buffer
    node.connect(context.destination)
    node.onended = () => { if (source.current === node) { source.current = null; setSpeaking(false) } resolve() }
    signal.addEventListener('abort', () => { try { node.stop() } catch { /* done */ } reject(new DOMException('aborted', 'AbortError')) }, { once: true })
    source.current = node
    setSpeaking(true)
    node.start()
  })

  // The tour itself: go to the step's page, point at its spot, say each line, move on.
  useEffect(() => {
    if (step === null || !started || !playing || finished) return
    const controller = new AbortController()
    run.current = controller
    const { signal } = controller
    const current = TOUR[step]
    void (async () => {
      try {
        current.lines.forEach((_, i) => void clip(step, i))
        if (TOUR[step + 1]) TOUR[step + 1].lines.forEach((_, i) => void clip(step + 1, i))
        if (pathRef.current !== current.href) {
          setArriving(true)
          router.push(current.href)
          for (let i = 0; i < 50 && pathRef.current !== current.href; i++) await wait(100, signal)
          await wait(700, signal)
        } else if (lineRef.current === 0) {
          await wait(400, signal)
        }
        setArriving(false)
        spotlight(current.spot)
        for (let i = lineRef.current; i < current.lines.length; i++) {
          lineRef.current = i
          setLine(i)
          const c = mutedRef.current ? null : await clip(step, i)
          if (signal.aborted) return
          if (c && ctx.current) await play(c, signal)
          else await wait(readingMs(current.lines[i].text), signal)
          await wait(current.lines[i].voice === 'caller' || current.lines[i + 1]?.voice === 'caller' ? 350 : 650, signal)
        }
        await wait(900, signal)
        if (step + 1 < TOUR.length) {
          lineRef.current = 0
          setLine(0)
          setStep(step + 1)
          writeState({ step: step + 1 })
        } else {
          setFinished(true)
          setPlaying(false)
        }
      } catch { /* paused, skipped or closed */ }
    })()
    return () => { controller.abort(); stopSound(); setArriving(false) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, started, playing, finished])

  const goTo = (next: number) => {
    run.current?.abort()
    stopSound()
    lineRef.current = 0
    setLine(0)
    setFinished(false)
    setStep(next)
    writeState({ step: next })
  }
  const close = () => {
    run.current?.abort()
    stopSound()
    setStep(null)
    setStarted(false)
    setPlaying(false)
    writeState(null)
    spotlight(undefined)
    if (search.get('tour') === '1') router.replace(pathname)
  }

  if (!demo || step === null) return null
  const current = TOUR[step]
  const said = current.lines[line]

  if (!started) {
    return (
      <div className="fixed inset-0 z-[70] flex items-center justify-center bg-neutral-950/50 backdrop-blur-sm p-4" role="dialog" aria-modal="true" aria-labelledby="tour-start-title">
        <div className="w-full max-w-md rounded-[1.75rem] bg-white dark:bg-neutral-900 p-7 text-center shadow-2xl">
          <Orb speaking={false} size="lg" />
          <h2 id="tour-start-title" className="mt-5 text-2xl font-bold text-neutral-900 dark:text-neutral-50">{step === 0 ? 'A guided tour with Ava' : 'Carry on the tour?'}</h2>
          <p className="mt-2 text-neutral-600 dark:text-neutral-400">About five minutes, with sound. Ava shows you what the AI team does, and acts out the parts that aren&apos;t connected yet.</p>
          <div className="mt-6 flex flex-col gap-2">
            <button onClick={() => begin(step)} className="min-h-[48px] rounded-full bg-primary-600 px-6 font-medium text-white hover:bg-primary-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 inline-flex items-center justify-center gap-2"><Play className="w-5 h-5" aria-hidden="true" />{step === 0 ? 'Start the tour' : 'Carry on'}</button>
            {step !== 0 && <button onClick={() => begin(0)} className="min-h-[44px] rounded-full px-6 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/10">Start from the beginning</button>}
            <button onClick={close} className="min-h-[44px] rounded-full px-6 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-white/10">Not now</button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <>
      {current.sim && <SimLayer sim={current.sim} line={line} onReplay={() => begin(0)} onClose={close} />}
      <div role="region" aria-label="Guided tour" className="fixed bottom-3 left-1/2 z-[70] w-[min(46rem,calc(100vw-1.5rem))] -translate-x-1/2 rounded-[1.75rem] bg-white/90 dark:bg-neutral-900/90 backdrop-blur-xl p-4 sm:p-5 shadow-[0_20px_60px_-15px_rgb(15_23_42/0.45)]">
        <div className="flex items-start gap-3 sm:gap-4">
          <Orb speaking={speaking && said?.voice === 'ava'} />
          <div className="min-w-0 flex-1">
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              <span className="font-medium text-neutral-700 dark:text-neutral-200">{current.title}</span> · {step + 1} of {TOUR.length}
            </p>
            <p className="mt-1 text-[15px] sm:text-base leading-snug text-neutral-900 dark:text-neutral-50" aria-live="polite">
              {said?.voice === 'caller' && <span className="mr-1.5 inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-500/20 px-2 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-200"><Phone className="w-3 h-3" aria-hidden="true" />Caller</span>}
              {finished ? 'That’s the tour. Start again, or have a look around yourself.' : arriving ? <span className="text-neutral-400">…</span> : said?.text}
            </p>
          </div>
        </div>
        <div className="mt-3 h-1 rounded-full bg-neutral-200/80 dark:bg-white/10 overflow-hidden" aria-hidden="true">
          <div className="h-full rounded-full bg-primary-600 transition-[width] duration-500" style={{ width: `${((step + (finished ? 1 : line / Math.max(1, current.lines.length))) / TOUR.length) * 100}%` }} />
        </div>
        <div className="mt-2 flex items-center justify-between gap-1">
          <div className="flex items-center gap-1">
            <Ctl label="Back" onClick={() => goTo(Math.max(0, step - 1))} disabled={step === 0}><ChevronLeft className="w-5 h-5" /></Ctl>
            {finished
              ? <Ctl label="Start again" onClick={() => begin(0)}><RotateCcw className="w-5 h-5" /></Ctl>
              : <Ctl label={playing ? 'Pause' : 'Play'} onClick={() => { if (playing) { run.current?.abort(); stopSound(); setPlaying(false) } else { unlockAudio(); setPlaying(true) } }} primary>{playing ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}</Ctl>}
            <Ctl label="Next" onClick={() => goTo(Math.min(TOUR.length - 1, step + 1))} disabled={step === TOUR.length - 1}><ChevronRight className="w-5 h-5" /></Ctl>
          </div>
          <div className="flex items-center gap-1">
            <Ctl label={muted ? 'Sound on' : 'Sound off'} onClick={() => { if (!muted) stopSound(); setMuted(!muted) }}>{muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}</Ctl>
            <Ctl label="Close the tour" onClick={close}><X className="w-5 h-5" /></Ctl>
          </div>
        </div>
      </div>
    </>
  )
}

/** Points at a heading or button on the page, when it's there. */
function spotlight(text: string | undefined, tries = 12) {
  document.querySelectorAll('.tour-spot').forEach((e) => e.classList.remove('tour-spot'))
  if (!text) return
  const main = document.querySelector('main') ?? document.body
  const found = Array.from(main.querySelectorAll<HTMLElement>('h1,h2,h3,button,a,[role=button]')).find((e) => e.textContent?.trim().includes(text))
  // Pages load their data after they appear: look again for a couple of seconds.
  if (!found) { if (tries > 0) setTimeout(() => spotlight(text, tries - 1), 250); return }
  found.classList.add('tour-spot')
  found.scrollIntoView({ block: 'center', behavior: 'smooth' })
}

function Ctl({ label, onClick, children, disabled, primary }: { label: string; onClick: () => void; children: React.ReactNode; disabled?: boolean; primary?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} aria-label={label} title={label}
      className={`flex h-11 w-11 items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:opacity-30 ${primary ? 'bg-primary-600 text-white hover:bg-primary-700' : 'text-neutral-700 dark:text-neutral-200 hover:bg-neutral-900/[0.06] dark:hover:bg-white/10'}`}>
      {children}
    </button>
  )
}

function Orb({ speaking, size = 'md' }: { speaking: boolean; size?: 'md' | 'lg' }) {
  const box = size === 'lg' ? 'h-20 w-20 mx-auto' : 'h-11 w-11 shrink-0'
  return (
    <div className={`relative ${box}`} aria-hidden="true">
      <div className={`absolute inset-0 rounded-full bg-gradient-to-br from-sky-400 to-primary-700 ${speaking ? 'motion-safe:animate-pulse' : ''}`} />
      {speaking && <div className="absolute -inset-1.5 rounded-full border-2 border-sky-400/60 motion-safe:animate-ping" />}
      <div className="absolute inset-[22%] rounded-full bg-white/25" />
    </div>
  )
}

function Simulated({ children }: { children: React.ReactNode }) {
  return <p className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 dark:bg-amber-500/20 px-3 py-1 text-xs font-medium text-amber-900 dark:text-amber-100">Simulated · {children}</p>
}

/** Acted-out scenes, shown over the page above the caption. */
function SimLayer({ sim, line, onReplay, onClose }: { sim: TourSim; line: number; onReplay: () => void; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[65] flex items-start sm:items-center justify-center overflow-y-auto bg-neutral-950/45 backdrop-blur-[2px] px-3 pt-6 pb-48 sm:pb-40">
      <div className="w-full max-w-lg motion-safe:animate-[tipIn_200ms_ease-out]">
        {sim === 'intro' && <Intro />}
        {sim === 'phone' && <PhoneCall line={line} />}
        {sim === 'inbox' && <Inbox line={line} />}
        {sim === 'checkout' && <Checkout line={line} />}
        {sim === 'outro' && <Outro onReplay={onReplay} onClose={onClose} />}
      </div>
    </div>
  )
}

const card = 'rounded-[1.75rem] bg-white dark:bg-neutral-900 p-6 shadow-2xl'

const TEAM = [
  ['Ava', 'Receptionist'], ['Riley', 'Appointments'], ['Sarah', 'Patient care'], ['Iris', 'Inbox'],
  ['Casey', 'Patient contacts'], ['Penny', 'Accounts'], ['Jordan', 'Website enquiries'], ['Morgan', 'Practice manager'],
]

function Intro() {
  return (
    <div className={`${card} text-center`}>
      <Orb speaking size="lg" />
      <h2 className="mt-4 text-2xl font-bold text-neutral-900 dark:text-neutral-50">Demo Family Dental&apos;s AI team</h2>
      <p className="mt-1 text-sm text-neutral-500">A made-up clinic, with real AI staff</p>
      <ul className="mt-5 grid grid-cols-2 gap-2 text-left">
        {TEAM.map(([name, role]) => (
          <li key={name} className="rounded-2xl bg-neutral-50 dark:bg-white/5 px-3 py-2">
            <p className="font-medium text-neutral-900 dark:text-neutral-100">{name}</p>
            <p className="text-xs text-neutral-500">{role}</p>
          </li>
        ))}
      </ul>
    </div>
  )
}

const CALL: Array<[number, 'caller' | 'ava', string]> = [
  [1, 'caller', 'Hi, I’ve cracked a tooth. It’s not too painful, but I’d like someone to have a look at it.'],
  [2, 'ava', 'Oh, I’m sorry to hear that. I’m Ava, the clinic’s AI receptionist. Can I get your name?'],
  [3, 'caller', 'Yeah, it’s Tom.'],
  [4, 'ava', 'Thanks, Tom. We keep emergency times free every day. I’ve got today at two, or tomorrow at nine thirty. Which suits you?'],
  [5, 'caller', 'Today at two would be great.'],
  [6, 'ava', 'Lovely, Tom. I’ve passed that on, and the team will call you to confirm today at two. Bye for now!'],
]

function PhoneCall({ line }: { line: number }) {
  const shown = CALL.filter(([at]) => line >= at)
  const ended = line >= 7
  return (
    <div className={card}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className={`flex h-11 w-11 items-center justify-center rounded-full ${ended ? 'bg-neutral-200 dark:bg-white/10 text-neutral-500' : 'bg-green-600 text-white'}`}><Phone className="w-5 h-5" aria-hidden="true" /></span>
          <div>
            <p className="font-semibold text-neutral-900 dark:text-neutral-50">{ended ? 'Call ended' : line >= 1 ? 'On a call' : 'Incoming call'}</p>
            <p className="text-sm text-neutral-500">Demo Family Dental · 7:42 pm, after hours</p>
          </div>
        </div>
      </div>
      <div className="mt-4 space-y-2 max-h-[38vh] overflow-y-auto">
        {shown.map(([at, who, text]) => (
          <p key={at} className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm ${who === 'ava' ? 'bg-primary-50 dark:bg-primary-900/30 text-primary-900 dark:text-primary-100' : 'ml-auto bg-neutral-100 dark:bg-white/10 text-neutral-800 dark:text-neutral-100'}`}>
            <span className="block text-[11px] font-medium opacity-70">{who === 'ava' ? 'Ava' : 'Tom'}</span>{text}
          </p>
        ))}
      </div>
      {ended && (
        <div className="mt-4 rounded-2xl bg-green-50 dark:bg-green-900/20 p-3 text-sm text-green-900 dark:text-green-100 flex gap-2">
          <Check className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>Passed to Riley: Tom, cracked tooth, wants today at 2:00 pm. Waiting for the team to confirm.</span>
        </div>
      )}
      <div className="mt-4"><Simulated>the clinic&apos;s phone line isn&apos;t connected yet</Simulated></div>
    </div>
  )
}

const MAIL = [
  { from: 'Priya Shah', subject: 'Check-ups for our family of four', when: 'Just now', fresh: true },
  { from: 'Dental Supplies Co', subject: 'Your order has shipped', when: '9:14 am' },
  { from: 'J. Nguyen', subject: 'Re: Thursday appointment', when: 'Yesterday' },
]
const FLOW = [
  { at: 1, who: 'Iris', did: 'Sorted it: new patients, a family of four' },
  { at: 1, who: 'Sarah', did: 'Reply written and the family added to the records, waiting for a yes' },
  { at: 1, who: 'Riley', did: 'Found four times together: Thursday from 3:30 pm' },
]

function Inbox({ line }: { line: number }) {
  return (
    <div className={card}>
      <p className="flex items-center gap-2 font-semibold text-neutral-900 dark:text-neutral-50"><Mail className="w-5 h-5 text-primary-600" aria-hidden="true" />The clinic&apos;s inbox</p>
      <ul className="mt-3 divide-y divide-neutral-100 dark:divide-white/10">
        {MAIL.map((m) => (
          <li key={m.subject} className={`flex items-center justify-between gap-3 py-2.5 ${m.fresh ? 'font-medium' : 'text-neutral-500'}`}>
            <span className="min-w-0"><span className="block text-sm text-neutral-900 dark:text-neutral-100 truncate">{m.from}</span><span className="block text-sm truncate">{m.subject}</span></span>
            <span className={`shrink-0 text-xs ${m.fresh ? 'rounded-full bg-primary-600 text-white px-2 py-0.5' : ''}`}>{m.when}</span>
          </li>
        ))}
      </ul>
      <ol className="mt-3 space-y-2">
        {FLOW.filter((f) => line >= f.at).map((f, i) => (
          <li key={f.who} className="flex gap-3 rounded-2xl bg-neutral-50 dark:bg-white/5 p-3 motion-safe:animate-[tipIn_300ms_ease-out]" style={{ animationDelay: `${i * 400}ms`, animationFillMode: 'backwards' }}>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-600 text-xs font-semibold text-white">{f.who[0]}</span>
            <span className="text-sm"><b className="text-neutral-900 dark:text-neutral-100">{f.who}</b> <span className="text-neutral-600 dark:text-neutral-300">{f.did}</span></span>
          </li>
        ))}
      </ol>
      <div className="mt-4"><Simulated>the clinic&apos;s real inbox isn&apos;t connected in this demo</Simulated></div>
    </div>
  )
}

const PLANS = [['Starter', '$299', 'Up to 5 AI staff'], ['Growth', '$799', 'Up to 20 AI staff'], ['Enterprise', '$2,499', 'No limit']]

function Checkout({ line }: { line: number }) {
  const paid = line >= 1
  return (
    <div className={card}>
      <p className="flex items-center gap-2 font-semibold text-neutral-900 dark:text-neutral-50"><CreditCard className="w-5 h-5 text-primary-600" aria-hidden="true" />Change plan</p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {PLANS.map(([name, price, what]) => (
          <div key={name} className={`rounded-2xl p-3 text-center ${name === 'Growth' ? 'bg-primary-600 text-white' : 'bg-neutral-50 dark:bg-white/5 text-neutral-800 dark:text-neutral-200'}`}>
            <p className="text-sm font-medium">{name}</p>
            <p className="text-lg font-bold">{price}</p>
            <p className="text-[11px] opacity-80">{what}</p>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-neutral-500 text-center">Australian dollars a month</p>
      <div className="mt-4 rounded-2xl border border-neutral-200 dark:border-white/10 p-3 text-sm">
        <p className="text-neutral-500 text-xs">Card</p>
        <p className="font-mono text-neutral-900 dark:text-neutral-100">4242 4242 4242 4242 · 12/29</p>
      </div>
      <div className={`mt-4 min-h-[48px] rounded-full flex items-center justify-center gap-2 font-medium ${paid ? 'bg-green-600 text-white' : 'bg-primary-600 text-white'}`}>
        {paid ? <><Check className="w-5 h-5" aria-hidden="true" />Growth plan is on</> : 'Pay $799 a month'}
      </div>
      <div className="mt-4"><Simulated>card payments aren&apos;t connected yet, and no card is charged</Simulated></div>
    </div>
  )
}

function Outro({ onReplay, onClose }: { onReplay: () => void; onClose: () => void }) {
  return (
    <div className={`${card} text-center`}>
      <Orb speaking={false} size="lg" />
      <h2 className="mt-4 text-2xl font-bold text-neutral-900 dark:text-neutral-50">Thanks for watching</h2>
      <p className="mt-2 text-neutral-600 dark:text-neutral-400">Try it with your own business: 14 days free, no card needed.</p>
      <div className="mt-5 flex flex-col gap-2">
        <Link href="/auth/signup" className="min-h-[48px] rounded-full bg-primary-600 px-6 font-medium text-white hover:bg-primary-700 inline-flex items-center justify-center">Start a free trial</Link>
        <button onClick={onReplay} className="min-h-[44px] rounded-full px-6 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/10 inline-flex items-center justify-center gap-2"><RotateCcw className="w-4 h-4" aria-hidden="true" />Watch again</button>
        <button onClick={onClose} className="min-h-[44px] rounded-full px-6 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-white/10">Look around yourself</button>
      </div>
    </div>
  )
}
