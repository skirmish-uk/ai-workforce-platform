import { NextAuthOptions } from 'next-auth'
import CredentialsProvider from 'next-auth/providers/credentials'
import { PrismaAdapter } from '@auth/prisma-adapter'
import { prisma } from '@ai-workforce/db'
import { compare } from 'bcryptjs'
import { z } from 'zod'

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  tenantSlug: z.string().optional(),
})

/**
 * Normalises what a sign-in form sends: emails are trimmed and lower-cased, and an empty
 * tenant (including the literal "undefined"/"null" that browsers send for a missing form
 * value) means "no tenant given". That literal made every sign-in with an empty Tenant box
 * fail as "Invalid credentials".
 */
export function normalizeCredentials(raw: Record<string, unknown> | undefined): Record<string, unknown> {
  const email = typeof raw?.email === 'string' ? raw.email.trim().toLowerCase() : raw?.email
  const slug = typeof raw?.tenantSlug === 'string' ? raw.tenantSlug.trim() : undefined
  return {
    ...raw,
    email,
    tenantSlug: slug && slug !== 'undefined' && slug !== 'null' ? slug : undefined,
  }
}

export const authOptions: NextAuthOptions = {
  adapter: PrismaAdapter(prisma) as NextAuthOptions['adapter'],
  session: {
    strategy: 'jwt',
    maxAge: 30 * 24 * 60 * 60, // 30 days
  },
  pages: {
    signIn: '/auth/signin',
    error: '/auth/error',
  },
  providers: [
    CredentialsProvider({
      name: 'credentials',
      credentials: {
        email: { label: 'Email', type: 'email', placeholder: 'admin@demo-agency.local' },
        password: { label: 'Password', type: 'password' },
        tenantSlug: { label: 'Tenant', type: 'text', placeholder: 'demo-agency' },
      },
      async authorize(credentials) {
        const parsed = credentialsSchema.safeParse(normalizeCredentials(credentials))
        if (!parsed.success) {
          throw new Error('Invalid credentials')
        }

        const { email, password, tenantSlug } = parsed.data
        // Password guessing against one account, from anywhere: refused for a while after 10
        // wrong attempts in 15 minutes (per web process; the middleware also limits per address).
        const failKey = email.trim().toLowerCase()
        const fails = recentFailures(failKey)
        if (fails >= MAX_FAILED_SIGN_INS) throw new Error('Too many attempts. Try again in a few minutes.')

        const user = await prisma.user.findUnique({
          where: { email },
          include: { tenant: true },
        })

        if (!user || !user.passwordHash) {
          recordFailure(failKey)
          throw new Error('Invalid credentials')
        }

        // Verify tenant if provided
        if (tenantSlug && user.tenant.slug !== tenantSlug) {
          throw new Error('Invalid tenant')
        }

        const isValid = await compare(password, user.passwordHash)
        if (!isValid) {
          recordFailure(failKey)
          throw new Error('Invalid credentials')
        }

        if (!user.tenant) {
          throw new Error('No tenant associated')
        }

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          image: user.image,
          tenantId: user.tenantId,
          tenantSlug: user.tenant.slug,
        }
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger, session }) {
      if (user) {
        token.id = user.id
        token.role = (user as any).role
        token.tenantId = (user as any).tenantId
        token.tenantSlug = (user as any).tenantSlug
      }

      if (trigger === 'update' && session) {
        token.name = session.name
        token.image = session.image
      }

      return token
    },
    async session({ session, token }) {
      if (token && session.user) {
        session.user.id = token.id as string
        session.user.role = token.role as string
        session.user.tenantId = token.tenantId as string
        session.user.tenantSlug = token.tenantSlug as string
      }
      return session
    },
  },
  events: {
    async signIn({ user, isNewUser }) {
      await prisma.auditLog.create({
        data: {
          action: 'USER_SIGN_IN',
          entityType: 'User',
          entityId: user.id,
          tenantId: (user as any).tenantId,
          userId: user.id,
          metadata: { isNewUser },
        },
      })
    },
  },
  debug: process.env.NODE_ENV === 'development',
  secret: process.env.NEXTAUTH_SECRET,
}

declare module 'next-auth' {
  interface User {
    role: string
    tenantId: string
    tenantSlug: string
  }

  interface Session {
    user: {
      id: string
      email: string
      name?: string | null
      image?: string | null
      role: string
      tenantId: string
      tenantSlug: string
    }
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    id: string
    role: string
    tenantId: string
    tenantSlug: string
  }
}

const MAX_FAILED_SIGN_INS = 10
const FAILURE_WINDOW_MS = 15 * 60_000
const failedSignIns = new Map<string, number[]>()

function recentFailures(key: string): number {
  const now = Date.now()
  const kept = (failedSignIns.get(key) ?? []).filter((t) => now - t < FAILURE_WINDOW_MS)
  if (kept.length) failedSignIns.set(key, kept)
  else failedSignIns.delete(key)
  return kept.length
}

function recordFailure(key: string): void {
  recentFailures(key)
  failedSignIns.set(key, [...(failedSignIns.get(key) ?? []), Date.now()])
  // Bounded: an attacker cycling through made-up emails can't grow this without limit.
  if (failedSignIns.size > 10_000) failedSignIns.delete(failedSignIns.keys().next().value as string)
}
