import { hash } from 'bcryptjs'
import { z } from 'zod'
import { prisma } from '@ai-workforce/db'

/** How long a new business tries the platform before it needs a plan. */
export const TRIAL_DAYS = 14

/**
 * Spending caps for a new business (Tenant.settings.costLimits, checked before every model call),
 * so a trial can't run up a large bill on the platform's keys. A person can raise them later.
 */
export const TRIAL_COST_LIMITS = { dailyUsd: 2, monthlyUsd: 20 }

/** Sign-ups are on unless SIGNUPS=off (or "false") is set on the server. */
export function signupsOpen(): boolean {
  return !['off', 'false', '0', 'no'].includes(String(process.env.SIGNUPS ?? '').trim().toLowerCase())
}

export const signupSchema = z.object({
  businessName: z.string().trim().min(2, 'Enter your business’s name').max(100),
  name: z.string().trim().min(1, 'Enter your name').max(100),
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(200),
  password: z.string().min(10, 'Use at least 10 characters for your password').max(200),
  industry: z.string().trim().max(100).optional(),
  // Checked against the runtime's list below; the browser sends its own zone.
  timeZone: z.string().trim().max(64).optional(),
  // Hidden field: people never fill it; simple form-filling bots do.
  website: z.string().max(200).optional(),
})

export type SignupInput = z.infer<typeof signupSchema>

export function validTimeZone(zone: string | undefined): string {
  if (!zone) return 'Australia/Sydney'
  try {
    new Intl.DateTimeFormat('en-AU', { timeZone: zone })
    return zone
  } catch {
    return 'Australia/Sydney'
  }
}

export function slugFor(name: string): string {
  const base = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '')
  return base.length >= 2 ? base : 'business'
}

async function freeSlug(name: string): Promise<string> {
  const base = slugFor(name)
  for (let i = 0; i < 20; i++) {
    const slug = i === 0 ? base : `${base}-${Math.random().toString(36).slice(2, 6)}`
    if (!(await prisma.tenant.findUnique({ where: { slug }, select: { id: true } }))) return slug
  }
  throw new Error('No free workspace address')
}

export class SignupError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

/**
 * Creates a business with its first practice manager and a Starter trial. Nothing else: no
 * agents, no connections, so nothing runs or costs anything until the person sets it up.
 */
export async function signUpBusiness(input: SignupInput, meta: { ip?: string; userAgent?: string } = {}) {
  const email = input.email
  const taken = await prisma.user.findFirst({ where: { email: { equals: email, mode: 'insensitive' } }, select: { id: true } })
  if (taken) throw new SignupError('There’s already an account with that email. Sign in instead, or use another email.', 409)

  const passwordHash = await hash(input.password, 12)
  const slug = await freeSlug(input.businessName)
  const now = new Date()
  const trialEnd = new Date(now.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000)

  try {
    return await prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          name: input.businessName,
          slug,
          industry: input.industry || null,
          settings: {
            timeZone: validTimeZone(input.timeZone),
            costLimits: TRIAL_COST_LIMITS,
            signup: { at: now.toISOString(), self: true },
          },
        },
      })
      const user = await tx.user.create({
        data: { email, name: input.name, passwordHash, role: 'CUSTOMER_ADMIN', tenantId: tenant.id },
      })
      await tx.subscription.create({
        data: {
          tenantId: tenant.id,
          plan: 'starter',
          planTier: 'STARTER',
          status: 'TRIAL',
          interval: 'MONTHLY',
          currentPeriodStart: now,
          currentPeriodEnd: trialEnd,
          trialStart: now,
          trialEnd,
        },
      })
      await tx.auditLog.create({
        data: {
          action: 'TENANT_SIGNUP',
          entityType: 'Tenant',
          entityId: tenant.id,
          tenantId: tenant.id,
          userId: user.id,
          newData: { name: tenant.name, slug, plan: 'starter', trialEnd: trialEnd.toISOString() },
          ipAddress: meta.ip,
          userAgent: meta.userAgent?.slice(0, 300),
        },
      })
      return { tenantId: tenant.id, slug, userId: user.id, trialEnd }
    })
  } catch (error) {
    // Two sign-ups racing on the same email: the unique index decides.
    if ((error as { code?: string }).code === 'P2002') {
      throw new SignupError('There’s already an account with that email. Sign in instead, or use another email.', 409)
    }
    throw error
  }
}
