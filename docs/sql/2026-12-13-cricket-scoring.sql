BEGIN;

ALTER TABLE play_neml.matches ADD COLUMN IF NOT EXISTS cricket_overs integer;
ALTER TABLE play_neml.cricket_match_states
    ADD COLUMN IF NOT EXISTS outcome_type varchar(16),
    ADD COLUMN IF NOT EXISTS best_batter_id uuid,
    ADD COLUMN IF NOT EXISTS best_bowler_id uuid,
    ADD COLUMN IF NOT EXISTS player_of_match_id uuid;
ALTER TABLE play_neml.cricket_innings
    ADD COLUMN IF NOT EXISTS opening_striker_id uuid,
    ADD COLUMN IF NOT EXISTS opening_non_striker_id uuid,
    ADD COLUMN IF NOT EXISTS opening_bowler_id uuid,
    ADD COLUMN IF NOT EXISTS score_updated_at timestamptz,
    ADD COLUMN IF NOT EXISTS target_override integer;
ALTER TABLE play_neml.cricket_deliveries
    ADD COLUMN IF NOT EXISTS fielder_player_id uuid,
    ADD COLUMN IF NOT EXISTS incoming_player_id uuid,
    ADD COLUMN IF NOT EXISTS completed_runs integer,
    ADD COLUMN IF NOT EXISTS boundary varchar(4),
    ADD COLUMN IF NOT EXISTS crossed_on_dismissal boolean NOT NULL DEFAULT false;

UPDATE play_neml.cricket_match_states
SET outcome_type = 'NO_RESULT'
WHERE outcome_type IS NULL AND (result_text ILIKE 'NO RESULT%' OR result_text ILIKE 'ABANDONED%');

-- The old API stored the active chase target only on the match.
UPDATE play_neml.cricket_innings chase
SET target_override = state.target_runs
FROM play_neml.cricket_match_states state, play_neml.cricket_innings first
WHERE chase.match_id = state.match_id AND first.match_id = chase.match_id
  AND chase.innings_number % 2 = 0 AND first.innings_number = chase.innings_number - 1
  AND chase.target_override IS NULL AND state.target_runs <> first.runs + 1
  AND NOT EXISTS (SELECT 1 FROM play_neml.cricket_innings later
                  WHERE later.match_id = chase.match_id AND later.innings_number > chase.innings_number);

COMMIT;
