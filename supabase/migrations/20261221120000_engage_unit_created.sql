-- "You created a unit": a celebration popup that points at the first painting
-- session. Three versions (first unit / next unit, already paints / next unit,
-- never painted); the app picks one. Shown right after creation, once per
-- unit. New rows start in review.
insert into public.engagement_messages
  (key, v1_number, value_pillar, message_family, surface, lifecycle_states, priority,
   title, body, cta_label, cta_path, eligibility, hypothesis, success_event, image_path, status)
values
  ('unit_created_first_popup', 0, 'productivity', 'unit_created', 'popup', array['active', 'passive', 'at_risk', 'dormant', 'unactivated'], 1,
   'Excellent! Your first unit is on the bench',
   'Step one: done. You''re already halfway there! Step two is your first Paint Mode session: timer, guide and paints, all in one place. Just 15 minutes and {unit} is officially in progress.',
   'Start my first session', '/units/{unit_id}?tab=paint&autostart=1',
   'Right after creating their first unit. Once per unit, not if a session already ran on it, only within 48 hours of creating it.',
   'Does celebrating the first unit lead to a first session?', 'Session started on that unit within 24h / 7 days', '/onboarding/first-project-bg.jpeg', 'review'),
  ('unit_created_next_popup', 1, 'productivity', 'unit_created', 'popup', array['active', 'passive', 'at_risk', 'dormant', 'unactivated'], 1,
   'Superb! Your bench just grew stronger',
   '{unit} is locked in, and you know exactly what comes next. Strike while the excitement is fresh: one session today and {unit} is on the move.',
   'Paint it now', '/units/{unit_id}?tab=paint&autostart=1',
   'Right after creating another unit, for painters who have run a session before. Once per unit, within 48 hours of creating it.',
   'Does a quick win right after creating a unit start it sooner?', 'Session started on that unit within 24h / 7 days', null, 'review'),
  ('unit_created_unpainted_popup', 2, 'productivity', 'unit_created', 'popup', array['active', 'passive', 'at_risk', 'dormant', 'unactivated'], 1,
   'Brilliant! {unit_count} units ready and waiting',
   'Your collection is taking shape, and the path to progress is laid before you. One Paint Mode session on {unit}, with timer, guide and paints ready. 15 minutes turns planning into painting.',
   'Start my first session', '/units/{unit_id}?tab=paint&autostart=1',
   'Right after creating another unit, for people who have never run a painting session. Once per unit, within 48 hours of creating it.',
   'Can a new unit be the push that gets a planner painting?', 'Session started on that unit within 24h / 7 days', '/onboarding/problem-desk.jpeg', 'review')
on conflict (key) do nothing;
