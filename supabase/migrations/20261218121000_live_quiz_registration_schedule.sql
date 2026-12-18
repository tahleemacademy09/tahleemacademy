-- Scheduled registration lifecycle for the Quran quiz rooms.
-- NULL values preserve the current immediate join-by-code behaviour.
ALTER TABLE public.live_quiz_rooms
  ADD COLUMN IF NOT EXISTS registration_opens_at timestamptz,
  ADD COLUMN IF NOT EXISTS registration_closes_at timestamptz,
  ADD COLUMN IF NOT EXISTS competition_starts_at timestamptz;

COMMENT ON COLUMN public.live_quiz_rooms.registration_opens_at IS
  'Optional time when student registration/join-by-code opens.';
COMMENT ON COLUMN public.live_quiz_rooms.registration_closes_at IS
  'Optional time when new quiz registrations stop; existing participants remain.';
COMMENT ON COLUMN public.live_quiz_rooms.competition_starts_at IS
  'Optional scheduled start used for the student countdown after registration closes.';
