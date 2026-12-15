-- CIM 01C (#3024): per-pet, per-family evaluation freshness state for the shared reconciler.
-- Additive only. evaluated_at = last SUCCESSFUL evaluation (a legitimate negative counts).
-- Failure metadata is bounded and non-sensitive; it never advances evaluated_at.

CREATE TABLE IF NOT EXISTS intelligence_evaluations (
  pet_id uuid NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
  rule_family text NOT NULL,
  evaluated_at timestamptz,
  engine_version text,
  outcome_digest text,
  last_attempt_at timestamptz,
  last_error text,
  last_failure_at timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  PRIMARY KEY (pet_id, rule_family),
  CONSTRAINT intelligence_evaluations_family_chk
    CHECK (rule_family IN ('rhythm', 'safeguard', 'welfare', 's1', 's2', 'weight')),
  CONSTRAINT intelligence_evaluations_error_len_chk
    CHECK (last_error IS NULL OR char_length(last_error) <= 64)
);

CREATE INDEX IF NOT EXISTS intelligence_evaluations_evaluated_at_idx
  ON intelligence_evaluations (rule_family, evaluated_at);
