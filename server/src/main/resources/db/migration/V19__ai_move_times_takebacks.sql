-- contract v0.17 §3 «Время ходов и отмены»: приходит с партией против ИИ, у старых партий неизвестно (NULL).
ALTER TABLE moves ADD COLUMN time_ms INTEGER CHECK (time_ms BETWEEN 0 AND 86400000);
ALTER TABLE games ADD COLUMN takebacks INTEGER CHECK (takebacks BETWEEN 0 AND 1000);
