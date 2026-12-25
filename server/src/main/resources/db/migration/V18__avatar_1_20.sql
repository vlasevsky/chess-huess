-- CHE-186: avatar — номер монстра в альбоме, 1–20 (contract §1 AvatarId). Номера 1–3 значат то же, что и раньше.
ALTER TABLE users
    DROP CONSTRAINT users_avatar_check,
    ADD CONSTRAINT users_avatar_check CHECK (avatar BETWEEN 1 AND 20);
