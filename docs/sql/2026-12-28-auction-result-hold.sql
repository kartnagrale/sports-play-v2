ALTER TABLE play_neml.auction_state
    ADD COLUMN IF NOT EXISTS pending_result_player_id UUID REFERENCES play_neml.players(id);
