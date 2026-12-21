package com.chesshuess.server.api.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

/** Тела запросов /games (contract §3). */
public final class GameRequests {

    private GameRequests() {
    }

    public record Create(
            @NotNull @Pattern(regexp = "vs_ai|local|online") String mode,
            @Min(1) @Max(8) Integer aiLevel,
            @Valid TimeControlDto timeControl,
            @Pattern(regexp = "w|b|random") String color) {
    }

    public record Join(@NotBlank String inviteCode) {
    }

    public record MakeMove(@NotNull String uci, @NotNull @Min(1) Integer ply) {
    }

    public record Draw(@NotNull @Pattern(regexp = "offer|accept|decline") String action) {
    }

    public record Takeback(@NotNull @Pattern(regexp = "offer|accept|decline|cancel") String action) {
    }

    public record Rematch(@NotNull @Pattern(regexp = "offer|accept|decline|cancel") String action) {
    }
}
