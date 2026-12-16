-- Bind the server-generated UniFace challenge to the one-use biometric session.
-- Existing AWS sessions remain valid for historical evidence and may keep NULL.
ALTER TABLE public.biometric_sessions
  ADD COLUMN IF NOT EXISTS challenge_direction text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'biometric_sessions_challenge_direction_check'
      AND conrelid = 'public.biometric_sessions'::regclass
  ) THEN
    ALTER TABLE public.biometric_sessions
      ADD CONSTRAINT biometric_sessions_challenge_direction_check
      CHECK (challenge_direction IS NULL OR challenge_direction IN ('nose_left', 'nose_right'));
  END IF;
END;
$$;
