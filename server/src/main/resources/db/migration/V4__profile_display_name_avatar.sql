-- contract v0.5 §2 Profile/PlayerInfo, §3 «Профиль гостя»: ник и пресет аватара.
-- display_name — 1–16 символов Unicode после trim (VARCHAR в PostgreSQL считает символы, не байты).
ALTER TABLE users
    ADD COLUMN display_name VARCHAR(16),
    ADD COLUMN avatar       SMALLINT NOT NULL DEFAULT 1 CHECK (avatar BETWEEN 1 AND 3);

-- Пользователи, созданные до миграции, получают ник по умолчанию «Игрок #NNN».
UPDATE users SET display_name = 'Игрок #' || (100 + floor(random() * 900))::int WHERE display_name IS NULL;

ALTER TABLE users
    ALTER COLUMN display_name SET NOT NULL,
    ADD CONSTRAINT users_display_name_not_blank CHECK (length(btrim(display_name)) > 0);
