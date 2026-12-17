-- contract v0.5 §4 «Часы»: серверные часы онлайн-партии.
-- clock_w_ms/clock_b_ms — остаток на момент clock_running_since (Game.clock);
-- deadline_at — служебное: когда партия закончится сама (флаг, 30 с на первый ход, 24 ч в waiting).
ALTER TABLE games
    ADD COLUMN clock_w_ms          BIGINT CHECK (clock_w_ms >= 0),
    ADD COLUMN clock_b_ms          BIGINT CHECK (clock_b_ms >= 0),
    ADD COLUMN clock_running_since TIMESTAMPTZ,
    ADD COLUMN deadline_at         TIMESTAMPTZ,
    ADD CONSTRAINT games_clock_pair CHECK ((clock_w_ms IS NULL) = (clock_b_ms IS NULL));

-- Партии в waiting, созданные до миграции, получают срок 24 ч от создания.
UPDATE games SET deadline_at = created_at + INTERVAL '24 hours' WHERE status = 'waiting';

CREATE INDEX games_deadline_idx ON games (deadline_at) WHERE deadline_at IS NOT NULL;
