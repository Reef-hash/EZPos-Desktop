// Root component. HashRouter because Electron loads the renderer from a file:// URL (no server for path routes).
import { useEffect, useState } from 'react'
import { HashRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MODULES } from './app/modules'
import { AppShell } from './shared/components/AppShell'
import { ErrorBoundary } from './shared/components/ErrorBoundary'
import { ToastProvider } from './shared/components/Toast'
import type { AppStatus } from './shared/types/api'

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } })

const DARK_KEY = 'darkMode'

function readDark(): boolean {
  try {
    return localStorage.getItem(DARK_KEY) === 'true'
  } catch {
    return false
  }
}

export function App() {
  const [isDarkMode, setIsDarkMode] = useState(readDark)
  const [status, setStatus] = useState<AppStatus | null>(null)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDarkMode)
    try {
      localStorage.setItem(DARK_KEY, String(isDarkMode))
    } catch {
      // theme still applies for this session
    }
  }, [isDarkMode])

  useEffect(() => {
    void window.api.app.status().then((r) => r.ok && setStatus(r.data))
  }, [])

  const footer = status ? `v${status.version} · schema ${status.schemaVersion}` : undefined

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <HashRouter>
            <Routes>
              <Route element={<AppShell isDarkMode={isDarkMode} onToggleDarkMode={() => setIsDarkMode((d) => !d)} footer={footer} />}>
                {MODULES.map((m) => (
                  <Route key={m.path} path={m.path} element={m.element} />
                ))}
              </Route>
            </Routes>
          </HashRouter>
        </ToastProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  )
}
