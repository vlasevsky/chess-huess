-- contract v0.11 §3 «Рейтинговая игра»: кто сейчас ищет соперника. Один поиск на игрока.
CREATE TABLE match_searches (
    player_id          UUID PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    time_initial_sec   INTEGER     NOT NULL CHECK (time_initial_sec > 0),
    time_increment_sec INTEGER     NOT NULL CHECK (time_increment_sec >= 0),
    started_at         TIMESTAMPTZ NOT NULL
);

-- Идущая рейтинговая партия игрока и баланс цветов.
CREATE INDEX games_rated_white_idx ON games (white_id, status) WHERE rated;
CREATE INDEX games_rated_black_idx ON games (black_id, status) WHERE rated;
