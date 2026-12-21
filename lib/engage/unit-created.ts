import 'server-only'

import { createServiceRoleClient } from '../../utils/supabase/service-role'
import {
  pendingUnitCreated,
  UNIT_CREATED_KEYS,
  UNIT_CREATED_WINDOW_MS,
  type UnitCreated,
} from './unit-created-rules'

/**
 * The unit this user should be congratulated on, if any: their newest unit
 * (or `unitId`, when the create form just sent them to it), still new, with
 * no session on it and no unit-created popup shown for it yet.
 */
export async function loadUnitCreated(userId: string, unitId?: string | null): Promise<UnitCreated | null> {
  const service = createServiceRoleClient()
  const now = Date.now()

  let unitQuery = service
    .from('units')
    .select('id, created_at')
    .eq('user_id', userId)
    .gte('created_at', new Date(now - UNIT_CREATED_WINDOW_MS).toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
  if (unitId) unitQuery = unitQuery.eq('id', unitId)
  const { data: units, error: unitError } = await unitQuery
  if (unitError) throw new Error(unitError.message)
  const unit = (units ?? [])[0] as { id: string; created_at: string } | undefined
  if (!unit) return null

  const [unitCount, sessions, shown] = await Promise.all([
    service.from('units').select('id', { count: 'exact', head: true }).eq('user_id', userId),
    service.from('unit_sessions').select('unit_id').eq('user_id', userId).limit(1000),
    service
      .from('engagement_deliveries')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('target_id', unit.id)
      .in('message_key', UNIT_CREATED_KEYS)
      .eq('status', 'shown')
      .eq('is_preview', false),
  ])
  for (const result of [unitCount, sessions, shown]) {
    if (result.error) throw new Error(result.error.message)
  }
  const sessionUnits = (sessions.data ?? []) as { unit_id: string | null }[]

  return pendingUnitCreated(
    {
      unit: { id: unit.id, createdAt: Date.parse(unit.created_at) },
      unitCount: unitCount.count ?? 1,
      hasPainted: sessionUnits.length > 0,
      unitHasSession: sessionUnits.some((session) => session.unit_id === unit.id),
      alreadyShown: (shown.count ?? 0) > 0,
    },
    now
  )
}
