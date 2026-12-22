-- CHE-199: чем кончились поиски соперника. По этой таблице считают метрики режима (server/metrics).
-- Личный поиск удаляется вместе с аккаунтом.
CREATE TABLE search_log (
    id                 BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    player_id          UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    rating             INTEGER     NOT NULL,
    time_initial_sec   INTEGER     NOT NULL,
    time_increment_sec INTEGER     NOT NULL,
    started_at         TIMESTAMPTZ NOT NULL,
    ended_at           TIMESTAMPTZ NOT NULL,
    -- human, ai — нашёлся соперник; cancelled — отменил игрок; left — ушёл с сайта или режим выключили;
    -- other_game — начал другую онлайн-партию.
    outcome            VARCHAR(12) NOT NULL CHECK (outcome IN ('human', 'ai', 'cancelled', 'left', 'other_game')),
    game_id            UUID REFERENCES games (id) ON DELETE SET NULL,
    CHECK ((outcome IN ('human', 'ai')) OR game_id IS NULL)
);
CREATE INDEX search_log_started_idx ON search_log (started_at);
CREATE INDEX search_log_player_idx ON search_log (player_id);
CREATE INDEX search_log_game_idx ON search_log (game_id);
