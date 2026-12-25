-- CHE-224: прогресс аккаунта. Дочерние таблицы ссылаются на player_progress, а не на users: вставка в них
-- не ждёт строку игрока, которую держит пересчёт рейтинга, а удаление прогресса стирает всё сразу.
CREATE TABLE player_progress (
    user_id          UUID PRIMARY KEY REFERENCES users (id),
    revision         BIGINT      NOT NULL DEFAULT 1,
    brains           INTEGER     NOT NULL DEFAULT 0 CHECK (brains >= 0), -- всегда сумма brain_operations
    board_skin       VARCHAR(16) NOT NULL,
    piece_skin       VARCHAR(16) NOT NULL,
    background_skin  VARCHAR(16) NOT NULL,
    bonus_day        SMALLINT    NOT NULL DEFAULT 1 CHECK (bonus_day BETWEEN 1 AND 7), -- какой подарок следующий
    last_bonus_date  DATE,
    time_zone        VARCHAR(64),          -- пояс IANA; NULL — клиент его ещё не прислал, день по UTC
    time_zone_set_at TIMESTAMPTZ,
    today            DATE        NOT NULL, -- последний начавшийся день игрока, назад не идёт
    day_started_at   TIMESTAMPTZ NOT NULL,
    imported_at      TIMESTAMPTZ,          -- перенос прогресса гостя (CHE-227)
    created_at       TIMESTAMPTZ NOT NULL
);

CREATE TABLE brain_operations (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id    UUID        NOT NULL REFERENCES player_progress (user_id) ON DELETE CASCADE,
    amount     INTEGER     NOT NULL CHECK (amount <> 0),
    reason     VARCHAR(16) NOT NULL CHECK (reason IN ('start', 'guest_import', 'daily_bonus', 'quest', 'daily_puzzle',
                                                      'album_reward', 'skin', 'monster', 'move_check', 'purchase')),
    ref        VARCHAR(64) NOT NULL, -- за что именно: день, ступень, скин, номер монстра, проверка
    created_at TIMESTAMPTZ NOT NULL,
    UNIQUE (user_id, reason, ref)
);

CREATE TABLE player_monsters (
    user_id     UUID        NOT NULL REFERENCES player_progress (user_id) ON DELETE CASCADE,
    monster_no  SMALLINT    NOT NULL CHECK (monster_no BETWEEN 1 AND 20),
    source      VARCHAR(16) NOT NULL CHECK (source IN ('start', 'ai_win', 'brilliant', 'online_game', 'daily_bonus',
                                                       'daily_puzzle', 'shop', 'guest_import')),
    obtained_at TIMESTAMPTZ NOT NULL,
    seen        BOOLEAN     NOT NULL,
    PRIMARY KEY (user_id, monster_no)
);

-- Бесплатные скины есть у всех, строк для них нет.
CREATE TABLE player_skins (
    user_id     UUID        NOT NULL REFERENCES player_progress (user_id) ON DELETE CASCADE,
    category    VARCHAR(16) NOT NULL CHECK (category IN ('board', 'pieces', 'background')),
    skin_id     VARCHAR(16) NOT NULL,
    source      VARCHAR(16) NOT NULL CHECK (source IN ('shop', 'album', 'guest_import')),
    obtained_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (user_id, category, skin_id)
);

CREATE TABLE album_rewards (
    user_id    UUID        NOT NULL REFERENCES player_progress (user_id) ON DELETE CASCADE,
    step       SMALLINT    NOT NULL CHECK (step IN (5, 10, 15, 20)),
    claimed_at TIMESTAMPTZ NOT NULL,
    seen       BOOLEAN     NOT NULL DEFAULT FALSE,
    PRIMARY KEY (user_id, step)
);

-- Строка появляется, когда задача выполнена.
CREATE TABLE daily_quests (
    user_id    UUID        NOT NULL REFERENCES player_progress (user_id) ON DELETE CASCADE,
    day        DATE        NOT NULL,
    quest      VARCHAR(16) NOT NULL CHECK (quest IN ('win', 'friend')),
    done_at    TIMESTAMPTZ NOT NULL,
    claimed_at TIMESTAMPTZ,
    carried_on DATE, -- в какой день сервер сам начислил незабранную награду
    PRIMARY KEY (user_id, day, quest)
);

CREATE TABLE daily_puzzles (
    user_id    UUID        NOT NULL REFERENCES player_progress (user_id) ON DELETE CASCADE,
    day        DATE        NOT NULL,
    difficulty VARCHAR(8)  NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
    hint_used  BOOLEAN     NOT NULL DEFAULT FALSE,
    solved_at  TIMESTAMPTZ,
    PRIMARY KEY (user_id, day)
);

-- Партия против ИИ и на одном экране попадает на сервер после конца или никогда: внешнего ключа на games нет.
CREATE TABLE move_checks (
    user_id        UUID         NOT NULL REFERENCES player_progress (user_id) ON DELETE CASCADE,
    game_id        UUID         NOT NULL,
    n              INTEGER      NOT NULL CHECK (n >= 1), -- какая по счёту проверка в партии
    ply            INTEGER      NOT NULL CHECK (ply >= 1),
    fen_before     VARCHAR(100) NOT NULL,
    uci            VARCHAR(5)   NOT NULL,
    classification VARCHAR(16)  NOT NULL,
    price          INTEGER      NOT NULL CHECK (price >= 0),
    created_at     TIMESTAMPTZ  NOT NULL,
    PRIMARY KEY (user_id, game_id, n),
    UNIQUE (user_id, game_id, fen_before, uci)
);

-- Выполненные действия: повтор с тем же op_id получает прежний ответ.
CREATE TABLE progress_operations (
    user_id    UUID        NOT NULL REFERENCES player_progress (user_id) ON DELETE CASCADE,
    op_id      UUID        NOT NULL,
    action     TEXT        NOT NULL,
    brains     INTEGER     NOT NULL,
    monster_no SMALLINT,
    created_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (user_id, op_id)
);

CREATE TABLE account_settings (
    user_id    UUID PRIMARY KEY REFERENCES users (id),
    settings   JSONB       NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
);
