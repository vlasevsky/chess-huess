-- Сколько секунд проходит от «Найти соперника» до партии и до первого хода, отдельно для живых и ИИ-игроков.
SELECT s.outcome AS opponent,
       count(*) AS searches,
       round(percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM s.ended_at - s.started_at))::numeric, 1)
           AS median_to_game,
       round(percentile_cont(0.9) WITHIN GROUP (ORDER BY extract(epoch FROM s.ended_at - s.started_at))::numeric, 1)
           AS p90_to_game,
       round(percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM m.created_at - s.started_at))::numeric, 1)
           AS median_to_first_move
FROM search_log s
LEFT JOIN moves m ON m.game_id = s.game_id AND m.ply = 1
WHERE s.outcome IN ('human', 'ai') AND s.started_at > now() - interval '30 days'
GROUP BY s.outcome
ORDER BY s.outcome;
