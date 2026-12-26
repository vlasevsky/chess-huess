-- CHE-227: перенос прогресса гостя, один на аккаунт. Ответ нужен для повтора с тем же op_id, пока жив аккаунт.
ALTER TABLE player_progress
    ADD COLUMN import_op_id  UUID,
    ADD COLUMN import_result JSONB,
    ADD CONSTRAINT player_progress_import_check
        CHECK (num_nonnulls(imported_at, import_op_id, import_result) IN (0, 3));
