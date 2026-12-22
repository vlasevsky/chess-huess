-- CHE-196: когда вместо живого соперника можно предложить ИИ-игрока. Хранится, чтобы рестарт не начал отсчёт заново.
ALTER TABLE match_searches ADD COLUMN ai_after TIMESTAMPTZ;
UPDATE match_searches SET ai_after = started_at + interval '15 seconds';
ALTER TABLE match_searches ALTER COLUMN ai_after SET NOT NULL;

-- ИИ-игрок отказал человеку в реванше: больше они не встретятся.
CREATE TABLE ai_refusals (
    player_id  UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    ai_id      UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (player_id, ai_id)
);
