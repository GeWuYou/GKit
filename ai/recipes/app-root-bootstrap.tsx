/**
 * @recipe-title Application Root Bootstrap
 * @recipe-summary Composes WorkbenchProviders and AppWorkbenchShell with skip-link, navigation groups, and main content stage.
 */
import { useState, type ReactNode } from 'react'
import { WorkbenchProviders } from '@gewuyou/gkit-ui/provider'
import { AppWorkbenchShell, type ShellNavGroup } from '@gewuyou/gkit-ui/shell'

const NAV_GROUPS: readonly ShellNavGroup[] = [
  {
    id: 'workspace',
    title: 'Workspace',
    items: [
      { id: 'overview', to: '/', label: 'Overview' },
      { id: 'items', to: '/items', label: 'Items' },
    ],
  },
]

export function AppRootBootstrapRecipe({ children }: { children?: ReactNode }) {
  const [pathname, setPathname] = useState('/')
  const [collapsed, setCollapsed] = useState(false)

  return (
    <WorkbenchProviders locale="en" storagePrefix="example_app">
      <AppWorkbenchShell
        navGroups={NAV_GROUPS}
        pathname={pathname}
        pageTitle="Operations Console"
        sidebarCollapsed={collapsed}
        onToggleSidebar={() => setCollapsed((prev) => !prev)}
        onNavigate={(to) => setPathname(to)}
      >
        {children ?? <div className="p-4">Main view content</div>}
      </AppWorkbenchShell>
    </WorkbenchProviders>
  )
}
