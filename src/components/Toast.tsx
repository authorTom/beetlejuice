// Transient confirmations. Deliberately the only feedback channel for "that
// worked" — an inline banner that shifts the page is worse than a message that
// arrives and leaves.

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { CircleAlert, Check } from 'lucide-react'

type Tone = 'info' | 'error'
interface Item {
  id: number
  message: string
  tone: Tone
}

const ToastContext = createContext<(message: string, tone?: Tone) => void>(() => {})

export function useToast() {
  return useContext(ToastContext)
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([])

  const push = useCallback((message: string, tone: Tone = 'info') => {
    const id = Date.now() + Math.random()
    setItems((current) => [...current, { id, message, tone }])
    setTimeout(() => setItems((current) => current.filter((item) => item.id !== id)), tone === 'error' ? 6000 : 3500)
  }, [])

  // Memoised so every consumer does not re-render each time a toast appears.
  const value = useMemo(() => push, [push])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((item) => (
          <div key={item.id} className={`toast ${item.tone}`}>
            {item.tone === 'error' ? <CircleAlert size={16} /> : <Check size={16} />}
            <span>{item.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
