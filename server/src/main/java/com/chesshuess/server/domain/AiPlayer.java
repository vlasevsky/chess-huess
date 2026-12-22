package com.chesshuess.server.domain;

import java.util.UUID;

/**
 * Настройки ИИ-игрока; сам он — обычная строка {@code users}.
 *
 * @param anchor        замеренная сила: к ней тянется видимый рейтинг
 * @param engineLevel   номер настройки силы движка, 1 — самая слабая
 * @param tempo         стиль: множитель времени на ход
 * @param resignFactor  стиль: множитель склонности сдаваться
 * @param drawFactor    стиль: множитель склонности к ничьей
 * @param rematchFactor стиль: множитель согласия на реванш
 */
public record AiPlayer(UUID id, int anchor, int engineLevel, double tempo, double resignFactor, double drawFactor,
                       double rematchFactor) {
}
