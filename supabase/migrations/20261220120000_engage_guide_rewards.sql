-- "Someone liked / saved your guide": a push the moment it happens, and a
-- popup on the next visit when no push covered it. Replaces the combined
-- daily social_reward_push. New rows start in review.
insert into public.engagement_messages
  (key, v1_number, value_pillar, message_family, surface, lifecycle_states, priority,
   title, body, cta_label, cta_path, eligibility, hypothesis, success_event, status)
values
  ('guide_saved_push', 0, 'community', 'guide_reward', 'push', array['active', 'passive', 'at_risk', 'dormant', 'unactivated'], 1,
   'Someone saved your guide',
   '{guide} is now in another painter''s Saved guides, close to hand for their next session.',
   'View guide', '/recipes/{recipe_id}',
   'Sent the moment another painter saves their guide, push on. Once per person and guide, one a day per guide, outside the two-a-week limit.',
   'Does hearing about a save bring creators back?', 'Return within 24h', 'review'),
  ('guide_liked_push', 1, 'community', 'guide_reward', 'push', array['active', 'passive', 'at_risk', 'dormant', 'unactivated'], 1,
   'Someone liked your guide',
   '{guide} got a like from another painter. Good work travels.',
   'View guide', '/recipes/{recipe_id}',
   'Sent about ten seconds after another painter likes their guide, push on. Dropped if that painter also saves it. Once per person and guide, one a day per guide, outside the two-a-week limit.',
   'Does hearing about a like bring creators back?', 'Return within 24h', 'review'),
  ('guide_saved_popup', 0, 'community', 'guide_reward', 'popup', array['active', 'passive', 'at_risk', 'dormant', 'unactivated'], 1,
   'Another painter saved your guide',
   'While you were away, {guide} went into someone''s Saved guides. Your steps could be on their bench next.',
   'View guide', '/recipes/{recipe_id}',
   'A save on their guide in the last 14 days that no push or popup has told them about.',
   'Does hearing about a save bring creators back?', 'Guide opened', 'review'),
  ('guide_liked_popup', 1, 'community', 'guide_reward', 'popup', array['active', 'passive', 'at_risk', 'dormant', 'unactivated'], 1,
   'A fellow painter liked your guide',
   'While you were away, {guide} got a like. Nice work.',
   'View guide', '/recipes/{recipe_id}',
   'A like on their guide in the last 14 days that no push or popup has told them about. A waiting save goes first.',
   'Does hearing about a like bring creators back?', 'Guide opened', 'review')
on conflict (key) do nothing;

update public.engagement_messages set status = 'paused', updated_at = now()
where key = 'social_reward_push' and status <> 'live';
