import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { createClient, getSessionUser } from '../../utils/supabase/server'
import { getBitzBoxItems } from './bitz-data'
import BitzBoxView from './bitz-box-view'

export const metadata: Metadata = {
  title: 'The Bitz Box',
}

export default async function BitzBoxPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { shared, again } = await searchParams
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) redirect(`/login?next=${encodeURIComponent('/bitz-box')}`)

  const items = await getBitzBoxItems(supabase, user.id)
  const sharedKind = shared === 'link' || shared === 'note' || shared === 'failed' ? shared : null
  return <BitzBoxView items={items} shared={sharedKind ? { kind: sharedKind, again: again === '1' } : null} />
}
