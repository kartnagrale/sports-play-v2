SET search_path TO play_neml;
CREATE TABLE IF NOT EXISTS auction_strategy (
    role_id uuid PRIMARY KEY REFERENCES championship_roles(id) ON DELETE CASCADE,
    preferences jsonb NOT NULL,
    revision bigint NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS auction_strategy_audit (
    id bigserial PRIMARY KEY,
    role_id uuid NOT NULL REFERENCES auction_strategy(role_id) ON DELETE CASCADE,
    event_version bigint NOT NULL,
    event_type text NOT NULL,
    payload jsonb NOT NULL,
    recorded_at timestamptz NOT NULL DEFAULT now()
);