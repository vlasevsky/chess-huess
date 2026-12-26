package com.chesshuess.server.domain;

import java.time.Instant;
import java.util.UUID;

/** Оплаченная проверка хода (contract §3). */
public record MoveCheck(UUID gameId, int ply, String fenBefore, String uci, String classification, int price,
                        Instant createdAt) {
}
