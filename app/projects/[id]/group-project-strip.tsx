'use client'

import { useState, useSyncExternalStore, useTransition } from 'react'
import { useRouter } from '@/app/components/navigation-feedback/navigation-provider'
import { createGroupInviteAction, leaveGroupProjectAction, revokeGroupInviteAction } from './group-actions'
import type { GroupRole, GroupStatus } from '../../../lib/group-projects/server'
import styles from './project-detail-silver.module.css'

type Props = {
  projectId: string
  role: GroupRole
  status: GroupStatus
  hostName: string
  memberCount: number
  inviteToken: string | null
}

const noopSubscribe = () => () => {}

const statusLabel: Record<GroupStatus, string> = {
  open: 'Open',
  closed: 'Closed to new units',
  archived: 'Archived',
}

// Top of a group project's Details tab: who hosts it, how many joined, and
// (for the host) the invite link.
export default function GroupProjectStrip({
  projectId,
  role,
  status,
  hostName,
  memberCount,
  inviteToken,
}: Props) {
  const router = useRouter()
  const [token, setToken] = useState(inviteToken)
  const [copied, setCopied] = useState(false)
  const [isPending, startTransition] = useTransition()
  const origin = useSyncExternalStore(
    noopSubscribe,
    () => window.location.origin,
    () => ''
  )
  const inviteUrl = token ? `${origin}/s/join/${token}` : null

  function createLink() {
    startTransition(async () => {
      const result = await createGroupInviteAction(projectId)
      setToken(result.token)
      setCopied(false)
    })
  }

  function revokeLink() {
    if (!window.confirm('Turn off this invite link? People who already joined stay in the project.')) return
    startTransition(async () => {
      await revokeGroupInviteAction(projectId)
      setToken(null)
    })
  }

  async function copyLink() {
    if (!inviteUrl) return
    try {
      if (navigator.share && /Android|iPhone|iPad/i.test(navigator.userAgent)) {
        await navigator.share({ url: inviteUrl, title: 'Join my group project' })
        return
      }
      await navigator.clipboard.writeText(inviteUrl)
      setCopied(true)
    } catch {
      // Share sheet dismissed or clipboard blocked: the link is still shown.
    }
  }

  function leave() {
    if (!window.confirm('Leave this project? Your units stay yours and move to a new project of your own.')) return
    startTransition(async () => {
      await leaveGroupProjectAction(projectId)
      router.refresh()
    })
  }

  return (
    <section className={styles.panel} data-project-indicator="group-project">
      <p className={styles.eyebrow}>Group Project</p>
      <div className={`${styles.metricGrid} mt-3`}>
        <div className={styles.metric}>
          <p>Host</p>
          <p className="mt-2 truncate">{role === 'host' ? 'You' : hostName}</p>
        </div>
        <div className={styles.metric}>
          <p>Members</p>
          <p className="mt-2 truncate">{memberCount}</p>
        </div>
      </div>
      <p className="mt-3 text-sm">Status: {statusLabel[status]}</p>

      {role === 'host' ? (
        <div className="mt-4 border-t border-[color:var(--og-border-subtle)] pt-4">
          <p className="text-sm font-semibold">Invite link</p>
          <p className="mt-1 text-xs text-[color:var(--og-text-secondary)]">
            Anyone with this link can join and add their own units.
          </p>
          {inviteUrl ? (
            <>
              <p className="mt-3 break-all rounded-[6px] border border-black/15 bg-black/5 px-3 py-2 font-mono text-xs text-[color:var(--og-text-primary)]">
                {inviteUrl}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={copyLink}
                  className={`${styles.primaryButton} px-4 py-2 text-sm font-bold`}
                >
                  {copied ? 'Copied' : 'Share link'}
                </button>
                <button
                  type="button"
                  onClick={createLink}
                  disabled={isPending}
                  className={`${styles.secondaryAction} px-4 py-2 text-sm font-bold`}
                >
                  New link
                </button>
                <button
                  type="button"
                  onClick={revokeLink}
                  disabled={isPending}
                  className={`${styles.secondaryAction} px-4 py-2 text-sm font-bold`}
                >
                  Turn off
                </button>
              </div>
            </>
          ) : (
            <button
              type="button"
              onClick={createLink}
              disabled={isPending || status !== 'open'}
              className={`${styles.primaryButton} mt-3 px-4 py-2 text-sm font-bold disabled:opacity-60`}
            >
              {isPending ? 'Creating...' : 'Create invite link'}
            </button>
          )}
        </div>
      ) : (
        <div className="mt-4 border-t border-[color:var(--og-border-subtle)] pt-4">
          <button
            type="button"
            onClick={leave}
            disabled={isPending}
            className={`${styles.secondaryAction} px-4 py-2 text-sm font-bold`}
          >
            Leave project
          </button>
        </div>
      )}
    </section>
  )
}
