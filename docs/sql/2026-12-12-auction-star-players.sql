ALTER TABLE play_neml.auction_state
    ADD COLUMN IF NOT EXISTS star_player_ids uuid[];
