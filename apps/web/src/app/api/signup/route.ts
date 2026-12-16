import { NextRequest, NextResponse } from 'next/server'
import { ZodError } from 'zod'
import { clientAddress, hit } from '../../../lib/rate-limit'
import { SignupError, signUpBusiness, signupSchema, signupsOpen, TRIAL_DAYS } from '../../../lib/signup'

/** Sign-ups per address: enough for a family or an office sharing one connection. */
const PER_ADDRESS = { limit: 5, windowMs: 60 * 60_000 }
/** Across the whole site, so a run of scripted sign-ups can't fill the database. */
const SITE_WIDE = { limit: 50, windowMs: 60 * 60_000 }

export async function GET() {
  return NextResponse.json({ open: signupsOpen(), trialDays: TRIAL_DAYS })
}

export async function POST(request: NextRequest) {
  if (!signupsOpen()) {
    return NextResponse.json({ error: 'New sign-ups are closed at the moment. Get in touch and we’ll set you up.' }, { status: 403 })
  }

  const ip = clientAddress(request.headers)
  const mine = hit(`signup:${ip}`, PER_ADDRESS.limit, PER_ADDRESS.windowMs)
  const all = hit('signup:all', SITE_WIDE.limit, SITE_WIDE.windowMs)
  if (!mine.ok || !all.ok) {
    return NextResponse.json(
      { error: 'Too many new accounts from here just now. Try again in an hour.' },
      { status: 429, headers: { 'retry-after': String(Math.max(mine.retryAfter, all.retryAfter)) } },
    )
  }

  let input
  try {
    input = signupSchema.parse(await request.json())
  } catch (error) {
    const message = error instanceof ZodError ? error.issues[0]?.message : undefined
    return NextResponse.json({ error: message || 'Check the form and try again.' }, { status: 400 })
  }
  // The hidden field only a bot fills: answer as if it worked, create nothing.
  if (input.website) return NextResponse.json({ ok: true }, { status: 201 })

  try {
    const created = await signUpBusiness(input, { ip, userAgent: request.headers.get('user-agent') ?? undefined })
    return NextResponse.json({ ok: true, slug: created.slug, trialEnd: created.trialEnd }, { status: 201 })
  } catch (error) {
    if (error instanceof SignupError) return NextResponse.json({ error: error.message }, { status: error.status })
    console.error('Sign-up failed:', error)
    return NextResponse.json({ error: 'Couldn’t create your account just now. Try again in a moment.' }, { status: 500 })
  }
}
