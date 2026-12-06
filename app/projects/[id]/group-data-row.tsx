import type { GroupRole, GroupStatus } from '../../../lib/group-projects/server'
import styles from './project-detail-silver.module.css'

const statusLabel: Record<GroupStatus, string> = {
  open: 'Open',
  closed: 'Closed',
  archived: 'Archived',
}

// Host, members and status of a group project, inside the Project Data card.
export default function GroupDataRow({
  role,
  hostName,
  memberCount,
  status,
}: {
  role: GroupRole
  hostName: string
  memberCount: number
  status: GroupStatus
}) {
  return (
    <div className={styles.metricCompactGrid} data-project-indicator="group-project">
      <div className={styles.metric}>
        <p>Host</p>
        <p className="truncate">{role === 'host' ? 'You' : hostName}</p>
      </div>
      <div className={styles.metric}>
        <p>Members</p>
        <p className="truncate">{memberCount}</p>
      </div>
      <div className={styles.metric}>
        <p>Status</p>
        <p className="truncate">{statusLabel[status]}</p>
      </div>
    </div>
  )
}
