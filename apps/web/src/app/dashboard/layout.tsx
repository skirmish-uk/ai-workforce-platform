import { ReactNode } from 'react'
import { DashboardNav } from './DashboardNav'
import { DemoGuide } from './DemoGuide'
import { ViewModeProvider } from './view-mode'

// simple: shown in the simple view (the default); the rest appear under "Advanced" (view-mode.tsx).
const navigation = [
  { name: 'Home', href: '/dashboard', icon: 'Home', simple: true },
  { name: 'Your team', href: '/dashboard/agents', icon: 'Users', simple: true },
  { name: 'Waiting for you', href: '/dashboard/approvals', icon: 'Inbox', simple: true, badge: 'approvals' as const },
  { name: 'Business information', href: '/dashboard/knowledge', icon: 'BookOpen', simple: true },
  { name: 'Team overview', href: '/dashboard/team', icon: 'Network' },
  { name: 'Team cases', href: '/dashboard/cases', icon: 'Workflow' },
  { name: 'What the team knows', href: '/dashboard/memory', icon: 'Lightbulb' },
  { name: 'Improvements', href: '/dashboard/improvements', icon: 'Sparkles' },
  { name: 'Skills', href: '/dashboard/skills', icon: 'Zap' },
  { name: 'Workflows', href: '/dashboard/workflows', icon: 'GitBranch' },
  { name: 'Integrations', href: '/dashboard/integrations', icon: 'Shield' },
  { name: 'Analytics', href: '/dashboard/analytics', icon: 'BarChart2' },
]

const adminNavigation = [
  { name: 'Tenants', href: '/dashboard/tenants', icon: 'Building' },
  { name: 'Users', href: '/dashboard/users', icon: 'Users' },
  { name: 'Settings', href: '/dashboard/settings', icon: 'Settings' },
]

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <ViewModeProvider>
      <DashboardNav
        navigation={navigation}
        adminNavigation={adminNavigation}
      >
        {children}
        <DemoGuide />
      </DashboardNav>
    </ViewModeProvider>
  )
}