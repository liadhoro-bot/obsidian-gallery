'use client'

import { useState, useSyncExternalStore, useTransition } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from '@/app/components/navigation-feedback/navigation-provider'
import { createGroupInviteAction, leaveGroupProjectAction, revokeGroupInviteAction } from './group-actions'
import type { GroupRole, GroupStatus } from '../../../lib/group-projects/server'
import styles from './project-detail-silver.module.css'

type Props = {
  projectId: string
  role: GroupRole
  status: GroupStatus
  inviteToken: string | null
}

const noopSubscribe = () => () => {}

// The "..." button on a group project's hero: the invite link for the host,
// Leave project for members.
export default function GroupProjectMenu({ projectId, role, status, inviteToken }: Props) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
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

  async function shareLink() {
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
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="More options"
        aria-haspopup="dialog"
        className={styles.secondaryButton}
      >
        <span aria-hidden="true">⋯</span>
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              className={`${styles.dialogOverlay} fixed inset-0 z-[1100] grid place-items-center p-4 backdrop-blur-sm`}
              onMouseDown={(event) => event.target === event.currentTarget && setOpen(false)}
            >
              <section
                role="dialog"
                aria-modal="true"
                aria-labelledby="group-menu-title"
                className={`${styles.dialogPanel} w-full max-w-md p-5`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className={styles.eyebrow}>Group Project</p>
                    <h2 id="group-menu-title" className="mt-1 text-xl font-black">
                      {role === 'host' ? 'Invite link' : 'Options'}
                    </h2>
                  </div>
                  <button
                    type="button"
                    aria-label="Close"
                    onClick={() => setOpen(false)}
                    className={`${styles.iconControl} !h-9 !w-9`}
                  >
                    <span>×</span>
                  </button>
                </div>

                {role === 'host' ? (
                  <div className="mt-3">
                    <p className="text-sm">Anyone with this link can join and add their own units.</p>
                    {inviteUrl ? (
                      <>
                        <p className="mt-3 break-all rounded-[6px] border border-black/15 bg-black/5 px-3 py-2 font-mono text-xs text-[color:var(--og-text-primary)]">
                          {inviteUrl}
                        </p>
                        <div className="mt-4 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={shareLink}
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
                        className={`${styles.primaryButton} mt-4 px-4 py-2 text-sm font-bold disabled:opacity-60`}
                      >
                        {isPending ? 'Creating...' : 'Create invite link'}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="mt-4">
                    <button
                      type="button"
                      onClick={leave}
                      disabled={isPending}
                      className={`${styles.secondaryAction} w-full px-4 py-3 text-sm font-bold`}
                    >
                      {isPending ? 'Leaving...' : 'Leave project'}
                    </button>
                    <p className="mt-2 text-xs">Your units stay yours and move to a new project of your own.</p>
                  </div>
                )}
              </section>
            </div>,
            document.body
          )
        : null}
    </>
  )
}
