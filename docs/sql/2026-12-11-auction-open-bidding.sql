ALTER TABLE play_neml.auction_state
    ADD COLUMN IF NOT EXISTS maximum_bid_pass_team_ids uuid[];
