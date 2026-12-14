'use client'

import dynamic from 'next/dynamic'
import { usePathname } from 'next/navigation'
import { useSyncExternalStore } from 'react'
import { isPublicNewsPath } from '../../lib/news/public-path'
import MobileNav from '../components/MobileNav'
import { UpgradePromptHost } from '../components/upgrade/upgrade-prompt'

const ServiceWorkerRegistrar = dynamic(
  () => import('./service-worker-registrar'),
  { ssr: false }
)
const MobileInstallPrompt = dynamic(
  () => import('../components/mobile-install-prompt'),
  { ssr: false }
)
const OnboardingTour = dynamic(
  () => import('../components/onboarding-tour/onboarding-tour'),
  { ssr: false }
)
const EngageHost = dynamic(
  () => import('../components/engage/engage-host'),
  { ssr: false }
)
const VisitRecorder = dynamic(
  () => import('../components/engage/visit-recorder'),
  { ssr: false }
)
const SaleTopper = dynamic(
  () => import('../components/sale/sale-topper'),
  { ssr: false }
)
const LifetimeTopper = dynamic(
  () => import('../components/lifetime/lifetime-topper'),
  { ssr: false }
)
const PostHogUserIdentifier = dynamic(
  () => import('./posthog-user-identifier'),
  { ssr: false }
)

const subscribeToNothing = () => () => {}

// Public news pages show app chrome to members only; the nav's links would
// send a logged-out reader straight to the login page.
function useHasSessionCookie() {
  return useSyncExternalStore(
    subscribeToNothing,
    () => document.cookie.includes('-auth-token'),
    () => false
  )
}

export default function ClientShell({
  enableProductionTelemetry,
}: {
  enableProductionTelemetry: boolean
}) {
  const pathname = usePathname()
  const hasSessionCookie = useHasSessionCookie()
  const isLoggedOutNewsReader = isPublicNewsPath(pathname) && !hasSessionCookie
  const showMobileNav =
    !isLoggedOutNewsReader &&
    pathname !== '/' &&
    !pathname.startsWith('/login') &&
    !pathname.startsWith('/onboarding') &&
    !pathname.startsWith('/auth') &&
    !pathname.startsWith('/offline') &&
    !pathname.startsWith('/support') &&
    !pathname.startsWith('/settings/terms') &&
    !pathname.startsWith('/guides/decks') &&
    !pathname.startsWith('/s/') &&
    !pathname.startsWith('/payment-success')
  const showInstallPrompt =
    !isLoggedOutNewsReader &&
    !pathname.startsWith('/s/') &&
    !pathname.startsWith('/auth') &&
    !pathname.startsWith('/login') &&
    !pathname.startsWith('/onboarding') &&
    !pathname.startsWith('/offline') &&
    !pathname.startsWith('/settings/terms') &&
    !pathname.startsWith('/payment-success')

  return (
    <>
      <ServiceWorkerRegistrar />
      {showInstallPrompt ? <MobileInstallPrompt /> : null}
      {enableProductionTelemetry ? <PostHogUserIdentifier /> : null}
      {showMobileNav ? <MobileNav /> : null}
      {showMobileNav ? <OnboardingTour /> : null}
      {showMobileNav && !isLoggedOutNewsReader ? <EngageHost /> : null}
      {showMobileNav ? <SaleTopper /> : null}
      {showMobileNav ? <LifetimeTopper /> : null}
      {/* Signed-in visits on pages without EngageHost (shared links, invites,
          onboarding) still count as app opens for ENGAGE. */}
      {!showMobileNav && hasSessionCookie && !pathname.startsWith('/login') && !pathname.startsWith('/auth') ? (
        <VisitRecorder />
      ) : null}
      <UpgradePromptHost />
    </>
  )
}
