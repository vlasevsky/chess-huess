-- Схема по docs/contract.md §2.

CREATE TABLE users (
    id            UUID PRIMARY KEY,
    email         VARCHAR(254),
    password_hash VARCHAR(100),
    username      VARCHAR(32)  NOT NULL,
    is_guest      BOOLEAN      NOT NULL,
    avatar_url    VARCHAR(1024),
    rating        INTEGER      NOT NULL DEFAULT 1200,
    created_at    TIMESTAMPTZ  NOT NULL,
    updated_at    TIMESTAMPTZ  NOT NULL,
    CONSTRAINT users_guest_has_no_credentials CHECK (
        (is_guest AND email IS NULL AND password_hash IS NULL)
        OR (NOT is_guest AND email IS NOT NULL AND password_hash IS NOT NULL)
    )
);
CREATE UNIQUE INDEX users_email_uq ON users (lower(email));
CREATE UNIQUE INDEX users_username_uq ON users (lower(username));

CREATE TABLE refresh_tokens (
    id         UUID PRIMARY KEY,
    user_id    UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    token_hash VARCHAR(64) NOT NULL UNIQUE, -- SHA-256 hex; сам токен не храним
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX refresh_tokens_user_idx ON refresh_tokens (user_id);

CREATE TABLE games (
    id                 UUID PRIMARY KEY,
    created_by         UUID        NOT NULL REFERENCES users (id),
    mode               VARCHAR(16) NOT NULL CHECK (mode IN ('vs_ai', 'local', 'online')),
    status             VARCHAR(16) NOT NULL CHECK (status IN ('waiting', 'active', 'finished', 'aborted')),
    white_id           UUID REFERENCES users (id),
    black_id           UUID REFERENCES users (id),
    ai_level           SMALLINT CHECK (ai_level BETWEEN 1 AND 8),
    time_initial_sec   INTEGER CHECK (time_initial_sec > 0),
    time_increment_sec INTEGER CHECK (time_increment_sec >= 0),
    initial_fen        VARCHAR(100) NOT NULL,
    current_fen        VARCHAR(100) NOT NULL,
    pgn                TEXT         NOT NULL DEFAULT '',
    result             VARCHAR(7)   NOT NULL DEFAULT '*' CHECK (result IN ('1-0', '0-1', '1/2-1/2', '*')),
    end_reason         VARCHAR(24) CHECK (end_reason IN (
                           'checkmate', 'resign', 'timeout', 'stalemate', 'insufficient_material',
                           'threefold', 'fifty_moves', 'agreement', 'abandoned')),
    invite_code        VARCHAR(16) UNIQUE,
    created_at         TIMESTAMPTZ NOT NULL,
    updated_at         TIMESTAMPTZ NOT NULL,
    CONSTRAINT games_ai_level_only_vs_ai CHECK ((mode = 'vs_ai') = (ai_level IS NOT NULL)),
    CONSTRAINT games_time_control_pair CHECK ((time_initial_sec IS NULL) = (time_increment_sec IS NULL))
);
CREATE INDEX games_created_by_idx ON games (created_by, created_at DESC);
CREATE INDEX games_white_idx ON games (white_id, created_at DESC);
CREATE INDEX games_black_idx ON games (black_id, created_at DESC);

CREATE TABLE moves (
    game_id    UUID        NOT NULL REFERENCES games (id) ON DELETE CASCADE,
    ply        INTEGER     NOT NULL CHECK (ply >= 1),
    san        VARCHAR(16) NOT NULL,
    uci        VARCHAR(5)  NOT NULL,
    fen_after  VARCHAR(100) NOT NULL,
    clock_ms   BIGINT,
    created_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (game_id, ply)
);

CREATE TABLE analyses (
    game_id    UUID PRIMARY KEY REFERENCES games (id) ON DELETE CASCADE,
    engine     VARCHAR(64)  NOT NULL,
    depth      INTEGER      NOT NULL CHECK (depth > 0),
    moves      JSONB        NOT NULL,
    accuracy_w NUMERIC(5, 2) NOT NULL CHECK (accuracy_w BETWEEN 0 AND 100),
    accuracy_b NUMERIC(5, 2) NOT NULL CHECK (accuracy_b BETWEEN 0 AND 100),
    created_at TIMESTAMPTZ  NOT NULL
);
