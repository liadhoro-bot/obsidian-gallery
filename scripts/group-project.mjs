// Admin tool for group projects (users can't create them in the app).
//
//   node --env-file=.env.local scripts/group-project.mjs create --host <email|user id> --name "Workshop name" [--description "..."] [--event <community_events id>]
//   node --env-file=.env.local scripts/group-project.mjs convert --project <project id>
//   node --env-file=.env.local scripts/group-project.mjs invite --project <project id>      (new link; the old one stops working)
//   node --env-file=.env.local scripts/group-project.mjs status --project <project id> --set open|closed|archived
//   node --env-file=.env.local scripts/group-project.mjs show --project <project id>
//
// Writes only with --apply; without it the script prints what it would do.
// --site sets the base URL for printed invite links (default: production).

import { randomBytes } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const args = process.argv.slice(2)
const command = args[0]
function option(name) {
  const index = args.indexOf(`--${name}`)
  return index > -1 ? args[index + 1] : undefined
}
const apply = args.includes('--apply')
const site = (option('site') || 'https://obsidian-gallery-v3.vercel.app').replace(/\/$/, '')

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})

async function checked(query) {
  const { data, error } = await query
  if (error) throw error
  return data
}

async function resolveUser(value) {
  if (!value) throw new Error('--host is required')
  if (/^[0-9a-f-]{36}$/i.test(value)) {
    const profile = await checked(db.from('profiles').select('id, display_name, email').eq('id', value).maybeSingle())
    if (!profile) throw new Error(`No profile ${value}`)
    return profile
  }
  const profile = await checked(
    db.from('profiles').select('id, display_name, email').ilike('email', value).maybeSingle()
  )
  if (!profile) throw new Error(`No profile with email ${value}`)
  return profile
}

async function getProject(id) {
  if (!id) throw new Error('--project is required')
  const project = await checked(
    db.from('projects').select('id, name, user_id, kind, group_status, event_id').eq('id', id).maybeSingle()
  )
  if (!project) throw new Error(`No project ${id}`)
  return project
}

async function makeGroup(project) {
  await checked(db.from('projects').update({ kind: 'group', group_status: 'open' }).eq('id', project.id))
  await checked(
    db.from('project_members').upsert(
      { project_id: project.id, user_id: project.user_id, role: 'host', status: 'active' },
      { onConflict: 'project_id,user_id' }
    )
  )
}

async function newInvite(project) {
  await checked(
    db.from('project_invites').update({ revoked_at: new Date().toISOString() }).eq('project_id', project.id).is('revoked_at', null)
  )
  const token = randomBytes(18).toString('base64url')
  await checked(db.from('project_invites').insert({ project_id: project.id, token, created_by: project.user_id }))
  return `${site}/s/join/${token}`
}

async function show(projectId) {
  const project = await getProject(projectId)
  const [members, invites, links] = await Promise.all([
    checked(db.from('project_members').select('user_id, role, status, joined_at').eq('project_id', projectId)),
    checked(db.from('project_invites').select('token, use_count, revoked_at, created_at').eq('project_id', projectId).order('created_at', { ascending: false })),
    checked(db.from('unit_projects').select('unit_id, user_id, hidden_by_host').eq('project_id', projectId)),
  ])
  const live = invites.find((invite) => !invite.revoked_at)
  console.log({
    project: { id: project.id, name: project.name, kind: project.kind, status: project.group_status, host: project.user_id },
    members: members.length,
    activeMembers: members.filter((member) => member.status === 'active').length,
    units: links.filter((link) => !link.hidden_by_host).length,
    inviteLink: live ? `${site}/s/join/${live.token}` : null,
    inviteUses: live?.use_count ?? 0,
  })
}

if (command === 'create') {
  const host = await resolveUser(option('host'))
  const name = option('name')
  if (!name) throw new Error('--name is required')
  const plan = {
    user_id: host.id,
    name,
    description: option('description') ?? null,
    kind: 'group',
    group_status: 'open',
    event_id: option('event') ?? null,
  }
  console.log('Create group project', { ...plan, host: host.display_name || host.email })
  if (!apply) process.exit(console.log('Dry run. Add --apply to write.'))
  const project = await checked(db.from('projects').insert(plan).select('id, name, user_id').single())
  await makeGroup(project)
  console.log('Created', project.id)
  console.log('Invite link:', await newInvite(project))
} else if (command === 'convert') {
  const project = await getProject(option('project'))
  console.log('Convert to group project', { id: project.id, name: project.name, host: project.user_id, kind: project.kind })
  if (!apply) process.exit(console.log('Dry run. Add --apply to write.'))
  await makeGroup(project)
  console.log('Invite link:', await newInvite(project))
} else if (command === 'invite') {
  const project = await getProject(option('project'))
  if (project.kind !== 'group') throw new Error('Not a group project; run convert first')
  if (!apply) process.exit(console.log('Dry run: would replace the invite link. Add --apply to write.'))
  console.log('Invite link:', await newInvite(project))
} else if (command === 'status') {
  const project = await getProject(option('project'))
  const next = option('set')
  if (!['open', 'closed', 'archived'].includes(next)) throw new Error('--set must be open, closed or archived')
  console.log(`Status ${project.group_status} -> ${next} for ${project.name}`)
  if (!apply) process.exit(console.log('Dry run. Add --apply to write.'))
  await checked(db.from('projects').update({ group_status: next }).eq('id', project.id))
  console.log('Done')
} else if (command === 'show') {
  await show(option('project'))
} else {
  console.log('Commands: create, convert, invite, status, show (see the top of this file)')
}
