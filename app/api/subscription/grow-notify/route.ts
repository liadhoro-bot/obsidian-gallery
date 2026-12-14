import { NextResponse } from 'next/server'
import {
  notifyAdmin,
  recordLifetimePayment,
  recordMonthlyPayment,
} from '../../../../lib/subscription/billing'

// Called by the Make scenario "OG - Monthly Payment Notify" after it has
// approved a Grow transaction. Grow fires a notification on the first
// charge and on every monthly re-charge of the direct debit.

function asText(value: unknown) {
  if (value === null || value === undefined) return null
  const text = String(value).trim()
  return text ? text : null
}

export async function POST(request: Request) {
  const sharedSecret = process.env.MAKE_WEBHOOK_SHARED_SECRET
  if (!sharedSecret || request.headers.get('x-webhook-secret') !== sharedSecret) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 })
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!body) {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 })
  }

  const transactionId = asText(body.transactionId)
  // cField1 carries the signed-in email from create-payment; payerEmail is
  // whatever the customer typed on Grow's page, so it is only a fallback.
  const email = asText(body.cField1) ?? asText(body.payerEmail)

  if (!transactionId || !email) {
    return NextResponse.json(
      { error: 'Missing transactionId or email.' },
      { status: 400 }
    )
  }

  const sum = Number.parseFloat(String(body.sum ?? ''))
  const notice = {
    transactionId,
    transactionToken: asText(body.transactionToken),
    asmachta: asText(body.asmachta),
    email,
    fullName: asText(body.fullName),
    phone: asText(body.payerPhone),
    sum: Number.isFinite(sum) ? sum : null,
    raw: body,
  }

  // Lifetime Pass links (the "lifetime" route of the create-link scenario)
  // carry cField2 = "lifetime" and the recipient's email in cField3.
  if (asText(body.cField2) === 'lifetime') {
    try {
      const result = await recordLifetimePayment({
        ...notice,
        recipientEmail: asText(body.cField3) ?? email,
      })
      return NextResponse.json(result)
    } catch (error) {
      console.error('[grow-notify] lifetime failed', error)
      return NextResponse.json({ error: 'Could not record payment.' }, { status: 500 })
    }
  }

  // The live Grow notify webhook also receives payments from older links
  // (e.g. a Founder's Pass link created before Oct 4). Only links made by the
  // monthly scenario carry cField2 = "monthly"; never record others as monthly.
  if (asText(body.cField2) !== 'monthly') {
    await notifyAdmin(`Non-monthly Grow payment received: ${email}`, [
      'Grow reported a payment that did not come from a monthly link, so it was not recorded.',
      'Grant access by hand if needed.',
      '',
      `Grow transaction: ${transactionId}`,
      `Sum: ${asText(body.sum) ?? 'unknown'}`,
    ])
    return NextResponse.json({ status: 'ignored' })
  }

  try {
    const result = await recordMonthlyPayment(notice)
    return NextResponse.json(result)
  } catch (error) {
    console.error('[grow-notify] failed', error)
    // A non-2xx makes the Make run fail visibly so it can be replayed.
    return NextResponse.json({ error: 'Could not record payment.' }, { status: 500 })
  }
}
