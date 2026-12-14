import { NextResponse } from 'next/server'
import { createClient, getSessionUser } from '../../../../utils/supabase/server'
import {
  getLifetimeEligibility,
  getLifetimeGifts,
} from '../../../../lib/subscription/billing'
import {
  LIFETIME_OFFER_ENDS_AT,
  isLifetimeOfferOpen,
} from '../../../../lib/subscription/plans'

// What the Lifetime Pass topper and dialog need: whether this user is a
// founder (the only people offered the pass), whether they already hold
// one, and the passes they bought for others.
export async function GET() {
  const supabase = await createClient()
  const user = await getSessionUser(supabase)

  if (!user?.email) {
    return NextResponse.json({ error: 'Not signed in.' }, { status: 401 })
  }

  const eligibility = await getLifetimeEligibility(user.email)
  const canBuy = eligibility.isFounder || eligibility.isStaff
  const gifts = canBuy ? await getLifetimeGifts(user.email).catch(() => []) : []

  return NextResponse.json(
    {
      ...eligibility,
      email: user.email,
      offerOpen: isLifetimeOfferOpen(),
      offerEndsAt: LIFETIME_OFFER_ENDS_AT,
      gifts,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
