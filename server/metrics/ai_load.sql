-- Нагрузка прямо сейчас: сколько ИИ-игроков играет, отдыхает после партии (ждут реванша, app.rated.ai.rest)
-- и свободно, по силе. Свободных мало — пора расширять пул.
SELECT a.anchor / 300 * 300 AS anchor_from,
       count(*) AS ai_players,
       count(*) FILTER (WHERE s.playing) AS playing,
       count(*) FILTER (WHERE s.resting AND NOT s.playing) AS resting,
       count(*) FILTER (WHERE NOT s.playing AND NOT s.resting) AS free
FROM ai_players a
CROSS JOIN LATERAL (
    SELECT coalesce(bool_or(g.status = 'active'), FALSE) AS playing,
           coalesce(bool_or(g.finished_at > now() - interval '60 seconds'), FALSE) AS resting
    FROM games g
    WHERE g.rated AND a.user_id IN (g.white_id, g.black_id)
      AND (g.status = 'active' OR g.finished_at > now() - interval '60 seconds')
) s
GROUP BY anchor_from
ORDER BY anchor_from;
