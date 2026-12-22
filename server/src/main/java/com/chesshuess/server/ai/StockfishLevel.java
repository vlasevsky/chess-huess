package com.chesshuess.server.ai;

import java.util.List;

/**
 * Настройка силы ИИ-игрока на Stockfish, {@code ai_players.engine_level}.
 *
 * @param nodes сколько позиций смотрит движок
 * @param lines сколько ходов сравнивает
 * @param noise средняя ошибка оценки каждого хода в пешках
 */
record StockfishLevel(int nodes, int lines, double noise) {

    /** От 1 до 20. Предварительные: силу каждой измеряет калибровка (CHE-201). */
    static final List<StockfishLevel> ALL = List.of(
            new StockfishLevel(400, 40, 4.6),
            new StockfishLevel(400, 40, 4.0),
            new StockfishLevel(400, 40, 3.4),
            new StockfishLevel(500, 40, 2.8),
            new StockfishLevel(600, 40, 2.0),
            new StockfishLevel(600, 40, 1.5),
            new StockfishLevel(1000, 30, 1.0),
            new StockfishLevel(1500, 30, 0.75),
            new StockfishLevel(2200, 20, 0.6),
            new StockfishLevel(2800, 20, 0.5),
            new StockfishLevel(3400, 18, 0.45),
            new StockfishLevel(4000, 15, 0.4),
            new StockfishLevel(5000, 14, 0.35),
            new StockfishLevel(6000, 12, 0.3),
            new StockfishLevel(9000, 10, 0.23),
            new StockfishLevel(10000, 10, 0.205),
            new StockfishLevel(11500, 9, 0.185),
            new StockfishLevel(13000, 8, 0.17),
            new StockfishLevel(18000, 6, 0.12),
            new StockfishLevel(25000, 5, 0.08));

    static StockfishLevel of(int level) {
        return ALL.get(level - 1);
    }
}
