BEGIN;

ALTER TABLE play_neml.auction_state
    ADD COLUMN IF NOT EXISTS last_turn_team_id uuid;

COMMIT;
