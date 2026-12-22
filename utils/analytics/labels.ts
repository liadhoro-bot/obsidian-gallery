// Plain-English names for analytics events. PostHog's Activity table shows the
// event name and nothing else, so the name itself has to say what the user did.
//
// Code keeps using stable keys (`unit_created`). Just before sending, the key
// is swapped for its label ("Created a unit") and kept in the `event_key`
// property. Never put names, ids or search text in a label: every distinct
// label becomes a separate event in PostHog. Those belong in `detail`.

type Properties = Record<string, unknown>
type Label = string | ((properties: Properties) => string)

const EVENT_LABELS: Record<string, Label> = {
  // Visit
  app_opened: (p) => ENTRY_LABELS[String(p.entry_point)] ?? 'Opened app',
  app_backgrounded: 'Left the app',
  app_resumed: 'Came back to the app',
  signed_up: 'Signed up',
  signed_in: 'Signed in',
  user_signed_out: 'Signed out',

  // Onboarding
  onboarding_step_viewed: 'Viewed an onboarding step',
  onboarding_notifications: 'Answered the notifications question',
  onboarding_flow_started: 'Started the onboarding checklist',
  onboarding_flow_dismissed: 'Dismissed the onboarding checklist',
  onboarding_flow_completed: 'Finished the onboarding checklist',
  onboarding_action_completed: 'Completed an onboarding task',
  onboarding_milestone_completed: 'Reached an onboarding milestone',
  onboarding_tour_completed: 'Finished the app tour',
  onboarding_tour_skipped: 'Skipped the app tour',
  terms_accepted: 'Accepted the terms',

  // Units
  unit_created: 'Created a unit',
  unit_deleted: 'Deleted a unit',
  unit_details_updated: 'Edited unit details',
  unit_status_changed: 'Changed unit status',
  unit_active_toggled: (p) =>
    p.next_value === false ? 'Marked a unit inactive' : 'Marked a unit active',
  unit_note_added: 'Added a unit note',
  unit_note_updated: 'Edited a unit note',
  unit_image_deleted: 'Deleted a unit photo',
  unit_featured_image_set: 'Set a unit cover photo',
  unit_theme_unassigned: 'Removed a palette from a unit',
  unit_step_toggled: (p) =>
    /^(done|completed?)$/.test(String(p.next_status))
      ? 'Completed a painting step'
      : 'Changed a painting step',
  unit_progress_step_updated: 'Updated painting progress',
  unit_guide_step_completed: 'Completed a guide step',
  unit_guide_step_reopened: 'Reopened a guide step',
  unit_stage_recipe_assigned: 'Added a guide to a painting stage',
  unit_stage_recipe_removed: 'Removed a guide from a painting stage',
  unit_stage_paint_added: 'Added a paint to a painting stage',
  unit_stage_paint_removed: 'Removed a paint from a painting stage',
  image_uploaded: 'Uploaded a photo',

  // Painting sessions
  session_started: 'Started a painting session',
  session_paused: 'Paused the painting session',
  session_resumed: 'Resumed the painting session',
  session_stopped: 'Finished a painting session',
  unit_session_manual_logged: 'Logged a past painting session',
  unit_session_updated: 'Edited a painting session',
  unit_session_deleted: 'Deleted a painting session',
  unit_session_scheduled: 'Scheduled a painting session',
  unit_scheduled_session_updated: 'Rescheduled a painting session',
  unit_scheduled_session_deleted: 'Cancelled a scheduled session',
  unit_session_history_opened: 'Opened painting session history',

  // Sharing a finished unit
  unit_completed_share_modal_opened: 'Opened the finished-unit share card',
  unit_completed_share_clicked: 'Shared a finished unit',
  unit_completed_share_image_downloaded: 'Downloaded a finished-unit card',
  unit_completed_share_image_changed: 'Changed the share card photo',
  unit_completed_share_quote_regenerated: 'Changed the share card quote',

  // Projects
  project_created: 'Created a project',
  project_deleted: 'Deleted a project',
  project_featured: 'Featured a project',
  project_unfeatured: 'Unfeatured a project',
  project_featured_unit_set: 'Set a project cover unit',
  project_theme_unassigned: 'Removed a palette from a project',
  project_note_added: 'Added a project note',

  // Guides and decks
  guide_created: 'Created a guide',
  guide_updated: 'Edited a guide',
  guide_deleted: 'Deleted a guide',
  guide_searched: 'Searched guides',
  guide_template_used: 'Used a guide template',
  guide_from_unit_used: 'Started a guide from a unit',
  guide_stage_preview_opened: 'Previewed a guide stage',
  deck_created: 'Created a deck',
  deck_updated: 'Edited a deck',
  deck_deleted: 'Deleted a deck',
  deck_upgraded_to_guide: 'Turned a deck into a guide',
  recipe_created: 'Created a guide',
  recipe_liked: 'Liked a guide',
  recipe_unliked: 'Unliked a guide',
  recipe_saved: 'Saved a guide',
  recipe_unsaved: 'Unsaved a guide',
  recipe_reported: 'Reported a guide',
  recipe_visibility_changed: 'Changed guide visibility',
  recipe_youtube_url_updated: 'Changed a guide video',

  // Palettes
  theme_created: 'Created a palette',
  theme_updated: 'Edited a palette',
  theme_deleted: 'Deleted a palette',
  theme_liked: 'Liked a palette',
  theme_unliked: 'Unliked a palette',
  theme_saved: 'Saved a palette',
  theme_unsaved: 'Unsaved a palette',
  theme_reported: 'Reported a palette',
  theme_visibility_changed: 'Changed palette visibility',
  theme_assigned_to_projects: 'Added a palette to a project',
  theme_assigned_to_units: 'Added a palette to a unit',
  palette_slot_set: 'Set a palette colour',
  palette_paint_edited: 'Edited a palette paint',
  palette_calculator_used: 'Built a palette from a photo',

  // Paints
  paint_searched: 'Searched paints',
  paint_detail_opened: 'Opened a paint',
  paint_ownership_updated: 'Updated paint collection',
  paint_equivalents_viewed: 'Looked up paint equivalents',
  paint_equivalent_selected: 'Picked an equivalent paint',
  paint_where_to_buy_opened: 'Checked where to buy a paint',
  paint_sale_alert_toggled: 'Changed a paint sale alert',
  paint_color_match_used: 'Matched a colour to paints',
  paint_picker_opened: 'Opened the paint picker',
  paint_picker_filter_changed: 'Filtered the paint picker',
  paint_picker_paint_selected: 'Picked a paint',
  paint_picker_owned_toggled: 'Changed owned paint in picker',
  paint_picker_wishlist_toggled: 'Changed wishlist paint in picker',
  custom_color_created: 'Created a custom colour',
  custom_paint_updated: 'Edited a custom paint',
  custom_paint_deleted: 'Deleted a custom paint',
  vault_list_exported: 'Exported a paint list',
  vault_batch_owned_set: 'Bulk-updated paint collection',
  vault_batch_owned_filtered: 'Bulk-added owned paints',
  vault_batch_wishlist_filtered: 'Bulk-added wishlist paints',
  vault_batch_remove_owned_filtered: 'Bulk-removed owned paints',
  color_sampler_opened: 'Opened the colour sampler',
  color_sampler_image_selected: 'Chose a photo to sample',
  color_sampler_match_requested: 'Matched a sampled colour',
  color_sampler_failed: 'Colour sampler failed',

  // Bitz Box
  quick_save_created: 'Saved something to the Bitz Box',
  reference_link_added: 'Added a reference link',
  bitz_added_to_guide: 'Added Bitz Box items to a guide',
  bitz_item_filed: 'Filed a Bitz Box item',
  bitz_item_moved: 'Moved a saved item',

  // Dashboard
  dashboard_next_action_go_clicked: 'Followed a checklist task',
  dashboard_next_action_checked: 'Ticked a checklist task',
  dashboard_next_action_unchecked: 'Unticked a checklist task',
  custom_next_action_set: 'Set their own next action',
  custom_next_action_edited: 'Edited their next action',
  custom_next_action_done: 'Finished their next action',
  custom_next_action_cleared: 'Cleared their next action',
  ra_impression: 'Saw a recommendation',
  ra_primary_click: 'Followed a recommendation',
  ra_show_another: 'Asked for another recommendation',
  ra_snooze: 'Snoozed a recommendation',
  ra_dismiss: 'Dismissed a recommendation',
  ra_dismiss_reason: 'Said why they dismissed a recommendation',
  ra_goal_completed: 'Completed a recommended action',
  ra_action_failed: 'Recommendation had a broken link',
  ra_no_candidate: 'Had no recommendation to show',
  ra_evaluation_fault: 'Recommendation engine error',

  // Community and contests
  partner_link_clicked: 'Clicked a store or partner link',
  news_feed_viewed: 'Browsed the news feed',
  news_article_opened: 'Opened a news story',
  news_original_source_clicked: 'Went to a news source',
  news_article_shared: 'Shared a news story',
  contest_nomination_submitted: 'Submitted a contest entry',
  contest_nomination_withdrawn: 'Withdrew a contest entry',
  contest_nomination_approved: 'Approved a contest entry',
  contest_nomination_rejected: 'Rejected a contest entry',
  contest_ballot_submitted: 'Voted in a contest',
  contest_ballot_updated: 'Changed their contest vote',
  contest_results_finalized: 'Finalized contest results',
  campaign_dice_rolled: 'Rolled the campaign dice',
  achievement_unlocked: 'Unlocked an achievement',

  // Premium
  upgrade_prompt_shown: (p) =>
    p.limit_key ? 'Hit a free plan limit' : 'Opened the upgrade offer',
  checkout_started: 'Started checkout',
  checkout_failed: 'Checkout failed',
  payment_completed: (p) =>
    p.checkout_plan === 'lifetime' ? 'Bought a Lifetime Pass' : 'Bought Premium',
  subscription_cancelled: 'Cancelled Premium',

  // Account
  notifications_enabled: 'Turned on notifications',
  notifications_disabled: 'Turned off notifications',
  profile_updated: 'Edited their profile',
  profile_avatar_updated: 'Changed their avatar',
  startup_page_updated: 'Changed the start page',
  display_mode_changed: 'Changed list view',
}

const ENTRY_LABELS: Record<string, string> = {
  push: 'Opened app from a notification',
  pwa_icon: 'Opened app from the icon',
  pwa: 'Opened the installed app',
  shared_link: 'Opened app from a shared link',
  referral: 'Opened app from another site',
  direct: 'Opened app directly',
  resumed: 'Reopened app after a break',
}

// Real events that would only clutter a user's story: things shown to them
// rather than done by them, per-keystroke changes, and faults.
const BACKGROUND_EVENTS = new Set([
  'ra_impression',
  'ra_no_candidate',
  'ra_action_failed',
  'ra_evaluation_fault',
  'paint_picker_filter_changed',
])

const SCREEN_VIEW_KEY = 'screen_viewed'

// First match wins: the most specific name for what was acted on.
const DETAIL_KEYS = [
  'search_query',
  'unit_name',
  'recipe_name',
  'theme_name',
  'paint_name',
  'target_name',
  'project_name',
  'referrer_domain',
  'limit_key',
  'checkout_plan',
  'achievement_code',
  'action_key',
  'step',
  'status',
  'slug',
  'platform',
  'provider',
  'kind',
  'result',
  'tab',
] as const

function humanize(value: string) {
  const text = value.replace(/[_-]+/g, ' ').trim()
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function formatDuration(seconds: number) {
  if (seconds < 60) return `${Math.round(seconds)} sec`
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min`
  const rest = minutes % 60
  return rest ? `${Math.floor(minutes / 60)} h ${rest} min` : `${minutes / 60} h`
}

/** One short line of context: "Intercessors · 45 min", "Bugman's Glow". */
function describeDetail(properties: Properties) {
  const parts: string[] = []

  if (typeof properties.push_tag === 'string' && properties.event_key === 'app_opened') {
    // Drop the record id: session-reminder-3f2a… → session reminder.
    parts.push(properties.push_tag.replace(/-[0-9a-f]{8}-[0-9a-f-]{27}$/i, '').replace(/-/g, ' '))
  }

  for (const key of DETAIL_KEYS) {
    const value = properties[key]
    if (typeof value !== 'string' || !value.trim()) continue
    // The referrer rides along on every event of the visit; it only describes
    // the opening itself.
    if (key === 'referrer_domain' && properties.event_key !== 'app_opened') continue
    parts.push(value.trim().slice(0, 80))
    break
  }

  const seconds = [
    properties.duration_seconds,
    properties.painted_seconds,
    properties.visible_seconds,
    properties.away_seconds,
  ].find((value): value is number => typeof value === 'number' && Number.isFinite(value))
  if (seconds !== undefined) parts.push(formatDuration(seconds))

  return parts.join(' · ') || undefined
}

/**
 * Turns an event key and its properties into what PostHog should store.
 * PostHog's own events ($pageview, $identify…) keep their names, because its
 * built-in reports depend on them.
 */
export function labelEvent(key: string, properties: Properties = {}) {
  if (key.startsWith('$')) return { event: key, properties }

  let event: string
  if (key === SCREEN_VIEW_KEY) {
    // Unknown paths (typos, bots) must not each create a new event name.
    event = properties.area === 'Other' ? 'Viewed another page' : `Viewed ${properties.screen}`
  } else {
    const label = EVENT_LABELS[key]
    event = typeof label === 'function' ? label(properties) : (label ?? humanize(key))
  }

  const labelled: Properties = {
    ...properties,
    event_key: key,
    journey: !BACKGROUND_EVENTS.has(key),
  }
  const detail = describeDetail(labelled)
  if (detail) labelled.detail = detail

  return { event, properties: labelled }
}

export function hasEventLabel(key: string) {
  return key in EVENT_LABELS
}
