// Instance-wide data: the settings and project list, fetched once on load.
//
// Everything the public side renders depends on these two, so fetching them in
// one place up front avoids a flash of half-configured interface on every page.

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api } from '../lib/api'
import type { Bootstrap } from '../lib/types'

interface AppState extends Bootstrap {
  reload: () => Promise<void>
}

const AppContext = createContext<AppState | null>(null)

export function useApp() {
  const value = useContext(AppContext)
  if (!value) throw new Error('useApp must be used inside AppProvider')
  return value
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Bootstrap | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      setData(await api.bootstrap())
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load.')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  if (error) {
    return (
      <div className="page narrow" style={{ paddingTop: '4rem' }}>
        <div className="notice error">{error}</div>
        <button className="btn" style={{ marginTop: '1rem' }} onClick={() => void load()}>
          Try again
        </button>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="center-spinner">
        <div className="spinner" />
      </div>
    )
  }

  return <AppContext.Provider value={{ ...data, reload: load }}>{children}</AppContext.Provider>
}
