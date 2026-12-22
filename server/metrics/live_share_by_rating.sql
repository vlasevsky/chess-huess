-- Доля партий с живым соперником по рейтингу человека перед партией. Партия двух людей считается у каждого.
SELECT p.rating / 200 * 200 AS rating_from,
       count(*) AS games,
       count(*) FILTER (WHERE NOT p.opponent_is_ai) AS live_games,
       round(100.0 * count(*) FILTER (WHERE NOT p.opponent_is_ai) / count(*), 1) AS live_percent
FROM games g
JOIN users w ON w.id = g.white_id
JOIN users b ON b.id = g.black_id
CROSS JOIN LATERAL (VALUES (g.white_rating_before, w.is_ai, b.is_ai), (g.black_rating_before, b.is_ai, w.is_ai))
    AS p (rating, is_ai, opponent_is_ai)
WHERE g.rated AND g.status = 'finished' AND NOT p.is_ai AND g.created_at > now() - interval '30 days'
GROUP BY rating_from
ORDER BY rating_from;
