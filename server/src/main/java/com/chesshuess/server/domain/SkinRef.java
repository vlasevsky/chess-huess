package com.chesshuess.server.domain;

import jakarta.validation.constraints.NotNull;

/** contract §3 SkinRef: {@code category} — board, pieces, background. Есть ли такой скин, знает {@link ProgressCatalog}. */
public record SkinRef(@NotNull String category, @NotNull String id) {
}
