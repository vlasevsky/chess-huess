package com.chesshuess.server.domain;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

/**
 * Партия глазами ИИ-игрока.
 *
 * @param color         его цвет
 * @param turn          чей ход
 * @param ply           сколько полуходов сделано
 * @param turnSince     когда ход перешёл к {@code turn}
 * @param clockMs       остаток на его часах на момент {@code clockRunningSince}
 */
public record AiGame(UUID id, UUID aiId, String color, int rating, String status, String result, String initialFen,
                     String turn, int ply, Instant turnSince, long initialMs, long clockMs, long opponentClockMs,
                     Instant clockRunningSince, String drawOfferBy, String rematchOfferBy, UUID rematchGameId) {

    public boolean isActive() {
        return "active".equals(status);
    }

    public boolean isMyTurn() {
        return turn.equals(color);
    }

    /** Сколько ходов ИИ-игрок уже сделал. */
    public int myMoves() {
        return "w".equals(color) ? (ply + 1) / 2 : ply / 2;
    }

    /** Остаток на часах ИИ-игрока сейчас. */
    public long clockLeft(Instant now) {
        return isMyTurn() && clockRunningSince != null
                ? clockMs - Duration.between(clockRunningSince, now).toMillis() : clockMs;
    }

    public boolean offeredByOpponent(String offerBy) {
        return offerBy != null && !offerBy.equals(color);
    }

    /** 1 — ИИ-игрок выиграл, 0 — ничья, −1 — проиграл. */
    public int outcome() {
        return switch (result) {
            case "1-0" -> "w".equals(color) ? 1 : -1;
            case "0-1" -> "b".equals(color) ? 1 : -1;
            default -> 0;
        };
    }
}
