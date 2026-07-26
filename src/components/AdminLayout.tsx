// Administrator session handling and the shell around every admin screen.

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { LogOut } from 'lucide-react'
import { api } from '../lib/api'
import { Logo, Spinner, ThemeToggle } from './Layout'
import type { AdminUser } from '../lib/types'

interface AuthState {
  user: AdminUser | null
  firstRun: boolean
  setUser: (user: AdminUser | null) => void
  refresh: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside AuthProvider')
  return value
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AdminUser | null>(null)
  const [firstRun, setFirstRun] = useState(false)
  const [ready, setReady] = useState(false)

  const refresh = useCallback(async () => {
    try {
      const state = await api.authState()
      setUser(state.user)
      setFirstRun(state.firstRun)
    } catch {
      setUser(null)
    } finally {
      setReady(true)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  if (!ready) return <Spinner />

  return <AuthContext.Provider value={{ user, firstRun, setUser, refresh }}>{children}</AuthContext.Provider>
}

const TABS = [
  { to: '/admin', label: 'Reports', end: true },
  { to: '/admin/projects', label: 'Projects', end: false },
  { to: '/admin/settings', label: 'Settings', end: false },
]

export function AdminLayout({ children }: { children: ReactNode }) {
  const { user, setUser } = useAuth()
  const navigate = useNavigate()

  async function signOut() {
    await api.logout().catch(() => {})
    setUser(null)
    navigate('/admin')
  }

  return (
    <div className="shell">
      <nav className="admin-nav">
        <div className="admin-nav-inner">
          <NavLink to="/" className="brand">
            <span className="brand-mark">
              <Logo />
            </span>
            <span className="brand-name">Admin</span>
          </NavLink>

          <div className="admin-tabs">
            {TABS.map((tab) => (
              <NavLink key={tab.to} to={tab.to} end={tab.end} className={({ isActive }) => `admin-tab ${isActive ? 'active' : ''}`}>
                {tab.label}
              </NavLink>
            ))}
          </div>

          <div className="spacer" />
          <span className="dim" style={{ display: 'none' }}>{user?.email}</span>
          <ThemeToggle />
          <button className="icon-button" onClick={signOut} title="Sign out" aria-label="Sign out">
            <LogOut size={17} />
          </button>
        </div>
      </nav>
      <div className="admin-page">{children}</div>
    </div>
  )
}
