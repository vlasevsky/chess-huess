-- Возврат: сколько людей сыграли рейтинговую партию через день и через 7 дней после первой, по дню первой партии.
-- День, который ещё не закончился, показан как NULL.
WITH days AS (
    SELECT DISTINCT u.id AS player_id, (g.created_at AT TIME ZONE 'UTC')::date AS day
    FROM games g
    JOIN users u ON u.id IN (g.white_id, g.black_id)
    WHERE g.rated AND g.status <> 'aborted' AND NOT u.is_ai
), cohorts AS (
    SELECT player_id, min(day) AS first_day FROM days GROUP BY player_id
)
SELECT c.first_day,
       count(*) AS players,
       CASE WHEN c.first_day + 1 < (now() AT TIME ZONE 'UTC')::date
            THEN round(100.0 * count(d1.day) / count(*), 1) END AS day1_percent,
       CASE WHEN c.first_day + 7 < (now() AT TIME ZONE 'UTC')::date
            THEN round(100.0 * count(d7.day) / count(*), 1) END AS day7_percent
FROM cohorts c
LEFT JOIN days d1 ON d1.player_id = c.player_id AND d1.day = c.first_day + 1
LEFT JOIN days d7 ON d7.player_id = c.player_id AND d7.day = c.first_day + 7
WHERE c.first_day > (now() AT TIME ZONE 'UTC')::date - 30
GROUP BY c.first_day
ORDER BY c.first_day;
