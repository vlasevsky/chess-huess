-- Чем кончаются поиски по дням. Растёт доля отмен — ждать соперника слишком долго.
SELECT (started_at AT TIME ZONE 'UTC')::date AS day,
       count(*) AS searches,
       count(*) FILTER (WHERE outcome = 'human') AS found_human,
       count(*) FILTER (WHERE outcome = 'ai') AS found_ai,
       count(*) FILTER (WHERE outcome = 'cancelled') AS cancelled,
       count(*) FILTER (WHERE outcome = 'left') AS left_site,
       round(100.0 * count(*) FILTER (WHERE outcome = 'cancelled') / count(*), 1) AS cancelled_percent,
       round(percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM ended_at - started_at))
           FILTER (WHERE outcome = 'cancelled')::numeric, 1) AS median_cancel_second
FROM search_log
WHERE started_at > now() - interval '30 days'
GROUP BY day
ORDER BY day;
