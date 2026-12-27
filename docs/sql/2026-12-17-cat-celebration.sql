ALTER TABLE play_neml.tournament_settings
    ADD COLUMN IF NOT EXISTS cat_celebration_price NUMERIC(14,2) CHECK (cat_celebration_price > 0);
