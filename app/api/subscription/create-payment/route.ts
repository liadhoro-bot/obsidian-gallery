import { NextResponse } from 'next/server'
import { createClient, getSessionUser } from '../../../../utils/supabase/server'
import {
  getLifetimeEligibility,
  hasUncancelledMonthlyPlan,
} from '../../../../lib/subscription/billing'
import { isLifetimeOfferOpen } from '../../../../lib/subscription/plans'

const ISRAELI_MOBILE_PATTERN = /^0\d{8,9}$/
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

type CreatePaymentPayload = {
  paymentUrl?: string
  error?: string
}

export async function POST(request: Request) {
  const supabase = await createClient()
  const user = await getSessionUser(supabase)

  if (!user?.email) {
    return NextResponse.json({ error: 'Not signed in.' }, { status: 401 })
  }

  const body = await request.json().catch(() => ({}))
  const plan = body?.plan === 'lifetime' ? 'lifetime' : 'monthly'

  // Founders may buy the Lifetime Pass for someone else, as often as they like.
  const rawRecipient =
    plan === 'lifetime' && typeof body?.recipientEmail === 'string'
      ? body.recipientEmail.trim().toLowerCase()
      : ''
  if (rawRecipient && !EMAIL_PATTERN.test(rawRecipient)) {
    return NextResponse.json(
      { error: "Enter the recipient's email address, e.g. name@example.com." },
      { status: 400 }
    )
  }
  const isGift = Boolean(rawRecipient) && rawRecipient !== user.email.trim().toLowerCase()
  const recipientEmail = isGift ? rawRecipient : null

  if (plan === 'lifetime') {
    // Founders only (staff can test), and only while the offer is open.
    const eligibility = await getLifetimeEligibility(user.email)
    if (!eligibility.isFounder && !eligibility.isStaff) {
      return NextResponse.json(
        { error: "The Lifetime Pass is only offered to Founder's Pass holders." },
        { status: 403 }
      )
    }
    if (!isLifetimeOfferOpen() && !eligibility.isStaff) {
      return NextResponse.json(
        { error: 'The Lifetime Pass offer has ended.' },
        { status: 410 }
      )
    }
    if (recipientEmail) {
      if ((await getLifetimeEligibility(recipientEmail)).hasLifetime) {
        return NextResponse.json(
          { error: `${recipientEmail} already has a Lifetime Pass.` },
          { status: 409 }
        )
      }
    } else if (eligibility.hasLifetime) {
      return NextResponse.json(
        { error: 'You already have a Lifetime Pass.' },
        { status: 409 }
      )
    }
  }

  // One direct debit per user: a second link would bill them twice.
  if (plan === 'monthly' && (await hasUncancelledMonthlyPlan(user.email))) {
    return NextResponse.json(
      { error: 'You already have a monthly plan. Manage it in Settings → Plan.' },
      { status: 409 }
    )
  }

  // Premium is the monthly plan. The old MAKE_CREATE_PAYMENT_WEBHOOK_URL
  // scenario sells the retired ₪15 Founder's Pass and must not be used.
  const webhookEnvName = 'MAKE_CREATE_MONTHLY_PAYMENT_WEBHOOK_URL'
  const webhookUrl = process.env[webhookEnvName]
  const sharedSecret = process.env.MAKE_WEBHOOK_SHARED_SECRET

  if (!webhookUrl) {
    return NextResponse.json(
      { error: `Payment is not configured yet (missing ${webhookEnvName}).` },
      { status: 500 }
    )
  }

  const fullName = typeof body?.fullName === 'string' ? body.fullName.trim() : ''
  const phone = typeof body?.phone === 'string' ? body.phone.trim() : ''

  const [firstGuess, ...restGuess] = fullName.split(/\s+/).filter(Boolean)
  const firstName = firstGuess ?? ''
  const lastName = restGuess.join(' ')

  if (firstName.length < 2 || lastName.length < 2) {
    return NextResponse.json(
      { error: 'Enter your first and last name (at least 2 characters each).' },
      { status: 400 }
    )
  }

  if (!ISRAELI_MOBILE_PATTERN.test(phone)) {
    return NextResponse.json(
      { error: 'Enter a valid Israeli mobile number, e.g. 0501234567.' },
      { status: 400 }
    )
  }

  let response: Response
  try {
    response = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(sharedSecret ? { 'x-webhook-secret': sharedSecret } : {}),
      },
      body: JSON.stringify({
        email: user.email,
        fullName,
        firstName,
        lastName,
        phone,
        action: 'create',
        plan,
        // Empty for the buyer's own pass; Make falls back to email.
        recipientEmail: recipientEmail ?? '',
      }),
    })
  } catch {
    return NextResponse.json(
      { error: 'Could not reach the payment service. Try again in a moment.' },
      { status: 502 }
    )
  }

  if (!response.ok) {
    return NextResponse.json(
      { error: 'The payment service rejected the request. Check the Make scenario run log.' },
      { status: 502 }
    )
  }

  const payload = (await response.json().catch(() => null)) as CreatePaymentPayload | null

  if (!payload?.paymentUrl) {
    return NextResponse.json(
      { error: 'The Make scenario did not return a payment link. Check its webhook response module.' },
      { status: 502 }
    )
  }

  return NextResponse.json({ paymentUrl: payload.paymentUrl })
}
