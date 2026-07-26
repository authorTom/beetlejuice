// Light/dark handling. Follows the operating system unless someone has picked
// a side, in which case the choice is remembered.

import { useCallback, useEffect, useState } from 'react'

export type ThemeChoice = 'system' | 'light' | 'dark'

const KEY = 'bj-theme'

function systemTheme(): 'light' | 'dark' {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function stored(): ThemeChoice {
  const value = localStorage.getItem(KEY)
  return value === 'light' || value === 'dark' ? value : 'system'
}

export function useTheme() {
  const [choice, setChoice] = useState<ThemeChoice>(stored)

  useEffect(() => {
    const apply = () => {
      document.documentElement.dataset.theme = choice === 'system' ? systemTheme() : choice
    }
    apply()

    if (choice !== 'system') {
      localStorage.setItem(KEY, choice)
      return
    }
    localStorage.removeItem(KEY)

    // Only while following the system does a change out there need to reach in.
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [choice])

  // Cycles system -> light -> dark -> system, which is one control instead of three.
  const cycle = useCallback(() => {
    setChoice((current) => (current === 'system' ? 'light' : current === 'light' ? 'dark' : 'system'))
  }, [])

  const resolved = choice === 'system' ? systemTheme() : choice
  return { choice, resolved, cycle }
}
