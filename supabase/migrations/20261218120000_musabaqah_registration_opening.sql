-- Scheduled registration opening for Qur'an Musabaqah competitions.
-- Existing rows remain compatible: NULL means registration is available immediately.
ALTER TABLE public.musabaqah_competitions
  ADD COLUMN IF NOT EXISTS registration_opens_at timestamptz;

COMMENT ON COLUMN public.musabaqah_competitions.registration_opens_at IS
  'Optional timestamp when student registration opens; NULL preserves immediate registration for existing competitions.';
