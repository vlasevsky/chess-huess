package com.chesshuess.server.domain;

import java.time.Instant;

/** Полученная награда альбома (contract §3). {@code seen} — окно награды показано. */
public record AlbumReward(int step, Instant claimedAt, boolean seen) {
}
