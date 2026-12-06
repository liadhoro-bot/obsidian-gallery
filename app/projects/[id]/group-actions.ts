'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient, getSessionUser } from '../../../utils/supabase/server'
import { createServiceRoleClient } from '../../../utils/supabase/service-role'
import {
  getGroupProjectAccess,
  joinWithInvite,
  newInviteToken,
} from '../../../lib/group-projects/server'

async function requireUser() {
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) redirect('/login')
  return { supabase, user }
}

/** Join from /s/join/[token], then go straight to adding a unit. */
export async function joinGroupProjectAction(formData: FormData) {
  const token = String(formData.get('token') || '')
  const { user } = await requireUser()
  const result = await joinWithInvite(token, user.id)

  if (!result.ok) {
    redirect(`/s/join/${encodeURIComponent(token)}?error=${encodeURIComponent(result.error)}`)
  }

  revalidatePath('/projects')
  redirect(
    `/projects/${result.projectId}?tab=units&preview=1${result.alreadyMember ? '' : '&joined=1'}`
  )
}

async function requireHost(projectId: string) {
  const { user } = await requireUser()
  const access = await getGroupProjectAccess(projectId, user.id)
  if (!access || access.role !== 'host') throw new Error('Only the host can do that.')
  return { user, access }
}

/** Replaces the project's invite link with a fresh one (the old link stops working). */
export async function createGroupInviteAction(projectId: string) {
  const { user } = await requireHost(projectId)
  const db = createServiceRoleClient()

  await db
    .from('project_invites')
    .update({ revoked_at: new Date().toISOString() })
    .eq('project_id', projectId)
    .is('revoked_at', null)

  const token = newInviteToken()
  const { error } = await db.from('project_invites').insert({
    project_id: projectId,
    token,
    created_by: user.id,
  })
  if (error) throw new Error('Could not create an invite link.')

  revalidatePath(`/projects/${projectId}`)
  return { token }
}

export async function revokeGroupInviteAction(projectId: string) {
  await requireHost(projectId)
  await createServiceRoleClient()
    .from('project_invites')
    .update({ revoked_at: new Date().toISOString() })
    .eq('project_id', projectId)
    .is('revoked_at', null)
  revalidatePath(`/projects/${projectId}`)
}

/** Host takes a unit out of the project. The unit itself stays with its painter. */
export async function hideGroupEntryAction(projectId: string, unitId: string) {
  await requireHost(projectId)
  const { error } = await createServiceRoleClient()
    .from('unit_projects')
    .update({ hidden_by_host: true })
    .eq('project_id', projectId)
    .eq('unit_id', unitId)
  if (error) throw new Error('Could not remove the unit from the project.')
  revalidatePath(`/projects/${projectId}`)
}

/** A member leaves: their units stay theirs and are taken out of the project. */
export async function leaveGroupProjectAction(projectId: string) {
  const { supabase, user } = await requireUser()
  const access = await getGroupProjectAccess(projectId, user.id)
  if (!access || access.role !== 'member') throw new Error('You are not a member of this project.')

  // units.project_id can't be null, so the member's units move into a new
  // personal project named after the group instead of being orphaned.
  const [{ data: myUnits }, { data: groupProject }] = await Promise.all([
    supabase.from('units').select('id').eq('project_id', projectId).eq('user_id', user.id),
    createServiceRoleClient().from('projects').select('name').eq('id', projectId).maybeSingle(),
  ])
  const unitIds = (myUnits ?? []).map((unit) => unit.id as string)

  if (unitIds.length > 0) {
    const { data: personal, error: projectError } = await supabase
      .from('projects')
      .insert({
        user_id: user.id,
        name: `${(groupProject as { name: string | null } | null)?.name || 'Group project'} (my units)`,
        description: 'Your units from a group project you left.',
      })
      .select('id')
      .single()
    if (projectError || !personal) throw new Error('Could not move your units out of the project.')

    const { error: moveError } = await supabase
      .from('units')
      .update({ project_id: personal.id })
      .in('id', unitIds)
      .eq('user_id', user.id)
    if (moveError) throw new Error('Could not move your units out of the project.')

    await supabase.from('unit_projects').upsert(
      unitIds.map((unitId) => ({ unit_id: unitId, project_id: personal.id, user_id: user.id })),
      { onConflict: 'unit_id,project_id' }
    )
  }

  const { error: unlinkError } = await supabase
    .from('unit_projects')
    .delete()
    .eq('project_id', projectId)
    .eq('user_id', user.id)
  if (unlinkError) throw new Error('Could not take your units out of the project.')

  await createServiceRoleClient()
    .from('project_members')
    .update({ status: 'left', updated_at: new Date().toISOString() })
    .eq('project_id', projectId)
    .eq('user_id', user.id)

  revalidatePath('/projects')
  redirect('/projects?preview=1')
}
