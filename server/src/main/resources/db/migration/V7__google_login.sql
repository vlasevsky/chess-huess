-- contract v0.8 §3 «Вход через Google»: аккаунт может быть с паролем, с Google или с обоими.
-- google_sub — постоянный id пользователя Google (claim sub), почта Google может меняться.
ALTER TABLE users ADD COLUMN google_sub VARCHAR(255);
CREATE UNIQUE INDEX users_google_sub_uq ON users (google_sub);

ALTER TABLE users DROP CONSTRAINT users_guest_has_no_credentials;
ALTER TABLE users ADD CONSTRAINT users_guest_has_no_credentials CHECK (
    (is_guest AND email IS NULL AND password_hash IS NULL AND google_sub IS NULL)
    OR (NOT is_guest AND email IS NOT NULL AND (password_hash IS NOT NULL OR google_sub IS NOT NULL))
);
