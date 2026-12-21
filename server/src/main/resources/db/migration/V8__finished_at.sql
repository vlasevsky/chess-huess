-- contract v0.9 §3 «История и статистика»: когда партия закончилась.
-- updated_at не подходит: его двигают предложения реванша уже после конца партии.
ALTER TABLE games ADD COLUMN finished_at TIMESTAMPTZ;

-- У старых партий конец — последний ход, а без ходов — последнее изменение.
UPDATE games g
SET finished_at = COALESCE((SELECT max(m.created_at) FROM moves m WHERE m.game_id = g.id), g.updated_at)
WHERE g.status = 'finished';

ALTER TABLE games ADD CONSTRAINT games_finished_at_only_finished
    CHECK ((status = 'finished') = (finished_at IS NOT NULL));

-- История игрока: законченные партии, новые сверху.
CREATE INDEX games_white_finished_idx ON games (white_id, finished_at DESC, id DESC) WHERE status = 'finished';
CREATE INDEX games_black_finished_idx ON games (black_id, finished_at DESC, id DESC) WHERE status = 'finished';
