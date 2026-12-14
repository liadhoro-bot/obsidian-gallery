// Display info for every plan_name that exists in `subscriptions`. Rows are
// written by Make scenarios and by hand, so names are free text; anything
// unrecognized falls back to a generic paid plan.

export const MONTHLY_PLAN_NAME = 'obsidian-gallery-monthly'
export const MONTHLY_PRICE_ILS = 10

/** Extra days of access after each monthly charge, so a late Grow charge never locks anyone out. */
export const MONTHLY_GRACE_DAYS = 3

// One-time ₪180 Lifetime Pass. Users are told "lifetime"; paid_until is
// stored LIFETIME_YEARS out only because the column needs a date. The Grow link comes from
// the "lifetime" route of the Make scenario "OG - Monthly Create Payment Link".
export const LIFETIME_PLAN_NAME = 'obsidian-gallery-lifetime'
/** Kept for Founder's Pass holders so they stay recognisable as founders. */
export const FOUNDER_LIFETIME_PLAN_NAME = 'obsidian-gallery-lifetime-founder'
export const LIFETIME_PRICE_ILS = 180
export const LIFETIME_YEARS = 25
/** Founders-only offer window: until the end of Saturday Dec 19, Israel time. */
export const LIFETIME_OFFER_ENDS_AT = '2026-12-19T23:59:59+02:00'

export function isLifetimeOfferOpen(now: number = Date.now()) {
  return now <= new Date(LIFETIME_OFFER_ENDS_AT).getTime()
}

export function isFounderPlanName(planName: string | null | undefined) {
  return (planName ?? '').toLowerCase().includes('founder')
}

export function isLifetimePlanName(planName: string | null | undefined) {
  return (planName ?? '').toLowerCase().includes('lifetime')
}

export type PlanKind =
  | 'monthly'
  | 'founders'
  | 'pass'
  | 'complimentary'
  | 'lifetime'

export type PlanInfo = {
  kind: PlanKind
  label: string
  /** e.g. "₪10 / month", "₪15 one-time", "Complimentary". */
  priceLabel: string
}

function formatAmount(amount: number | null) {
  return amount && amount > 0 ? `₪${amount}` : null
}

export function describePlan(
  planName: string | null,
  amount: number | null
): PlanInfo {
  const name = (planName ?? '').trim().toLowerCase()
  const paid = formatAmount(amount)

  if (name === MONTHLY_PLAN_NAME) {
    return {
      kind: 'monthly',
      label: 'Premium',
      priceLabel: `₪${amount && amount > 0 ? amount : MONTHLY_PRICE_ILS} / month`,
    }
  }

  if (name.includes('lifetime')) {
    return {
      kind: 'lifetime',
      label: 'Lifetime Pass',
      priceLabel: paid ? `${paid} one-time` : 'No renewal',
    }
  }

  if (name.includes('founder')) {
    return {
      kind: 'founders',
      label: "Founder's Pass",
      priceLabel: paid ? `${paid} one-time` : 'One-time',
    }
  }

  if (name.includes('complimentary') || amount === 0) {
    return { kind: 'complimentary', label: 'Complimentary', priceLabel: 'Free' }
  }

  const duration = name.match(/(\d+)\s*(mo|d)\b/)
  const durationLabel = duration
    ? duration[2] === 'mo'
      ? `${duration[1]}-month`
      : `${duration[1]}-day`
    : null

  return {
    kind: 'pass',
    label: name.includes('creator')
      ? 'Creator Pass'
      : durationLabel
        ? `${durationLabel[0].toUpperCase()}${durationLabel.slice(1)} Pass`
        : 'Pass',
    priceLabel: paid ? `${paid} one-time` : 'One-time',
  }
}
