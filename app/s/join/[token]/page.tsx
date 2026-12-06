import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { createClient, getSessionUser } from '@/utils/supabase/server'
import { lookupInvite } from '@/lib/group-projects/server'
import { joinGroupProjectAction } from '@/app/projects/[id]/group-actions'
import SubmitButton from '@/app/components/SubmitButton'

type JoinPageProps = {
  params: Promise<{ token: string }>
  searchParams: Promise<{ error?: string }>
}

export const metadata: Metadata = {
  title: 'Join a group project · Obsidian Gallery',
  robots: { index: false, follow: false },
}

const reasonText = {
  expired: 'This invite link has expired. Ask the host for a new one.',
  revoked: 'This invite link was replaced. Ask the host for the new one.',
  full: 'This invite link has reached its limit. Ask the host for a new one.',
  closed: 'This project is no longer taking new members.',
} as const

// Landing page for a group project invite. Visitors see what they're joining
// and log in; signed-in users join and go straight to adding their unit.
export default async function JoinGroupProjectPage({ params, searchParams }: JoinPageProps) {
  const [{ token }, query] = await Promise.all([params, searchParams])
  const supabase = await createClient()
  const [user, lookup] = await Promise.all([getSessionUser(supabase), lookupInvite(token)])

  if (!lookup) {
    return (
      <JoinShell>
        <h1 className="text-2xl font-black text-white">Invite not found</h1>
        <p className="mt-3 text-sm text-white/70">
          This link doesn&apos;t open a group project. Check the link with the person who shared it.
        </p>
      </JoinShell>
    )
  }

  const { project } = lookup
  const loginHref = `/login?next=${encodeURIComponent(`/s/join/${token}`)}&preview=1`

  return (
    <JoinShell>
      <div className="relative -mx-5 -mt-5 mb-5 h-48 overflow-hidden rounded-t-[10px] bg-black">
        {project.imageUrl ? (
          <Image src={project.imageUrl} alt="" fill sizes="480px" className="object-cover" priority />
        ) : null}
        <div className="absolute inset-0 bg-gradient-to-b from-black/10 to-black/80" />
        <div className="absolute bottom-4 left-5 right-5">
          <p className="text-[11px] font-black uppercase tracking-[0.14em] text-[color:var(--og-brass-500)]">
            Group project
          </p>
          <h1 className="mt-1 text-2xl font-black leading-tight text-white">{project.name}</h1>
        </div>
      </div>

      <p className="text-sm text-white/80">
        Hosted by <strong className="text-white">{project.hostName}</strong> ·{' '}
        {project.memberCount} {project.memberCount === 1 ? 'member' : 'members'}
      </p>
      {project.description ? (
        <p className="mt-3 whitespace-pre-line text-sm leading-6 text-white/70">{project.description}</p>
      ) : null}

      <p className="mt-4 text-sm leading-6 text-white/70">
        Join to add your own units to this project. Your units stay yours: you control them, and
        everyone in the project can see them.
      </p>

      {query.error ? (
        <p className="mt-4 rounded-[8px] border border-red-400/40 bg-red-500/10 p-3 text-sm text-red-100">
          {query.error}
        </p>
      ) : null}

      {!lookup.usable && lookup.reason ? (
        <p className="mt-4 rounded-[8px] border border-white/15 bg-white/5 p-3 text-sm text-white/80">
          {reasonText[lookup.reason]}
        </p>
      ) : user ? (
        <form action={joinGroupProjectAction} className="mt-5">
          <input type="hidden" name="token" value={token} />
          <SubmitButton
            idleText="Join and add my unit"
            pendingText="Joining..."
            className="w-full rounded-[8px] bg-[color:var(--og-brass-500)] px-5 py-3 text-base font-black text-black"
          />
        </form>
      ) : (
        <Link
          href={loginHref}
          className="mt-5 block w-full rounded-[8px] bg-[color:var(--og-brass-500)] px-5 py-3 text-center text-base font-black text-black"
        >
          Log in to join
        </Link>
      )}
    </JoinShell>
  )
}

function JoinShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-start justify-center bg-[#081018] px-4 pb-16 pt-10">
      <section className="w-full max-w-md overflow-hidden rounded-[10px] border border-white/10 bg-[#111821] p-5 shadow-[0_14px_40px_rgba(0,0,0,0.35)]">
        {children}
      </section>
    </main>
  )
}
