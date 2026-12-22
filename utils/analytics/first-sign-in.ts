import type { User } from '@supabase/supabase-js'

const FIRST_SIGN_IN_WINDOW_MS = 2 * 60 * 1000

/**
 * Supabase signs people up and in through the same link, so a sign-up is a
 * sign-in on an account whose email was confirmed moments ago.
 */
export function isFirstSignIn(user: Pick<User, 'email_confirmed_at' | 'confirmed_at' | 'created_at'>) {
  const confirmedAt = Date.parse(
    user.email_confirmed_at ?? user.confirmed_at ?? user.created_at
  )
  return Math.abs(Date.now() - confirmedAt) < FIRST_SIGN_IN_WINDOW_MS
}
