// One report, as it appears in a list. The whole row is a link.

import { Link } from 'react-router-dom'
import { ImageIcon, Pin } from 'lucide-react'
import { KindBadge, ProjectChip, StatusBadge } from './Badges'
import { timeAgo } from '../lib/format'
import type { Report } from '../lib/types'

interface Props {
  report: Report
  showProject?: boolean
  showNames?: boolean
}

export function ReportCard({ report, showProject, showNames = true }: Props) {
  return (
    <Link to={`/r/${report.ref}`} className={`report-row ${report.pinned ? 'pinned' : ''}`}>
      <div className="report-main">
        <span className="report-title">
          {report.pinned && <Pin size={15} className="pin-mark" aria-label="Pinned" />}
          {report.title}
        </span>
        {report.body && <p className="report-excerpt">{report.body}</p>}

        <div className="report-meta">
          <KindBadge kind={report.kind} />
          <StatusBadge status={report.status} />
          {showProject && report.project && <ProjectChip project={report.project} />}
          <span className="ref">#{report.ref}</span>
          <span>{timeAgo(report.createdAt)}</span>
          {showNames && report.reporterName && <span>by {report.reporterName}</span>}
          {report.attachments.length > 0 && (
            <span className="meta-icon" title={`${report.attachments.length} screenshot${report.attachments.length === 1 ? '' : 's'}`}>
              <ImageIcon size={14} aria-hidden="true" />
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
        <Link to={`/r/${report.ref}`} className="similar-title">
          {report.title}
        </Link>
        <div className="report-meta" style={{ marginTop: 6 }}>
          <StatusBadge status={report.status} />
          <span className="ref">#{report.ref}</span>
        </div>
      </div>
    </div>
  )
}
