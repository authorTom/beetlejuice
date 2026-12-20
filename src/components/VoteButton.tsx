// The "me too" button.
//
// The count updates optimistically: a vote is a low-stakes, high-frequency
// action, and waiting for a round trip before the number moves makes the whole
// board feel slow. A failure rolls the number back and says so.

import { useState } from 'react'
import { ChevronUp } from 'lucide-react'
import { api } from '../lib/api'
import { useToast } from './Toast'

interface Props {
  reportId: string
  votes: number
  voted: boolean
  disabled?: boolean
}

export function VoteButton({ reportId, votes, voted, disabled }: Props) {
  const [state, setState] = useState({ votes, voted })
  const [busy, setBusy] = useState(false)
  const toast = useToast()

  async function toggle(event: React.MouseEvent) {
    // The whole row is a link to the report; voting must not follow it.
    event.preventDefault()
    event.stopPropagation()
    if (busy || disabled) return

    const previous = state
    setState({ votes: state.votes + (state.voted ? -1 : 1), voted: !state.voted })
    setBusy(true)
    try {
      const result = await api.vote(reportId)
      setState(result)
    } catch (err) {
      setState(previous)
      toast(err instanceof Error ? err.message : 'Your vote did not save.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <button
      type="button"
      className="vote"
      onClick={toggle}
      aria-pressed={state.voted}
      disabled={disabled}
      title={disabled ? 'Voting is turned off' : state.voted ? 'Remove your vote' : 'I want this too'}
    >
      <ChevronUp size={17} strokeWidth={2.5} aria-hidden="true" />
      <span className="vote-count">{state.votes}</span>
      <span className="vote-label">{state.votes === 1 ? 'vote' : 'votes'}</span>
    </button>
  )
}
