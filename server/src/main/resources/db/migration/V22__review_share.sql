ALTER TABLE games
    ADD COLUMN review_share_token VARCHAR(32),
    ADD COLUMN review_share_enabled_at TIMESTAMPTZ;

CREATE UNIQUE INDEX games_review_share_token_idx
    ON games (review_share_token)
    WHERE review_share_token IS NOT NULL;
