-- Сила ИИ-игроков на деле: последние 100 партий каждой настройки движка против людей. Раз в неделю.
-- diff дальше 75 при games = 100 — меняем настройку в StockfishLevel, а не якорь (README, «Калибровка»).
WITH played AS (
    SELECT a.engine_level, a.anchor,
           CASE WHEN g.white_id = a.user_id THEN g.black_rating_before ELSE g.white_rating_before END AS opponent,
           CASE WHEN g.result = '1/2-1/2' THEN 0.5
                WHEN (g.result = '1-0') = (g.white_id = a.user_id) THEN 1 ELSE 0 END AS score,
           row_number() OVER (PARTITION BY a.engine_level ORDER BY g.finished_at DESC) AS n
    FROM ai_players a
    JOIN games g ON a.user_id IN (g.white_id, g.black_id)
    JOIN users u ON u.id = CASE WHEN g.white_id = a.user_id THEN g.black_id ELSE g.white_id END AND NOT u.is_ai
    WHERE g.rated AND g.status = 'finished'
), level AS (
    SELECT engine_level, count(*) AS games, avg(anchor) AS anchor, avg(opponent) AS opponent,
           -- Все победы или все поражения: сила неизвестна, берём ближайшую оценку вместо бесконечности.
           least(greatest(avg(score), 0.5 / count(*)), 1 - 0.5 / count(*)) AS score
    FROM played WHERE n <= 100 GROUP BY engine_level
)
SELECT engine_level, games, round(anchor) AS anchor,
       round((opponent + 400 * log(score / (1 - score)))::numeric) AS strength,
       round((opponent + 400 * log(score / (1 - score)) - anchor)::numeric) AS diff
FROM level
ORDER BY engine_level;
