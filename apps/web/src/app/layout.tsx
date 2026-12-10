import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'
import { Providers } from './providers'
import { THEME_SCRIPT } from './theme-script'

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' })

export const metadata: Metadata = {
  title: 'AI Workforce Platform',
  description: 'Deploy and manage tailored AI employees for your business',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Light or dark before the first paint (saved choice, else the device setting). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      {/* .liquid: the site-wide look (soft tinted background, frosted rounded surfaces; globals.css). */}
      <body className={`${inter.variable} font-sans antialiased liquid min-h-screen`}>
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}