-- CHE-201: сила 20 настроек движка измерена (StockfishLevel, server/README.md «Калибровка»). Каждый ИИ-игрок
-- получает ближайшую к своему якорю настройку, а якорь сдвигается к её рейтингу: не дальше 25, не кратен 10.
CREATE TEMP TABLE ai_level (engine_level SMALLINT PRIMARY KEY, rating INTEGER NOT NULL);
INSERT INTO ai_level VALUES
    (1, 589), (2, 688), (3, 756), (4, 810), (5, 850), (6, 916), (7, 1018), (8, 1064), (9, 1165), (10, 1248),
    (11, 1364), (12, 1457), (13, 1547), (14, 1629), (15, 1717), (16, 1805), (17, 1879), (18, 1937), (19, 2112),
    (20, 2220);

UPDATE ai_players a
SET engine_level = n.engine_level,
    anchor = CASE WHEN n.anchor % 10 = 0 THEN n.anchor + sign(n.rating - n.anchor + 0.5) ELSE n.anchor END
FROM (
    SELECT p.user_id, l.engine_level, l.rating,
           greatest(601, least(2199, l.rating + round(least(24, greatest(-24, (p.anchor - l.rating) * 0.5)))))::INTEGER
               AS anchor
    FROM ai_players p
    CROSS JOIN LATERAL (SELECT * FROM ai_level l ORDER BY abs(l.rating - p.anchor), l.engine_level LIMIT 1) l
) n
WHERE n.user_id = a.user_id;

-- Партий на рейтинг ещё не было (режим выключен), поэтому видимый рейтинг начинается с нового якоря.
UPDATE users u SET rating = a.anchor FROM ai_players a WHERE a.user_id = u.id AND u.last_rated_at IS NULL;

DROP TABLE ai_level;
