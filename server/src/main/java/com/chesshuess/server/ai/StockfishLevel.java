package com.chesshuess.server.ai;

import java.util.List;

/**
 * Настройка силы ИИ-игрока на Stockfish, {@code ai_players.engine_level}.
 *
 * @param nodes сколько позиций смотрит движок
 * @param lines сколько ходов сравнивает
 * @param noise средняя ошибка оценки каждого хода в пешках
 * @param rating замеренный рейтинг: от него отсчитаны якоря ИИ-игроков этой настройки
 */
public record StockfishLevel(int nodes, int lines, double noise, int rating) {

    /** От 1 до 20. Рейтинги измерены 23 декабря 2026 года, как и чем — server/README.md, «Калибровка». */
    static final List<StockfishLevel> ALL = List.of(
            new StockfishLevel(400, 40, 5.4, 589),
            new StockfishLevel(400, 40, 4.6, 688),
            new StockfishLevel(400, 40, 4.0, 756),
            new StockfishLevel(400, 40, 3.4, 810),
            new StockfishLevel(500, 40, 2.8, 850),
            new StockfishLevel(600, 40, 2.0, 916),
            new StockfishLevel(600, 40, 1.75, 1018),
            new StockfishLevel(600, 40, 1.5, 1064),
            new StockfishLevel(1000, 30, 1.0, 1165),
            new StockfishLevel(1500, 30, 0.75, 1248),
            new StockfishLevel(2200, 20, 0.6, 1364),
            new StockfishLevel(3400, 18, 0.45, 1457),
            new StockfishLevel(4000, 15, 0.4, 1547),
            new StockfishLevel(6000, 12, 0.3, 1629),
            new StockfishLevel(7500, 11, 0.265, 1717),
            new StockfishLevel(9000, 10, 0.23, 1805),
            new StockfishLevel(11500, 9, 0.185, 1879),
            new StockfishLevel(13000, 8, 0.17, 1937),
            new StockfishLevel(18000, 6, 0.12, 2112),
            new StockfishLevel(25000, 5, 0.08, 2220));

    public static StockfishLevel of(int level) {
        return ALL.get(level - 1);
    }
}
