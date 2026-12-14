package com.chesshuess.server.api.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;

/** contract §1 TimeControl. */
public record TimeControlDto(@Min(1) @Max(10800) int initialSec, @Min(0) @Max(180) int incrementSec) {
}
