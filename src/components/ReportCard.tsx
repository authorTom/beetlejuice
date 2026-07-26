// One report, as it appears in a list. The whole row is a link; the vote button
// inside it stops the click from propagating.

import { Link } from 'react-router-dom'
import { ImageIcon, MessageSquare, Pin } from 'lucide-react'
import { KindBadge, ProjectChip, StatusBadge } from './Badges'
import { VoteButton } from './VoteButton'
import { timeAgo } from '../lib/format'
import type { Report } from '../lib/types'

interface Props {
  report: Report
  voting: boolean
  showProject?: boolean
  showNames?: boolean
}

export function ReportCard({ report, voting, showProject, showNames = true }: Props) {
  return (
    <Link to={`/r/${report.ref}`} className={`report-row ${report.pinned ? 'pinned' : ''}`}>
      <VoteButton reportId={report.id} votes={report.votes} voted={report.voted} disabled={!voting} />

      <div className="report-main">
        <span className="report-title">
          {report.pinned && <Pin size={13} style={{ display: 'inline', marginRight: 4, verticalAlign: -1 }} />}
          {report.title}
        </span>
        {report.body && <p className="report-excerpt">{report.body}</p>}

        <div className="report-meta">
          <KindBadge kind={report.kind} />
          <StatusBadge status={report.status} />
          {showProject && report.project && <ProjectChip project={report.project} />}
          <span className="ref">#{report.ref}</span>
          <span>·</span>
          <span>{timeAgo(report.createdAt)}</span>
          {showNames && report.reporterName && (
            <>
              <span>·</span>
              <span>by {report.reporterName}</span>
            </>
          )}
          {report.attachments.length > 0 && (
            <span className="row" style={{ gap: '0.2rem' }}>
              <ImageIcon size={13} />
              {report.attachments.length}
            </span>
          )}
        </div>
      </div>
    </Link>
  )
}

/** The compact form used in the duplicate-suggestion box on the submit page. */
export function SimilarRow({ report }: { report: Report }) {
  return (
    <div className="similar-item">
      <div style={{ flex: 1, minWidth: 0 }}>
        <Link to={`/r/${report.ref}`} style={{ fontWeight: 550 }}>
          {report.title}
        </Link>
        <div className="dim row" style={{ gap: '0.4rem' }}>
          <StatusBadge status={report.status} />
          <span>
            <MessageSquare size={11} style={{ display: 'inline', verticalAlign: -1 }} /> {report.votes} vote
            {report.votes === 1 ? '' : 's'}
          </span>
        </div>
      </div>
      <VoteButton reportId={report.id} votes={report.votes} voted={report.voted} />
    </div>
  )
}
