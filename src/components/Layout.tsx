// The public shell: header, page body, footer. Small pieces that every public
// page needs live here too, rather than in files of their own.

import { Link } from 'react-router-dom'
import { Monitor, Moon, Sun, type LucideIcon } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useApp } from './AppProvider'
import { useTheme } from '../lib/useTheme'

export function ThemeToggle() {
  const { choice, cycle } = useTheme()
  const Icon = choice === 'system' ? Monitor : choice === 'light' ? Sun : Moon
  const label = choice === 'system' ? 'Matching your system theme' : choice === 'light' ? 'Light theme' : 'Dark theme'
  return (
    <button type="button" className="icon-button" onClick={cycle} title={label} aria-label={label}>
      <Icon size={18} />
    </button>
  )
}

/** The beetle mark. Inline rather than a file so it inherits currentColor. */
export function Logo({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M12 8a4 5 0 0 1 4 5v3a4 4 0 0 1-8 0v-3a4 5 0 0 1 4-5Z" />
      <path d="M12 8V5M10 4l2-2 2 2M8 11H4M8 15H3M8 19l-3 2M16 11h4M16 15h5M16 19l3 2" />
    </svg>
  )
}

/** True once the page has scrolled far enough that the header leaves the field. */
function useStuck(threshold = 24) {
  const [stuck, setStuck] = useState(false)
  useEffect(() => {
    const update = () => setStuck(window.scrollY > threshold)
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [threshold])
  return stuck
}

/** The floating header used over the indigo field. */
export function Header({ title }: { title: string }) {
  const stuck = useStuck()
  return (
    <header className="header" data-stuck={stuck ? '' : undefined}>
      <div className="header-inner">
        <Link to="/" className="brand" aria-label={`${title}, home`}>
          <span className="brand-mark">
            <Logo />
          </span>
          <span className="brand-name">{title}</span>
        </Link>
        <div className="spacer" />
        <ThemeToggle />
      </div>
    </header>
  )
}

interface LayoutProps {
  children: ReactNode
  /** What sits on the indigo field at the top of the page. */
  head?: ReactNode
  /** Match the field's measure to a narrow page below it. */
  narrow?: boolean
}

export function Layout({ children, head, narrow }: LayoutProps) {
  const { settings } = useApp()
  return (
    <div className="shell">
      <Header title={settings.siteTitle} />
      <div className={`field ${head ? '' : 'bare'}`}>
        {head && <div className={`container field-head ${narrow ? 'narrow' : ''}`}>{head}</div>}
      </div>
      {children}
      <footer className="footer">
        <div className="container footer-inner">
          <Link to="/" className="brand">
            <span className="brand-mark">
              <Logo size={15} />
            </span>
            <span className="brand-name">{settings.siteTitle}</span>
          </Link>
          <Link to="/admin" className="footer-link">
            Administrator sign-in
          </Link>
        </div>
      </footer>
    </div>
  )
}

export function Spinner() {
  return (
    <div className="center-spinner" role="status" aria-label="Loading">
      <div className="spinner" />
    </div>
  )
}

export function EmptyState({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Icon size={22} />
      </div>
      <h3>{title}</h3>
      {children && <div className="dim">{children}</div>}
    </div>
  )
}

export function ErrorNotice({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="stack">
      <div className="notice error">{message}</div>
      {onRetry && (
        <div>
          <button type="button" className="btn" onClick={onRetry}>
            Try again
          </button>
        </div>
      )}
    </div>
  )
}
