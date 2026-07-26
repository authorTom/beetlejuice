// The words shown to people.
//
// Kept in one file because the wording is the product here. The audience is not
// technical: nobody outside software calls a fault a "bug report" or themselves
// a "reporter", and "feature request" asks someone to know what a feature is.
// So the interface says "something's not working" and "an idea", and the word
// "bug" only appears where it is unambiguous.

import type { Kind, Status } from './types'

export const KIND_LABEL: Record<Kind, string> = {
  bug: 'Problem',
  idea: 'Idea',
}

/** Used on the two big buttons that start the form. */
export const KIND_CTA: Record<Kind, { title: string; blurb: string }> = {
  bug: {
    title: 'Something is not working',
    blurb: 'A page is broken, a button does nothing, or you saw an error.',
  },
  idea: {
    title: 'I have an idea',
    blurb: 'Something that would make this better, or that you wish it did.',
  },
}

/** The heading at the top of the form itself, once a kind has been chosen. */
export const KIND_HEADING: Record<Kind, string> = {
  bug: 'Tell us what went wrong',
  idea: 'Tell us your idea',
}

export const STATUS_LABEL: Record<Status, string> = {
  new: 'New',
  planned: 'Planned',
  in_progress: 'In progress',
  done: 'Done',
  declined: 'Not planned',
}

/** The one-line explanation shown under a status on the report page. */
export const STATUS_BLURB: Record<Status, string> = {
  new: 'Received and waiting to be looked at.',
  planned: 'On the list to be done.',
  in_progress: 'Being worked on right now.',
  done: 'Finished and released.',
  declined: 'Not something that will be done — see the note below.',
}

export const STATUS_ORDER: Status[] = ['new', 'planned', 'in_progress', 'done', 'declined']

/** Board filter tabs. "Open" is the default because a closed report needs no attention. */
export const BOARD_FILTERS = [
  { value: 'open', label: 'Open' },
  { value: 'all', label: 'Everything' },
  { value: 'done', label: 'Done' },
]
