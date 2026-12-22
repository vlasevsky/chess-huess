package com.chesshuess.server.domain;

import java.time.Instant;
import java.util.UUID;

/** Идущий поиск соперника; {@code rating} — текущий рейтинг игрока. */
public record MatchSearch(UUID playerId, int timeInitialSec, int timeIncrementSec, Instant startedAt, int rating) {

    public boolean sameTimeControl(MatchSearch other) {
        return timeInitialSec == other.timeInitialSec && timeIncrementSec == other.timeIncrementSec;
    }
}
