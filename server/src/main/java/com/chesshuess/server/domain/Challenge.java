package com.chesshuess.server.domain;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

/** Действующий вызов на партию (contract §3 «Вызов друга на партию»). {@code color} — цвет вызвавшего. */
public record Challenge(UUID id, UUID fromId, UUID toId, String color, Integer timeInitialSec,
                        Integer timeIncrementSec, Instant createdAt, Instant expiresAt) {

    public static final Duration TTL = Duration.ofMinutes(5);

    public UUID other(UUID userId) {
        return fromId.equals(userId) ? toId : fromId;
    }
}
