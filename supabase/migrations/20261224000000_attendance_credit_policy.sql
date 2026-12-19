-- Existing occurrences without an explicit choice retain their historical meaning.
ALTER TABLE public.attendance_occurrences
  ADD CONSTRAINT attendance_credit_policy_valid CHECK (
    NOT (evidence ? 'creditPolicy') OR COALESCE(
      CASE evidence->>'creditPolicy'
        WHEN 'none' THEN minutes_credit = 0
        WHEN 'full' THEN minutes_credit = 0
        WHEN 'partial' THEN minutes_credit BETWEEN 1 AND 1440
        ELSE false
      END, false)
  );
