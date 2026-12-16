import { NextRequest, NextResponse } from 'next/server'
import { THEME_SCRIPT } from './app/theme-script'
import { clientAddress, hit } from './lib/rate-limit'

/**
 * Optional site-wide password for public demo deployments (docs/DEPLOY.md). The demo logins
 * are public in this repo and the app runs on real API keys, so a demo on the open internet
 * sits behind a site password: set SITE_PASSWORD (and optionally SITE_USERNAME, default
 * "demo", used only by HTTP Basic auth). Unset = no site password (local development).
 *
 * Visitors get a normal page (/site-access) asking for the password, which sets a signed,
 * httpOnly cookie for 30 days. It used to be only the browser's Basic-auth pop-up, which
 * some browsers never show (Copilot in Edge on a managed work PC showed "Password required"
 * and nothing else, 3 Dec 2026). Basic auth is still accepted, for scripts and `curl -u`.
 *
 * /api/health stays open for uptime checks; it reveals only up/down.
 */
const OPEN_PATHS = ['/api/health']
const ACCESS_PATH = '/site-access'
const COOKIE = 'site_access'
const COOKIE_MAX_AGE = 30 * 24 * 60 * 60

function safeEqual(a: string, b: string): boolean {
  // Constant-time comparison (the Edge runtime has no crypto.timingSafeEqual).
  let diff = a.length ^ b.length
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0)
  return diff === 0
}

/** The cookie's value: an HMAC of a fixed label keyed by the password, so changing the password signs everyone out. */
async function accessToken(password: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('site-access:v1'))
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('')
}

function basicAuthOk(request: NextRequest, username: string, password: string): boolean {
  const header = request.headers.get('authorization') ?? ''
  if (!header.startsWith('Basic ')) return false
  try {
    const decoded = atob(header.slice(6))
    const split = decoded.indexOf(':')
    return split > -1 && safeEqual(decoded.slice(0, split), username) && safeEqual(decoded.slice(split + 1), password)
  } catch {
    return false
  }
}

/** Only same-site paths: "/dashboard" yes, "//evil.com" or "https://…" no. */
function safeNext(value: string | null | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\') || value.startsWith(ACCESS_PATH)) return '/'
  return value
}

/**
 * An absolute URL on the address the visitor used. Behind the proxy, request.url can be
 * http://<container>; the proxy's x-forwarded-* headers have the public host and scheme.
 * (Next.js middleware rejects relative Location headers.)
 */
function publicUrl(request: NextRequest, path: string): string {
  const proto = (request.headers.get('x-forwarded-proto') ?? request.nextUrl.protocol.replace(':', '')).split(',')[0].trim()
  const host = (request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? request.nextUrl.host).split(',')[0].trim()
  return `${proto}://${host}${path}`
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

function accessPage(next: string, wrong: boolean): NextResponse {
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>AI Workforce demo</title>
<style>
  :root { color-scheme: light; --bg:#f6f7fb; --card:rgba(255,255,255,.78); --ink:#111827; --muted:#6b7280; --field:#fff; --edge:rgba(15,23,42,.10); --accent:#0284c7; --accent-ink:#fff; --err:#b91c1c; --shadow:0 1px 2px rgba(15,23,42,.04),0 10px 30px -12px rgba(15,23,42,.18); }
  :root.dark { color-scheme: dark; --bg:#0b0d12; --card:rgba(30,32,40,.62); --ink:#f3f4f6; --muted:#9ca3af; --field:rgba(255,255,255,.06); --edge:rgba(255,255,255,.14); --accent:#0ea5e9; --err:#f87171; --shadow:0 1px 2px rgba(0,0,0,.3),0 12px 32px -12px rgba(0,0,0,.55); }
  * { box-sizing: border-box; }
  body { margin:0; min-height:100vh; display:grid; place-items:center; padding:16px; color:var(--ink); font:16px/1.5 Inter, system-ui, -apple-system, "Segoe UI", sans-serif;
    background: radial-gradient(60rem 40rem at 10% -10%, rgba(14,165,233,.14), transparent 60%), radial-gradient(50rem 36rem at 100% 0%, rgba(244,114,182,.10), transparent 60%), radial-gradient(60rem 40rem at 50% 110%, rgba(45,212,191,.10), transparent 60%), var(--bg); background-attachment: fixed; }
  main { width:100%; max-width:400px; background:var(--card); -webkit-backdrop-filter:blur(18px) saturate(1.4); backdrop-filter:blur(18px) saturate(1.4); border-radius:28px; padding:32px; box-shadow:var(--shadow); }
  h1 { font-size:22px; margin:0 0 4px; } p { margin:0 0 20px; color:var(--muted); font-size:15px; }
  label { display:block; font-size:14px; font-weight:600; margin-bottom:6px; }
  input { width:100%; padding:12px 16px; font:inherit; color:inherit; background:var(--field); border:1px solid var(--edge); border-radius:18px; }
  input:focus { outline:2px solid var(--accent); outline-offset:1px; }
  button[type=submit] { width:100%; margin-top:16px; padding:12px 16px; font:inherit; font-weight:600; color:var(--accent-ink); background:var(--accent); border:0; border-radius:999px; cursor:pointer; }
  .theme { position:fixed; top:16px; right:16px; width:40px; height:40px; border:0; border-radius:999px; background:var(--card); color:var(--ink); box-shadow:var(--shadow); cursor:pointer; font-size:18px; line-height:40px; }
  .err { color:var(--err); font-size:14px; margin:10px 0 0; }
</style>
<script>${THEME_SCRIPT}</script>
</head>
<body>
<button class="theme" type="button" aria-label="Switch between light and dark" title="Light or dark" onclick="var d=!document.documentElement.classList.contains('dark');document.documentElement.classList.toggle('dark',d);document.documentElement.style.colorScheme=d?'dark':'light';try{localStorage.setItem('theme',d?'dark':'light')}catch(e){}">&#9680;</button>
<main>
  <h1>AI Workforce demo</h1>
  <p>This demo is private. Enter the password you were given.</p>
  <form method="post" action="${ACCESS_PATH}">
    <input type="hidden" name="next" value="${escapeHtml(next)}">
    <label for="password">Password</label>
    <input id="password" name="password" type="password" autocomplete="current-password" required autofocus>
    ${wrong ? '<p class="err" role="alert">That password isn\'t right. Try again.</p>' : ''}
    <button type="submit">Continue</button>
  </form>
</main></body></html>`
  return new NextResponse(html, {
    status: wrong ? 401 : 200,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY' },
  })
}

/** Sign-in attempts per address (password guessing), and changes per person per minute (a stuck script or misuse). */
const SIGN_IN_ATTEMPTS = { limit: 30, windowMs: 15 * 60_000 }
const CHANGES_PER_MINUTE = 120

function tooMany(retryAfter: number, message: string): NextResponse {
  return NextResponse.json({ error: message }, { status: 429, headers: { 'retry-after': String(retryAfter) } })
}

export async function middleware(request: NextRequest) {
  const password = process.env.SITE_PASSWORD
  const { pathname, search } = request.nextUrl

  // Rate limits, before anything else (they apply whether or not the site has a password).
  if (request.method === 'POST' && (pathname === '/api/auth/callback/credentials' || pathname === ACCESS_PATH)) {
    const limited = hit(`signin:${pathname}:${clientAddress(request.headers)}`, SIGN_IN_ATTEMPTS.limit, SIGN_IN_ATTEMPTS.windowMs)
    if (!limited.ok) {
      if (pathname === ACCESS_PATH) return new NextResponse('Too many attempts. Try again in a few minutes.', { status: 429, headers: { 'retry-after': String(limited.retryAfter) } })
      return tooMany(limited.retryAfter, 'Too many sign-in attempts. Try again in a few minutes.')
    }
  } else if (pathname.startsWith('/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
    // Per signed-in person (their session cookie), else per address.
    const who = request.cookies.get('__Secure-next-auth.session-token')?.value ?? request.cookies.get('next-auth.session-token')?.value ?? clientAddress(request.headers)
    const limited = hit(`changes:${who.slice(-32)}`, CHANGES_PER_MINUTE, 60_000)
    if (!limited.ok) return tooMany(limited.retryAfter, 'That’s a lot of changes in a short time. Wait a minute and try again.')
  }
  if (!password || OPEN_PATHS.includes(pathname)) return NextResponse.next()

  const token = await accessToken(password)

  if (pathname === ACCESS_PATH) {
    if (request.method === 'POST') {
      const form = await request.formData().catch(() => null)
      const given = String(form?.get('password') ?? '')
      const next = safeNext(String(form?.get('next') ?? '/'))
      if (!safeEqual(given, password)) {
        await new Promise((r) => setTimeout(r, 750)) // slows down guessing
        return accessPage(next, true)
      }
      const res = NextResponse.redirect(publicUrl(request, next), 303)
      const https = (request.headers.get('x-forwarded-proto') ?? request.nextUrl.protocol).startsWith('https')
      res.cookies.set(COOKIE, token, { httpOnly: true, secure: https, sameSite: 'lax', path: '/', maxAge: COOKIE_MAX_AGE })
      return res
    }
    return accessPage(safeNext(request.nextUrl.searchParams.get('next')), false)
  }

  const cookie = request.cookies.get(COOKIE)?.value
  if ((cookie && safeEqual(cookie, token)) || basicAuthOk(request, process.env.SITE_USERNAME || 'demo', password)) {
    return NextResponse.next()
  }

  // Pages go to the password page; anything else (API calls, files) gets a plain 401 with no
  // Basic-auth challenge, so no browser pops up its own dialog.
  const wantsPage = request.method === 'GET' && (request.headers.get('accept') ?? '').includes('text/html')
  if (wantsPage) {
    return NextResponse.redirect(publicUrl(request, `${ACCESS_PATH}?next=${encodeURIComponent(pathname + search)}`), 303)
  }
  return NextResponse.json({ error: 'Site password required' }, { status: 401 })
}

export const config = {
  // Everything except Next's static assets and the icons (browsers fetch favicons without credentials).
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png).*)'],
}
