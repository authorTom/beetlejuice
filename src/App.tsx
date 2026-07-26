// Routing. Two halves: the public board, and everything under /admin.

import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useEffect } from 'react'
import { AppProvider } from './components/AppProvider'
import { ToastProvider } from './components/Toast'
import { AdminLayout, AuthProvider, useAuth } from './components/AdminLayout'
import { Home } from './pages/Home'
import { Board } from './pages/Board'
import { Submit } from './pages/Submit'
import { ReportDetail } from './pages/ReportDetail'
import { Login } from './pages/admin/Login'
import { Inbox } from './pages/admin/Inbox'
import { ReportView } from './pages/admin/ReportView'
import { Projects } from './pages/admin/Projects'
import { Settings } from './pages/admin/Settings'

/** A single-page app keeps the scroll position between routes; nobody expects that. */
function ScrollToTop() {
  const { pathname } = useLocation()
  // The braces matter: with a concise body this returns whatever scrollTo
  // returns, and React would take that for a cleanup function and call it.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

/** Everything under /admin renders the sign-in screen until there is a session. */
function AdminGate() {
  const { user } = useAuth()
  if (!user) return <Login />

  return (
    <AdminLayout>
      <Routes>
        <Route index element={<Inbox />} />
        <Route path="reports/:id" element={<ReportView />} />
        <Route path="projects" element={<Projects />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    </AdminLayout>
  )
}

export default function App() {
  return (
    // The future flags opt in to the v7 behaviours now, so the console stays
    // clean and the upgrade is a version bump rather than a migration.
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <ToastProvider>
        <ScrollToTop />
        <AppProvider>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/p/:slug" element={<Board />} />
            <Route path="/p/:slug/new" element={<Submit />} />
            <Route path="/r/:ref" element={<ReportDetail />} />
            <Route
              path="/admin/*"
              element={
                <AuthProvider>
                  <AdminGate />
                </AuthProvider>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AppProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}
