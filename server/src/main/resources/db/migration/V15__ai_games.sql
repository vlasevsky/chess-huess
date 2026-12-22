-- CHE-198: ИИ-игроки ходят на сервере. Когда сервер последний раз вёл их партии: после рестарта по этой
-- отметке видно, сколько соперники ждали. Строка одна.
CREATE TABLE ai_heartbeat (
    id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
    at TIMESTAMPTZ NOT NULL
);

-- Партии, которые ведёт сервер: идущие и только что законченные (в них отвечают на реванш).
CREATE INDEX games_rated_active_idx ON games (id) WHERE rated AND status = 'active';
CREATE INDEX games_rated_finished_idx ON games (finished_at) WHERE rated;
