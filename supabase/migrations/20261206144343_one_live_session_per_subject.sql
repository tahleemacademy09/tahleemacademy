-- A subject can only have ONE live class at a time.
-- 1) End the duplicate live rows (keep the most recently started one per subject; nothing is deleted).
WITH ranked AS (
  SELECT id,
         row_number() OVER (PARTITION BY subject_id
                            ORDER BY actual_start_time DESC NULLS LAST, created_at DESC) AS rn
  FROM public.live_sessions
  WHERE status IN ('live','active') AND subject_id IS NOT NULL
)
UPDATE public.live_sessions s
SET status = 'completed',
    ended_at = COALESCE(s.ended_at, now()),
    actual_end_time = COALESCE(s.actual_end_time, now())
FROM ranked r
WHERE s.id = r.id AND r.rn > 1;

-- 2) Enforce it in the database so no code path or race can create a second one.
CREATE UNIQUE INDEX IF NOT EXISTS live_sessions_one_live_per_subject
  ON public.live_sessions (subject_id)
  WHERE status IN ('live','active');