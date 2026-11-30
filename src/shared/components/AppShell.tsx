// App shell: light left sidebar (260px, 72px collapsed) + scrolling main area.
// Layout and behaviour follow EZOffice's AppShell; navigation comes from src/app/modules.tsx.
import { useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { SECTIONS, MODULES } from '@/app/modules'
import { cn } from '../lib/cn'
import { Logo } from './Logo'

interface AppShellProps {
  isDarkMode: boolean
  onToggleDarkMode: () => void
  footer?: string
}

const COLLAPSED_KEY = 'sidebarCollapsed'

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === 'true'
  } catch {
    return false
  }
}

export function AppShell({ isDarkMode, onToggleDarkMode, footer }: AppShellProps) {
  const location = useLocation()
  const [collapsed, setCollapsed] = useState(readCollapsed)

  const toggleSidebar = (): void => {
    setCollapsed((prev) => {
      try {
        localStorage.setItem(COLLAPSED_KEY, String(!prev))
      } catch {
        // persistence is a convenience; the toggle still works for this session
      }
      return !prev
    })
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <aside className={cn('flex shrink-0 flex-col border-r border-border bg-surface transition-all duration-300', collapsed ? 'w-[72px]' : 'w-[260px]')}>
        <div className={cn('flex items-center border-b border-border', collapsed ? 'flex-col gap-2 px-2 py-3' : 'h-16 justify-between px-4')}>
          <Logo markOnly={collapsed} />
          <button
            type="button"
            onClick={toggleSidebar}
            className="flex size-8 cursor-pointer items-center justify-center rounded-lg border border-border text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-700"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <svg className="size-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d={collapsed ? 'M13 5l7 7-7 7M5 5l7 7-7 7' : 'M11 19l-7-7 7-7m8 14l-7-7 7-7'} />
            </svg>
          </button>
        </div>

        <nav className="flex flex-1 flex-col overflow-y-auto px-3 pb-3">
          {SECTIONS.map((section) => (
            <div key={section} className="flex flex-col gap-1">
              {collapsed ? <hr className="my-2 border-t border-border" /> : <p className="mb-1 mt-4 px-3 text-[11px] font-medium uppercase tracking-wider text-neutral-500">{section}</p>}
              {MODULES.filter((m) => m.section === section).map((m) => (
                <NavLink
                  key={m.path}
                  to={m.path}
                  end={m.path === '/'}
                  title={collapsed ? m.label : undefined}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center rounded-lg border text-sm font-medium transition-colors',
                      collapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2',
                      isActive ? 'border-primary-600/20 bg-primary-600/10 text-primary-600' : 'border-transparent text-neutral-600 hover:bg-neutral-100 hover:text-neutral-700',
                    )
                  }
                >
                  <span className="flex size-5 shrink-0 items-center justify-center">{m.icon}</span>
                  {!collapsed && <span className="truncate">{m.label}</span>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="flex items-center justify-between gap-2 border-t border-border p-3">
          {!collapsed && <p className="min-w-0 truncate text-xs text-neutral-500">{footer ?? ''}</p>}
          <button
            type="button"
            onClick={onToggleDarkMode}
            className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-sm transition-colors hover:bg-neutral-100"
            title={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-label={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {isDarkMode ? '☀️' : '🌙'}
          </button>
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto p-6">
        <div key={location.pathname} className="animate-[fade-in_0.15s_ease-out]">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
