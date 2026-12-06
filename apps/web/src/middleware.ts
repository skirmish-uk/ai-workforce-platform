import { NextRequest, NextResponse } from 'next/server'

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
  :root { color-scheme: light dark; --bg:#f5f5f7; --card:#fff; --ink:#111827; --muted:#6b7280; --line:#d1d5db; --accent:#4f46e5; --err:#b91c1c; }
  @media (prefers-color-scheme: dark) { :root { --bg:#0b0d12; --card:#151923; --ink:#f3f4f6; --muted:#9ca3af; --line:#2d3343; --accent:#818cf8; --err:#f87171; } }
  * { box-sizing: border-box; }
  body { margin:0; min-height:100vh; display:grid; place-items:center; padding:16px; background:var(--bg); color:var(--ink); font:16px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { width:100%; max-width:380px; background:var(--card); border:1px solid var(--line); border-radius:14px; padding:28px; }
  h1 { font-size:20px; margin:0 0 4px; } p { margin:0 0 20px; color:var(--muted); font-size:14px; }
  label { display:block; font-size:14px; font-weight:600; margin-bottom:6px; }
  input { width:100%; padding:10px 12px; font:inherit; color:inherit; background:transparent; border:1px solid var(--line); border-radius:8px; }
  input:focus { outline:2px solid var(--accent); outline-offset:1px; }
  button { width:100%; margin-top:16px; padding:10px 12px; font:inherit; font-weight:600; color:#fff; background:var(--accent); border:0; border-radius:8px; cursor:pointer; }
  .err { color:var(--err); font-size:14px; margin:10px 0 0; }
</style></head>
<body><main>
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

export async function middleware(request: NextRequest) {
  const password = process.env.SITE_PASSWORD
  const { pathname, search } = request.nextUrl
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
