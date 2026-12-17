package com.chesshuess.server.api.dto;

/** contract §2 Game.clock: остаток обеих сторон в мс на момент clockRunningSince. */
public record ClockDto(long w, long b) {
}
