package com.chesshuess.server.ai;

import java.util.List;

/**
 * Откуда ИИ-игрок берёт ходы и оценку позиции. Настоящий движок подключается заменой этой реализации:
 * остальной сервер знает только этот интерфейс. Методы могут считать долго и бросать исключение.
 */
public interface ChessEngine {

    /** Партия от начальной позиции; ходы в UCI. */
    record Position(String initialFen, List<String> moves) {
    }

    /**
     * Что решила сторона, чей ход.
     *
     * @param move       ход в UCI
     * @param eval       оценка позиции в пешках глазами этой стороны: больше нуля — ей лучше
     * @param complexity от 1 (выбор ясен) до 3 (лучшие ходы почти равны): во столько раз дольше думаем
     * @param loss       на сколько пешек выбранный ход хуже лучшего; 0 — сыгран лучший
     * @param obvious    единственный ход или очевидное взятие в ответ
     */
    record Thought(String move, double eval, double complexity, double loss, boolean obvious) {
    }

    /**
     * @param level   сила из {@code ai_players.engine_level}, 1 — самая слабая, 20 — самая сильная
     * @param hurried цейтнот: ошибки чаще
     */
    Thought think(Position position, int level, boolean hurried);

    /** Оценка в пешках глазами стороны, чей ход. */
    double evaluate(Position position);

    /** Движок отвечает. Нет — ИИ-игроков в новые партии не подставляем. */
    default boolean available() {
        return true;
    }
}
