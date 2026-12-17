import 'server-only'

import { randomBytes } from 'crypto'
import { createServiceRoleClient } from '../../utils/supabase/service-role'
import { isProgressImage } from '../../app/bitz-box/bitz-types'

// Group projects: one project shared by a host and the members who joined it
// through an invite link. Units stay owned by their painter; members can only
// read each other's units. Every read of other people's rows happens here,
// after a membership check, with the service role (the units/images RLS stays
// owner-only). See supabase/migrations/20261206120000_add_group_projects.sql.

export type GroupRole = 'host' | 'member'
export type GroupStatus = 'open' | 'closed' | 'archived'

export type GroupProjectAccess = {
  projectId: string
  role: GroupRole
  status: GroupStatus
  hostId: string
  hostName: string
  memberCount: number
  eventId: string | null
}

export type GroupProjectUnit = {
  id: string
  name: string
  notes: string | null
  deadline: string | null
  updated_at: string
  created_at: string | null
  ownerId: string
  ownerName: string
  ownerAvatarUrl: string | null
  isMine: boolean
  progressPercent: number
  imageUrl: string | null
}

export type GroupInvite = {
  id: string
  token: string
  expiresAt: string | null
  maxUses: number | null
  useCount: number
}

type ProfileRow = {
  id: string
  display_name: string | null
  username: string | null
  avatar_url: string | null
}

function profileName(profile: ProfileRow | undefined) {
  return profile?.display_name?.trim() || profile?.username?.trim() || 'Painter'
}

async function getProfiles(ids: string[]) {
  const map = new Map<string, ProfileRow>()
  if (ids.length === 0) return map
  const { data } = await createServiceRoleClient()
    .from('profiles')
    .select('id, display_name, username, avatar_url')
    .in('id', ids)
  for (const row of (data ?? []) as ProfileRow[]) map.set(row.id, row)
  return map
}

/**
 * The viewer's access to a group project, or null when the project is not a
 * group project or the viewer is neither its host nor an active member.
 */
export async function getGroupProjectAccess(
  projectId: string,
  userId: string
): Promise<GroupProjectAccess | null> {
  const db = createServiceRoleClient()
  const [projectResult, membershipResult, countResult] = await Promise.all([
    db
      .from('projects')
      .select('id, user_id, kind, group_status, event_id')
      .eq('id', projectId)
      .maybeSingle(),
    db
      .from('project_members')
      .select('role, status')
      .eq('project_id', projectId)
      .eq('user_id', userId)
      .maybeSingle(),
    db
      .from('project_members')
      .select('user_id', { count: 'exact', head: true })
      .eq('project_id', projectId)
      .eq('status', 'active'),
  ])

  const project = projectResult.data as {
    id: string
    user_id: string
    kind: string | null
    group_status: GroupStatus | null
    event_id: string | null
  } | null
  if (!project || project.kind !== 'group') return null

  const isHost = project.user_id === userId
  const membership = membershipResult.data as { role: GroupRole; status: string } | null
  if (!isHost && membership?.status !== 'active') return null

  const profiles = await getProfiles([project.user_id])

  return {
    projectId: project.id,
    role: isHost ? 'host' : 'member',
    status: project.group_status ?? 'open',
    hostId: project.user_id,
    hostName: profileName(profiles.get(project.user_id)),
    memberCount: countResult.count ?? 0,
    eventId: project.event_id,
  }
}

const progressKeys = ['assembled', 'primed', 'initial_paints', 'fine_details', 'base_rim']

function progressFromSteps(steps: Array<{ step_key: string | null; status: string | null }>) {
  const done = new Set(
    steps.filter((step) => step.status === 'done' && step.step_key).map((step) => step.step_key)
  )
  if (done.has('done')) return 100
  return progressKeys.filter((key) => done.has(key)).length * 20
}

/**
 * Every visible unit in a group project, from every active member (and the
 * host). The viewer's own units come first. Call only after
 * getGroupProjectAccess has confirmed the viewer may see the project.
 */
export async function getGroupProjectUnits(
  access: GroupProjectAccess,
  viewerId: string
): Promise<GroupProjectUnit[]> {
  const db = createServiceRoleClient()
  const [linksResult, membersResult] = await Promise.all([
    db
      .from('unit_projects')
      .select('unit_id, user_id, hidden_by_host')
      .eq('project_id', access.projectId),
    db
      .from('project_members')
      .select('user_id')
      .eq('project_id', access.projectId)
      .eq('status', 'active'),
  ])

  // Units of people who left or were removed drop out of the project view,
  // even if their unit_projects row is still there.
  const activeUserIds = new Set<string>([
    access.hostId,
    ...((membersResult.data ?? []) as Array<{ user_id: string }>).map((row) => row.user_id),
  ])
  const unitIds = ((linksResult.data ?? []) as Array<{
    unit_id: string
    user_id: string
    hidden_by_host: boolean | null
  }>)
    .filter((link) => !link.hidden_by_host && activeUserIds.has(link.user_id))
    .map((link) => link.unit_id)

  if (unitIds.length === 0) return []

  const { data: unitRows, error } = await db
    .from('units')
    .select('id, name, notes, deadline, updated_at, created_at, user_id, is_active')
    .in('id', unitIds)
    .eq('is_active', true)
  if (error) throw error

  const units = (unitRows ?? []) as Array<{
    id: string
    name: string | null
    notes: string | null
    deadline: string | null
    updated_at: string
    created_at: string | null
    user_id: string
  }>
  // A unit_projects row could name someone else's unit; only trust links
  // whose unit really belongs to an active member.
  const visible = units.filter((unit) => activeUserIds.has(unit.user_id))
  const ids = visible.map((unit) => unit.id)
  if (ids.length === 0) return []

  const [stepsResult, imagesResult, profiles] = await Promise.all([
    db.from('unit_progress_steps').select('unit_id, step_key, status').in('unit_id', ids),
    db
      .from('image_assets')
      .select('entity_id, image_url, is_featured, created_at')
      .eq('entity_type', 'unit')
      .in('entity_id', ids)
      .order('is_featured', { ascending: false })
      .order('created_at', { ascending: false }),
    getProfiles(Array.from(new Set(visible.map((unit) => unit.user_id)))),
  ])

  const stepsByUnit = new Map<string, Array<{ step_key: string | null; status: string | null }>>()
  for (const step of (stepsResult.data ?? []) as Array<{
    unit_id: string
    step_key: string | null
    status: string | null
  }>) {
    stepsByUnit.set(step.unit_id, [...(stepsByUnit.get(step.unit_id) ?? []), step])
  }

  const imageByUnit = new Map<string, string>()
  for (const image of (imagesResult.data ?? []) as Array<{ entity_id: string; image_url: string }>) {
    if (!imageByUnit.has(image.entity_id)) imageByUnit.set(image.entity_id, image.image_url)
  }

  return visible
    .map((unit) => {
      const profile = profiles.get(unit.user_id)
      return {
        id: unit.id,
        name: unit.name || 'Untitled Unit',
        // Unit notes are private to their painter.
        notes: unit.user_id === viewerId ? unit.notes : null,
        deadline: unit.deadline,
        updated_at: unit.updated_at,
        created_at: unit.created_at,
        ownerId: unit.user_id,
        ownerName: profileName(profile),
        ownerAvatarUrl: profile?.avatar_url ?? null,
        isMine: unit.user_id === viewerId,
        progressPercent: progressFromSteps(stepsByUnit.get(unit.id) ?? []),
        imageUrl: imageByUnit.get(unit.id) ?? null,
      }
    })
    .sort((a, b) => {
      if (a.isMine !== b.isMine) return a.isMine ? -1 : 1
      if (a.ownerName !== b.ownerName && !a.isMine) return a.ownerName.localeCompare(b.ownerName)
      return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
    })
}

export type GroupEntryDetail = {
  unit: GroupProjectUnit
  modelCount: number | null
  stages: Array<{ key: string; label: string; done: boolean }>
  images: Array<{ id: string; url: string; alt: string | null }>
  paints: Array<{ name: string; brand: string | null; hex: string | null }>
}

/** One unit of a group project, read-only, for members who don't own it. */
export async function getGroupEntryDetail(
  access: GroupProjectAccess,
  viewerId: string,
  unitId: string
): Promise<GroupEntryDetail | null> {
  const unit = (await getGroupProjectUnits(access, viewerId)).find((entry) => entry.id === unitId)
  if (!unit) return null

  const db = createServiceRoleClient()
  const [unitResult, stepsResult, imagesResult, paintsResult] = await Promise.all([
    db.from('units').select('model_count').eq('id', unitId).maybeSingle(),
    db
      .from('unit_progress_steps')
      .select('step_key, step_label, step_order, status')
      .eq('unit_id', unitId)
      .order('step_order', { ascending: true }),
    db
      .from('image_assets')
      .select('id, image_url, alt_text, is_featured, sort_order, created_at')
      .eq('entity_type', 'unit')
      .eq('entity_id', unitId)
      .order('is_featured', { ascending: false })
      .order('created_at', { ascending: false }),
    db
      .from('unit_stage_paints')
      .select(`
        sort_order,
        catalog_paint:paint_catalog ( name, brand, hex_approx ),
        custom_paint:paints ( name, manufacturer, color_hex )
      `)
      .eq('unit_id', unitId)
      .order('sort_order', { ascending: true }),
  ])

  const seen = new Set<string>()
  const paints: GroupEntryDetail['paints'] = []
  for (const row of (paintsResult.data ?? []) as Array<{
    catalog_paint: unknown
    custom_paint: unknown
  }>) {
    const catalog = (Array.isArray(row.catalog_paint) ? row.catalog_paint[0] : row.catalog_paint) as
      | { name: string | null; brand: string | null; hex_approx: string | null }
      | null
    const custom = (Array.isArray(row.custom_paint) ? row.custom_paint[0] : row.custom_paint) as
      | { name: string | null; manufacturer: string | null; color_hex: string | null }
      | null
    const paint = catalog
      ? { name: catalog.name || 'Paint', brand: catalog.brand, hex: catalog.hex_approx }
      : custom
        ? { name: custom.name || 'Paint', brand: custom.manufacturer, hex: custom.color_hex }
        : null
    if (!paint) continue
    const key = `${paint.brand ?? ''}|${paint.name}`
    if (seen.has(key)) continue
    seen.add(key)
    paints.push(paint)
  }

  return {
    unit,
    modelCount: (unitResult.data as { model_count: number | null } | null)?.model_count ?? null,
    stages: ((stepsResult.data ?? []) as Array<{
      step_key: string
      step_label: string | null
      status: string | null
    }>).map((step) => ({
      key: step.step_key,
      label: step.step_label || step.step_key,
      done: step.status === 'done',
    })),
    images: ((imagesResult.data ?? []) as Array<{
      id: string
      image_url: string
      alt_text: string | null
    }>).map((image) => ({ id: image.id, url: image.image_url, alt: image.alt_text })),
    paints,
  }
}

export type GroupProjectDetails = {
  project: { id: string; name: string | null; description: string | null }
  coverImageUrl: string | null
  images: Array<{ id: string; url: string; alt: string | null; progress: boolean }>
  notes: Array<{ id: string; body: string; created_at: string }>
  palette: { name: string | null; paints: Array<{ name: string; hex: string | null }> } | null
}

/**
 * The host's project content (description, palette, notes, gallery) for a
 * member's read-only Details tab. The host shares content by adding it to the
 * project as usual.
 */
export async function getGroupProjectDetails(access: GroupProjectAccess): Promise<GroupProjectDetails | null> {
  const db = createServiceRoleClient()
  const { data: project } = await db
    .from('projects')
    .select('id, name, description, theme_id')
    .eq('id', access.projectId)
    .maybeSingle()
  if (!project) return null

  const row = project as { id: string; name: string | null; description: string | null; theme_id: string | null }
  const [imagesResult, notesResult, themeResult] = await Promise.all([
    db
      .from('image_assets')
      .select('id, image_url, alt_text, is_featured, sort_order, created_at, gallery_kind, unit_session_id')
      .eq('entity_type', 'project')
      .eq('entity_id', access.projectId)
      .eq('user_id', access.hostId)
      .order('sort_order', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: true }),
    db
      .from('unit_notes')
      .select('id, body, created_at')
      .eq('project_id', access.projectId)
      .eq('user_id', access.hostId)
      .order('created_at', { ascending: false })
      .limit(50),
    row.theme_id
      ? db
          .from('themes')
          .select(`
            name,
            theme_paints (
              sort_order,
              catalog_paint:paint_catalog ( name, hex_approx ),
              custom_paint:paints ( name, color_hex )
            )
          `)
          .eq('id', row.theme_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ])

  const images = (imagesResult.data ?? []) as Array<{
    id: string
    image_url: string
    alt_text: string | null
    is_featured: boolean | null
    gallery_kind: string | null
    unit_session_id: string | null
  }>
  const cover = images.find((image) => image.is_featured) ?? images[0] ?? null

  const theme = themeResult.data as {
    name: string | null
    theme_paints: Array<{ sort_order: number | null; catalog_paint: unknown; custom_paint: unknown }> | null
  } | null
  const palette = theme
    ? {
        name: theme.name,
        paints: [...(theme.theme_paints ?? [])]
          .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
          .map((paint) => {
            const catalog = (Array.isArray(paint.catalog_paint) ? paint.catalog_paint[0] : paint.catalog_paint) as
              | { name: string | null; hex_approx: string | null }
              | null
            const custom = (Array.isArray(paint.custom_paint) ? paint.custom_paint[0] : paint.custom_paint) as
              | { name: string | null; color_hex: string | null }
              | null
            const source = catalog ?? (custom ? { name: custom.name, hex_approx: custom.color_hex } : null)
            return source ? { name: source.name || 'Paint', hex: source.hex_approx } : null
          })
          .filter((paint): paint is { name: string; hex: string | null } => paint !== null),
      }
    : null

  return {
    project: { id: row.id, name: row.name, description: row.description },
    coverImageUrl: cover?.image_url ?? null,
    images: images.map((image) => ({
      id: image.id,
      url: image.image_url,
      alt: image.alt_text,
      progress: isProgressImage(image),
    })),
    notes: (notesResult.data ?? []) as Array<{ id: string; body: string; created_at: string }>,
    palette,
  }
}

export type GroupProjectSummary = {
  id: string
  name: string
  description: string | null
  imageUrl: string | null
  status: GroupStatus
  hostId: string
  hostName: string
  memberCount: number
  role: GroupRole
}

async function summarize(
  projectIds: string[],
  roleFor: (project: { id: string; user_id: string }) => GroupRole
): Promise<GroupProjectSummary[]> {
  if (projectIds.length === 0) return []
  const db = createServiceRoleClient()
  const { data: projects } = await db
    .from('projects')
    .select('id, name, description, user_id, kind, group_status, created_at')
    .in('id', projectIds)
    .eq('kind', 'group')
    .order('created_at', { ascending: false })

  const rows = (projects ?? []) as Array<{
    id: string
    name: string | null
    description: string | null
    user_id: string
    group_status: GroupStatus | null
  }>
  if (rows.length === 0) return []

  const ids = rows.map((row) => row.id)
  const [membersResult, imagesResult, profiles] = await Promise.all([
    db.from('project_members').select('project_id').in('project_id', ids).eq('status', 'active'),
    db
      .from('image_assets')
      .select('entity_id, image_url, is_featured, created_at, user_id')
      .eq('entity_type', 'project')
      .in('entity_id', ids)
      .order('is_featured', { ascending: false })
      .order('created_at', { ascending: true }),
    getProfiles(Array.from(new Set(rows.map((row) => row.user_id)))),
  ])

  const counts = new Map<string, number>()
  for (const row of (membersResult.data ?? []) as Array<{ project_id: string }>) {
    counts.set(row.project_id, (counts.get(row.project_id) ?? 0) + 1)
  }
  const hostByProject = new Map(rows.map((row) => [row.id, row.user_id]))
  const images = new Map<string, string>()
  for (const image of (imagesResult.data ?? []) as Array<{
    entity_id: string
    image_url: string
    user_id: string
  }>) {
    // The cover is the host's project image, not a member's upload.
    if (images.has(image.entity_id) || hostByProject.get(image.entity_id) !== image.user_id) continue
    images.set(image.entity_id, image.image_url)
  }

  return rows.map((row) => ({
    id: row.id,
    name: row.name || 'Untitled Project',
    description: row.description,
    imageUrl: images.get(row.id) ?? null,
    status: row.group_status ?? 'open',
    hostId: row.user_id,
    hostName: profileName(profiles.get(row.user_id)),
    memberCount: counts.get(row.id) ?? 0,
    role: roleFor(row),
  }))
}

/**
 * Group projects for the Projects folder: the ones this user hosts and the
 * ones they joined. ownedProjectIds are the user's own project ids; hosted
 * group projects among them get group info, joined ones are added. Archived
 * ones are left out, so archiving hides a project without deleting it.
 */
export async function getGroupProjectsForUser(userId: string, ownedProjectIds: string[]) {
  const db = createServiceRoleClient()
  const { data } = await db
    .from('project_members')
    .select('project_id')
    .eq('user_id', userId)
    .eq('status', 'active')

  const joinedIds = ((data ?? []) as Array<{ project_id: string }>).map((row) => row.project_id)
  const ids = Array.from(new Set([...ownedProjectIds, ...joinedIds]))
  const projects = await summarize(ids, (project) => (project.user_id === userId ? 'host' : 'member'))
  return projects.filter((project) => project.status !== 'archived')
}

export type InviteLookup = {
  invite: { id: string; projectId: string }
  project: GroupProjectSummary
  usable: boolean
  reason: 'expired' | 'revoked' | 'full' | 'closed' | null
}

/** The project an invite token opens, and whether the token can still be used. */
export async function lookupInvite(token: string): Promise<InviteLookup | null> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null
  const db = createServiceRoleClient()
  const { data } = await db
    .from('project_invites')
    .select('id, project_id, expires_at, max_uses, use_count, revoked_at')
    .eq('token', token)
    .maybeSingle()

  const invite = data as {
    id: string
    project_id: string
    expires_at: string | null
    max_uses: number | null
    use_count: number
    revoked_at: string | null
  } | null
  if (!invite) return null

  const [project] = await summarize([invite.project_id], () => 'member')
  if (!project) return null

  const reason: InviteLookup['reason'] = invite.revoked_at
    ? 'revoked'
    : invite.expires_at && new Date(invite.expires_at).getTime() < Date.now()
      ? 'expired'
      : invite.max_uses !== null && invite.use_count >= invite.max_uses
        ? 'full'
        : project.status !== 'open'
          ? 'closed'
          : null

  return {
    invite: { id: invite.id, projectId: invite.project_id },
    project,
    usable: reason === null,
    reason,
  }
}

export type JoinResult =
  | { ok: true; projectId: string; alreadyMember: boolean }
  | { ok: false; error: string }

/** Adds the user to the invite's project. Rejoining after leaving is allowed; a removed member stays out. */
export async function joinWithInvite(token: string, userId: string): Promise<JoinResult> {
  const lookup = await lookupInvite(token)
  if (!lookup) return { ok: false, error: 'This invite link is not valid.' }

  const { invite, project } = lookup
  if (project.hostId === userId) return { ok: true, projectId: project.id, alreadyMember: true }

  const db = createServiceRoleClient()
  const { data: existing } = await db
    .from('project_members')
    .select('status')
    .eq('project_id', project.id)
    .eq('user_id', userId)
    .maybeSingle()
  const existingStatus = (existing as { status: string } | null)?.status

  if (existingStatus === 'active') return { ok: true, projectId: project.id, alreadyMember: true }
  if (existingStatus === 'removed') {
    return { ok: false, error: 'The host removed you from this project.' }
  }
  if (!lookup.usable) {
    return {
      ok: false,
      error:
        lookup.reason === 'closed'
          ? 'This project is no longer taking new members.'
          : 'This invite link has expired.',
    }
  }

  const { error } = await db.from('project_members').upsert(
    {
      project_id: project.id,
      user_id: userId,
      role: 'member',
      status: 'active',
      invite_id: invite.id,
      joined_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'project_id,user_id' }
  )
  if (error) return { ok: false, error: 'Could not join the project. Try again.' }

  // Not atomic, but use_count only enforces a soft cap set by the host.
  const { data: current } = await db
    .from('project_invites')
    .select('use_count')
    .eq('id', invite.id)
    .maybeSingle()
  await db
    .from('project_invites')
    .update({ use_count: ((current as { use_count: number } | null)?.use_count ?? 0) + 1 })
    .eq('id', invite.id)

  return { ok: true, projectId: project.id, alreadyMember: false }
}

export function newInviteToken() {
  return randomBytes(18).toString('base64url')
}

/** The newest usable invite for a project (host view). */
export async function getActiveInvite(projectId: string): Promise<GroupInvite | null> {
  const { data } = await createServiceRoleClient()
    .from('project_invites')
    .select('id, token, expires_at, max_uses, use_count, revoked_at')
    .eq('project_id', projectId)
    .is('revoked_at', null)
    .order('created_at', { ascending: false })
    .limit(5)

  const now = Date.now()
  const invite = ((data ?? []) as Array<{
    id: string
    token: string
    expires_at: string | null
    max_uses: number | null
    use_count: number
  }>).find(
    (row) =>
      (!row.expires_at || new Date(row.expires_at).getTime() > now) &&
      (row.max_uses === null || row.use_count < row.max_uses)
  )

  return invite
    ? {
        id: invite.id,
        token: invite.token,
        expiresAt: invite.expires_at,
        maxUses: invite.max_uses,
        useCount: invite.use_count,
      }
    : null
}

/**
 * Group projects the user joined as a member (not ones they host, which they
 * own anyway), for the unit page's project picker.
 */
export async function getJoinedGroupProjectChoices(
  userId: string
): Promise<Array<{ id: string; name: string | null; group_status: GroupStatus }>> {
  const db = createServiceRoleClient()
  const { data } = await db
    .from('project_members')
    .select('project_id')
    .eq('user_id', userId)
    .eq('status', 'active')
    .eq('role', 'member')
  const ids = ((data ?? []) as Array<{ project_id: string }>).map((row) => row.project_id)
  if (!ids.length) return []
  const { data: projects } = await db
    .from('projects')
    .select('id, name, group_status, user_id')
    .in('id', ids)
    .eq('kind', 'group')
  return ((projects ?? []) as Array<{ id: string; name: string | null; group_status: GroupStatus; user_id: string }>)
    .filter((project) => project.user_id !== userId)
    .map(({ id, name, group_status }) => ({ id, name, group_status }))
}
