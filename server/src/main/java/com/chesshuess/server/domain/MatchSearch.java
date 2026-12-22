package com.chesshuess.server.domain;

import java.time.Instant;
import java.util.UUID;

/** Идущий поиск соперника; {@code aiAfter} — когда можно предложить ИИ-игрока, {@code rating} — текущий рейтинг. */
public record MatchSearch(UUID playerId, int timeInitialSec, int timeIncrementSec, Instant startedAt, Instant aiAfter,
                          int rating) {

    public boolean sameTimeControl(MatchSearch other) {
        return timeInitialSec == other.timeInitialSec && timeIncrementSec == other.timeIncrementSec;
    }
}
