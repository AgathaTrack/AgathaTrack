-- CIM 01D (#3025): per-user personal intelligence feedback (plan §7.5, D-025).
-- Additive only. Personal responses never change another user's view or the
-- shared pet state. id is generated in application code (no SQL default).
-- Legacy shared suppression is NOT migrated here; that needs owner back-fill
-- sign-off (01D P2 gate).
-- episode_key is NULL for candidate-scoped responses (e.g. "Not relevant for this pet", plan §7.5/§7.7).

CREATE TABLE IF NOT EXISTS intelligence_feedback (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pet_id uuid NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
  candidate_key text NOT NULL,
  episode_key text,
  response text NOT NULL,
  until timestamptz,
  surface text,
  created_at timestamptz NOT NULL DEFAULT now(),
  superseded_at timestamptz,
  CONSTRAINT intelligence_feedback_response_chk
    CHECK (response IN ('later', 'hide', 'not_relevant')),
  CONSTRAINT intelligence_feedback_candidate_key_chk
    CHECK (char_length(btrim(candidate_key)) BETWEEN 1 AND 200),
  CONSTRAINT intelligence_feedback_episode_key_chk
    CHECK (episode_key IS NULL OR char_length(btrim(episode_key)) BETWEEN 1 AND 200)
);

-- One current response per user, pet, candidate and episode (episode-scoped rows).
CREATE UNIQUE INDEX IF NOT EXISTS intelligence_feedback_current_uidx
  ON intelligence_feedback (user_id, pet_id, candidate_key, episode_key)
  WHERE superseded_at IS NULL AND episode_key IS NOT NULL;

-- One current candidate-scoped response per user, pet and candidate (episode_key IS NULL).
-- A plain unique index treats NULLs as distinct, so this partial index enforces it.
CREATE UNIQUE INDEX IF NOT EXISTS intelligence_feedback_candidate_current_uidx
  ON intelligence_feedback (user_id, pet_id, candidate_key)
  WHERE superseded_at IS NULL AND episode_key IS NULL;

CREATE INDEX IF NOT EXISTS intelligence_feedback_pet_idx
  ON intelligence_feedback (pet_id);
