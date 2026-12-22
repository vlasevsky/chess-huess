-- Доля рейтинговых партий с живым соперником по дням. Главная метрика: когда она растёт, ИИ-игроков можно убирать.
SELECT (g.created_at AT TIME ZONE 'UTC')::date AS day,
       count(*) AS games,
       count(*) FILTER (WHERE NOT w.is_ai AND NOT b.is_ai) AS live_games,
       round(100.0 * count(*) FILTER (WHERE NOT w.is_ai AND NOT b.is_ai) / count(*), 1) AS live_percent
FROM games g
JOIN users w ON w.id = g.white_id
JOIN users b ON b.id = g.black_id
WHERE g.rated AND g.status <> 'aborted' AND g.created_at > now() - interval '30 days'
GROUP BY day
ORDER BY day;
