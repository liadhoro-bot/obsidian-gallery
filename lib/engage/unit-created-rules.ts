// "You created a unit": the celebration popup that points at the first
// painting session. Pure, so the app, the admin page and the tests share it.
//
// Shown right after the unit is created (the create forms land on the unit
// page with ?unit_created=1). A unit made where no redirect happens
// (onboarding, a project page) is picked up on the next app check instead,
// while it is still new.

const HOUR = 60 * 60 * 1000

/** Older units are never celebrated (also keeps old units quiet at launch). */
export const UNIT_CREATED_WINDOW_MS = 48 * HOUR

export const UNIT_CREATED_KEY = {
  first: 'unit_created_first_popup',
  next: 'unit_created_next_popup',
  unpainted: 'unit_created_unpainted_popup',
} as const
export const UNIT_CREATED_KEYS: string[] = Object.values(UNIT_CREATED_KEY)

/** The unit to celebrate and which version of the popup fits this painter. */
export type UnitCreated = { unitId: string; key: string }

/** First unit ever; otherwise depends on whether they have ever painted. */
export function unitCreatedKey(unitCount: number, hasPainted: boolean): string {
  if (unitCount <= 1) return UNIT_CREATED_KEY.first
  return hasPainted ? UNIT_CREATED_KEY.next : UNIT_CREATED_KEY.unpainted
}

export type UnitCreatedFacts = {
  unit: { id: string; createdAt: number } | null
  unitCount: number
  /** Any painting session, on any unit. */
  hasPainted: boolean
  /** A session already ran on this unit: they found Paint Mode on their own. */
  unitHasSession: boolean
  /** A unit-created popup was already shown for this unit. */
  alreadyShown: boolean
}

export function pendingUnitCreated(facts: UnitCreatedFacts, now: number): UnitCreated | null {
  const { unit } = facts
  if (!unit || now - unit.createdAt > UNIT_CREATED_WINDOW_MS) return null
  if (facts.unitHasSession || facts.alreadyShown) return null
  return { unitId: unit.id, key: unitCreatedKey(facts.unitCount, facts.hasPainted) }
}
