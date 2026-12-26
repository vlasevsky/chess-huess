package com.chesshuess.server.domain;

import java.time.Instant;

/** Монстр в альбоме (contract §3). {@code seen} — уже смотрели в альбоме. */
public record OwnedMonster(int no, Instant obtainedAt, boolean seen) {
}
