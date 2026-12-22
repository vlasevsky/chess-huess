-- contract v0.11: рейтинг Glicko-2 и рейтинговая партия. Имеющиеся игроки начинают с 1200 ± 350.
ALTER TABLE users ADD COLUMN rating_deviation  DOUBLE PRECISION NOT NULL DEFAULT 350  CHECK (rating_deviation > 0);
ALTER TABLE users ADD COLUMN rating_volatility DOUBLE PRECISION NOT NULL DEFAULT 0.06 CHECK (rating_volatility > 0);
ALTER TABLE users ADD COLUMN rated_games       INTEGER          NOT NULL DEFAULT 0    CHECK (rated_games >= 0);
ALTER TABLE users ADD COLUMN last_rated_at     TIMESTAMPTZ;

ALTER TABLE games ADD COLUMN rated               BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE games ADD COLUMN white_rating_before INTEGER;
ALTER TABLE games ADD COLUMN white_rating_after  INTEGER;
ALTER TABLE games ADD COLUMN black_rating_before INTEGER;
ALTER TABLE games ADD COLUMN black_rating_after  INTEGER;
ALTER TABLE games ADD CONSTRAINT games_rated_only_online CHECK (
    NOT rated OR (mode = 'online' AND white_id IS NOT NULL AND black_id IS NOT NULL
                  AND time_initial_sec IS NOT NULL));
-- Итог рейтинга есть у каждой законченной рейтинговой партии и только у неё, сразу у обеих сторон.
ALTER TABLE games ADD CONSTRAINT games_rating_change CHECK (
    num_nonnulls(white_rating_before, white_rating_after, black_rating_before, black_rating_after)
        = CASE WHEN rated AND status = 'finished' THEN 4 ELSE 0 END);
