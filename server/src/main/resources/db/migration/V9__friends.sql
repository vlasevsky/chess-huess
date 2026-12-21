-- contract v0.10 §3 «Друзья», «Вызов друга на партию», «Чужой профиль и приватность».

ALTER TABLE users ADD COLUMN history_visibility VARCHAR(8) NOT NULL DEFAULT 'friends'
    CHECK (history_visibility IN ('all', 'friends', 'nobody'));
ALTER TABLE users ADD COLUMN friend_requests VARCHAR(8) NOT NULL DEFAULT 'all'
    CHECK (friend_requests IN ('all', 'nobody'));

-- Поиск по началу username.
CREATE INDEX users_username_prefix_idx ON users (lower(username) text_pattern_ops) WHERE NOT is_guest;

-- Дружба взаимная, поэтому строка одна: меньший id слева.
CREATE TABLE friendships (
    user_low   UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    user_high  UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (user_low, user_high),
    CHECK (user_low < user_high)
);
CREATE INDEX friendships_high_idx ON friendships (user_high);

CREATE TABLE friend_requests (
    from_id    UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    to_id      UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (from_id, to_id),
    CHECK (from_id <> to_id)
);
CREATE INDEX friend_requests_to_idx ON friend_requests (to_id, created_at DESC);
-- Встречная заявка — это согласие, двух строк на пару не бывает.
CREATE UNIQUE INDEX friend_requests_pair_uq ON friend_requests (least(from_id, to_id), greatest(from_id, to_id));

CREATE TABLE blocks (
    blocker_id UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    blocked_id UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (blocker_id, blocked_id),
    CHECK (blocker_id <> blocked_id)
);
CREATE INDEX blocks_blocked_idx ON blocks (blocked_id);

-- Только действующие вызовы: ответ, отзыв и истечение срока удаляют строку.
CREATE TABLE challenges (
    id                 UUID PRIMARY KEY,
    from_id            UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    to_id              UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    color              VARCHAR(6)  NOT NULL CHECK (color IN ('w', 'b', 'random')),
    time_initial_sec   INTEGER,
    time_increment_sec INTEGER,
    created_at         TIMESTAMPTZ NOT NULL,
    expires_at         TIMESTAMPTZ NOT NULL,
    CHECK (from_id <> to_id),
    CHECK ((time_initial_sec IS NULL) = (time_increment_sec IS NULL))
);
CREATE UNIQUE INDEX challenges_pair_uq ON challenges (least(from_id, to_id), greatest(from_id, to_id));
CREATE INDEX challenges_from_idx ON challenges (from_id);
CREATE INDEX challenges_to_idx ON challenges (to_id);
CREATE INDEX challenges_expires_idx ON challenges (expires_at);
