'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '../../utils/supabase/server'
import {
  completeOnboardingAction,
  completeOnboardingActions,
} from '../../lib/onboarding/completion'
import {
  getSafeImageExtension,
  validateGalleryImageFile,
} from '../../utils/images/gallery-upload'
import { captureServerEvent } from '../../utils/analytics/server'
import { checkPlanLimit } from '../../lib/plan/limits'
import { getGroupProjectAccess } from '../../lib/group-projects/server'
import { planLimitSearchParams, type PlanLimitHit } from '../../lib/plan/limit-types'

const IMAGE_BUCKET = 'obsidian-images'

export type CreateProjectsPageProjectResult =
  | {
      ok: true
      projectId: string
    }
  | {
      ok: false
      error: string
      /** Set when a free-plan limit blocked it; the client opens the upgrade prompt. */
      limit?: PlanLimitHit
    }

export type CreateProjectsPageUnitResult =
  | {
      ok: true
      unitId: string
    }
  | {
      ok: false
      error: string
      limit?: PlanLimitHit
    }

function limitResult(limit: PlanLimitHit) {
  return { ok: false as const, error: 'Free plan limit reached.', limit }
}

export async function addProject(formData: FormData) {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  const name = formData.get('name')?.toString().trim()
  const descriptionRaw = formData.get('description')?.toString().trim()
  const imageFile = formData.get('image')

  if (!name) {
    throw new Error('Project name is required')
  }

  const projectLimit = await checkPlanLimit(supabase, user, 'active_projects')
  if (projectLimit) {
    redirect(`/projects?${planLimitSearchParams(projectLimit)}`)
  }

  const { data: newProject, error } = await supabase
    .from('projects')
    .insert([
      {
        user_id: user.id,
        name,
        description: descriptionRaw || null,
      },
    ])
    .select('id')
    .single()

  if (error || !newProject) {
    throw new Error(error?.message || 'Failed to create project')
  }

  if (imageFile instanceof File && imageFile.size > 0) {
    const validationError = validateGalleryImageFile(imageFile)

    if (validationError) {
      console.error('Skipping invalid project image:', validationError)
    } else {
      // The photo is optional context for the project; a flaky upload must
      // not fail project creation now that the project row already exists.
      try {
        const fileExt = getSafeImageExtension(imageFile.name)
        const fileName = `${Date.now()}-${crypto.randomUUID()}.${fileExt}`
        const filePath = `projects/${newProject.id}/${fileName}`

        const { error: uploadError } = await supabase.storage
          .from('obsidian-images')
          .upload(filePath, imageFile, {
            contentType: imageFile.type,
            upsert: false,
          })

        if (uploadError) {
          console.error('Project image upload failed:', uploadError)
        } else {
          const { data } = supabase.storage
            .from('obsidian-images')
            .getPublicUrl(filePath)

          const { error: imageError } = await supabase
            .from('image_assets')
            .insert({
              user_id: user.id,
              entity_type: 'project',
              entity_id: newProject.id,
              image_url: data.publicUrl,
              alt_text: name,
              is_featured: true,
              is_primary: true,
              storage_bucket: 'obsidian-images',
              storage_path: filePath,
            })

          if (imageError) {
            await supabase.storage.from('obsidian-images').remove([filePath])
            console.error('Failed to create project image asset:', imageError)
          }
        }
      } catch (uploadException) {
        console.error('Project image upload threw:', uploadException)
      }
    }
  }

  revalidatePath('/projects')

  await completeOnboardingAction({
    userId: user.id,
    actionKey: 'create_project',
    subjectProjectId: newProject.id,
  })

  await captureServerEvent({
    distinctId: user.id,
    event: 'project_created',
    properties: {
      project_id: newProject.id,
      has_image: imageFile instanceof File && imageFile.size > 0,
      source: 'add_project_form',
    },
  })

  redirect(`/projects/${newProject.id}`)
}

export async function createProjectsPageProjectAction(
  formData: FormData
): Promise<CreateProjectsPageProjectResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return {
      ok: false,
      error: 'You must be logged in to create a project.',
    }
  }

  const name = String(formData.get('name') || '').trim()
  const description = String(formData.get('description') || '').trim()
  const imageFile = formData.get('image')

  if (!name) {
    return {
      ok: false,
      error: 'Project name is required.',
    }
  }

  const imageValidationError =
    imageFile instanceof File && imageFile.size > 0
      ? validateGalleryImageFile(imageFile)
      : null

  if (imageValidationError) {
    console.error('Skipping invalid project image:', imageValidationError)
  }

  const projectLimit = await checkPlanLimit(supabase, user, 'active_projects')
  if (projectLimit) return limitResult(projectLimit)

  const { data: newProject, error } = await supabase
    .from('projects')
    .insert({
      user_id: user.id,
      name,
      description: description || null,
    })
    .select('id')
    .single()

  if (error || !newProject) {
    return {
      ok: false,
      error: error?.message || 'Could not create the project.',
    }
  }

  let persistedProjectImage = false

  if (imageFile instanceof File && imageFile.size > 0 && !imageValidationError) {
    // The photo is optional context for the project; a flaky upload must not
    // fail project creation now that the project row already exists.
    try {
      const fileExt = getSafeImageExtension(imageFile.name)
      const fileName = `${Date.now()}-${crypto.randomUUID()}.${fileExt}`
      const filePath = `projects/${newProject.id}/${fileName}`

      const { error: uploadError } = await supabase.storage
        .from(IMAGE_BUCKET)
        .upload(filePath, imageFile, {
          contentType: imageFile.type,
          upsert: false,
        })

      if (uploadError) {
        console.error('Project image upload failed:', uploadError)
      } else {
        const { data } = supabase.storage
          .from(IMAGE_BUCKET)
          .getPublicUrl(filePath)

        const { error: imageError } = await supabase
          .from('image_assets')
          .insert({
            user_id: user.id,
            entity_type: 'project',
            entity_id: newProject.id,
            image_url: data.publicUrl,
            alt_text: name,
            is_featured: true,
            is_primary: true,
            storage_bucket: IMAGE_BUCKET,
            storage_path: filePath,
          })

        if (imageError) {
          await supabase.storage.from(IMAGE_BUCKET).remove([filePath])
          console.error('Failed to create project image asset:', imageError)
        } else {
          persistedProjectImage = true
        }
      }
    } catch (uploadException) {
      console.error('Project image upload threw:', uploadException)
    }
  }

  await completeOnboardingAction({
    userId: user.id,
    actionKey: 'create_project',
    subjectProjectId: newProject.id,
  })

  await captureServerEvent({
    distinctId: user.id,
    event: 'project_created',
    properties: {
      project_id: newProject.id,
      has_image: persistedProjectImage,
      source: 'projects_page',
    },
  })

  revalidatePath('/dashboard')
  revalidatePath('/projects')
  revalidatePath(`/projects/${newProject.id}`)

  return {
    ok: true,
    projectId: newProject.id,
  }
}

export async function createProjectsPageUnitAction(
  formData: FormData
): Promise<CreateProjectsPageUnitResult> {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return {
      ok: false,
      error: 'You must be logged in to create a unit.',
    }
  }

  const name = String(formData.get('name') || '').trim()
  const projectId = String(formData.get('projectId') || '').trim()
  const newProjectName = String(formData.get('newProjectName') || '').trim()
  const deadline = String(formData.get('deadline') || '').trim() || null
  const imageFile = formData.get('image')
  let linkedProjectId =
    projectId && projectId !== 'new' && projectId !== 'unfiled' ? projectId : null
  let createdProjectId: string | null = null

  if (!name) {
    return {
      ok: false,
      error: 'Unit name is required.',
    }
  }

  if (!linkedProjectId && !newProjectName) {
    return {
      ok: false,
      error: 'Project name is required.',
    }
  }

  const imageValidationError =
    imageFile instanceof File && imageFile.size > 0
      ? validateGalleryImageFile(imageFile)
      : null

  if (imageValidationError) {
    console.error('Skipping invalid unit image:', imageValidationError)
  }

  const unitLimit = await checkPlanLimit(supabase, user, 'unfinished_units')
  if (unitLimit) return limitResult(unitLimit)

  if (!linkedProjectId) {
    const projectLimit = await checkPlanLimit(supabase, user, 'active_projects')
    if (projectLimit) return limitResult(projectLimit)
  }

  if (linkedProjectId) {
    const { data: project, error: projectError } = await supabase
      .from('projects')
      .select('id')
      .eq('id', linkedProjectId)
      .eq('user_id', user.id)
      .maybeSingle()

    if (projectError) {
      return {
        ok: false,
        error: projectError.message,
      }
    }

    if (!project) {
      // Members of a group project can add their own units to it while it's open.
      const groupAccess = await getGroupProjectAccess(linkedProjectId, user.id)
      if (!groupAccess) {
        return {
          ok: false,
          error: 'Choose a project you own.',
        }
      }
      if (groupAccess.status !== 'open') {
        return {
          ok: false,
          error: 'That group project is closed to new units.',
        }
      }
    }
  } else {
    const { data: newProject, error: projectError } = await supabase
      .from('projects')
      .insert({
        user_id: user.id,
        name: newProjectName,
        description: 'Created while adding a unit.',
      })
      .select('id')
      .single()

    if (projectError || !newProject) {
      return {
        ok: false,
        error: projectError?.message || 'Could not create the project.',
      }
    }

    linkedProjectId = newProject.id
    createdProjectId = newProject.id
  }

  const { data: unit, error: unitError } = await supabase
    .from('units')
    .insert({
      user_id: user.id,
      project_id: linkedProjectId,
      name,
      deadline,
      is_active: true,
      is_featured: true,
      status: 'active',
    })
    .select('id')
    .single()

  if (unitError || !unit) {
    return {
      ok: false,
      error: unitError?.message || 'Could not create the unit.',
    }
  }

  if (linkedProjectId) {
    const { error: linkError } = await supabase
      .from('unit_projects')
      .upsert(
        {
          unit_id: unit.id,
          project_id: linkedProjectId,
          user_id: user.id,
        },
        { onConflict: 'unit_id,project_id' }
      )

    if (linkError) {
      console.error('Failed to link projects page unit to project:', linkError)
    }
  }

  let persistedUnitImage = false

  if (imageFile instanceof File && imageFile.size > 0 && !imageValidationError) {
    // The photo is optional context for the unit; a flaky upload must not
    // fail unit creation now that the project/unit rows already exist.
    try {
      const fileExt = getSafeImageExtension(imageFile.name)
      const fileName = `${Date.now()}-${crypto.randomUUID()}.${fileExt}`
      const filePath = `units/${unit.id}/${fileName}`

      const { error: uploadError } = await supabase.storage
        .from(IMAGE_BUCKET)
        .upload(filePath, imageFile, {
          contentType: imageFile.type,
          upsert: false,
        })

      if (uploadError) {
        console.error('Unit image upload failed:', uploadError)
      } else {
        const { data } = supabase.storage
          .from(IMAGE_BUCKET)
          .getPublicUrl(filePath)

        const { error: imageError } = await supabase
          .from('image_assets')
          .insert({
            user_id: user.id,
            entity_type: 'unit',
            entity_id: unit.id,
            image_url: data.publicUrl,
            alt_text: name,
            is_featured: true,
            is_primary: true,
            sort_order: 0,
            storage_bucket: IMAGE_BUCKET,
            storage_path: filePath,
          })

        if (imageError) {
          await supabase.storage.from(IMAGE_BUCKET).remove([filePath])
          console.error('Failed to create unit image asset:', imageError)
        } else {
          persistedUnitImage = true
        }
      }
    } catch (uploadException) {
      console.error('Unit image upload threw:', uploadException)
    }
  }

  await completeOnboardingActions({
    userId: user.id,
    subjectProjectId: linkedProjectId,
    subjectUnitId: unit.id,
    actionKeys: [
      'create_unit',
      'name_unit',
      ...(createdProjectId ? ['create_project'] : []),
      ...(linkedProjectId ? ['add_project_unit'] : []),
      'set_unit_status',
      'add_unit_to_active_bench',
      'feature_unit',
    ],
  })

  await captureServerEvent({
    distinctId: user.id,
    event: 'unit_created',
    properties: {
      unit_id: unit.id,
      project_id: linkedProjectId,
      created_new_project: Boolean(createdProjectId),
      has_image: persistedUnitImage,
      source: 'projects_page',
    },
  })

  revalidatePath('/dashboard')
  revalidatePath('/projects')
  if (linkedProjectId) {
    revalidatePath(`/projects/${linkedProjectId}`)
  }
  revalidatePath(`/units/${unit.id}`)

  return {
    ok: true,
    unitId: unit.id,
  }
}
