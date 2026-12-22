-- Сколько рейтинговых партий подряд играют люди. Новая сессия начинается, если между партиями больше 30 минут.
WITH played AS (
    SELECT u.id AS player_id, g.created_at,
           lag(coalesce(g.finished_at, g.created_at)) OVER (PARTITION BY u.id ORDER BY g.created_at) AS previous_end
    FROM games g
    JOIN users u ON u.id IN (g.white_id, g.black_id)
    WHERE g.rated AND g.status <> 'aborted' AND NOT u.is_ai AND g.created_at > now() - interval '30 days'
), numbered AS (
    SELECT player_id,
           sum(CASE WHEN previous_end IS NULL OR created_at - previous_end > interval '30 minutes' THEN 1 ELSE 0 END)
               OVER (PARTITION BY player_id ORDER BY created_at) AS session
    FROM played
), sessions AS (
    SELECT player_id, session, count(*) AS games FROM numbered GROUP BY player_id, session
)
SELECT count(*) AS sessions,
       count(DISTINCT player_id) AS players,
       round(avg(games), 2) AS games_per_session,
       max(games) AS longest
FROM sessions;
