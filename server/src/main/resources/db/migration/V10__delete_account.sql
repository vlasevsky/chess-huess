-- contract v0.10 §3 «Чужой профиль и приватность», DELETE /me: строка остаётся безымянной,
-- потому что на неё ссылаются партии соперников.
ALTER TABLE users ADD COLUMN deleted_at TIMESTAMPTZ;
ALTER TABLE users ADD CONSTRAINT users_deleted_is_anonymous CHECK (deleted_at IS NULL OR is_guest);
