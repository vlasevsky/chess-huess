package com.chesshuess.server.api.dto;

import com.chesshuess.server.domain.GameMove;
import java.time.Instant;
import java.util.UUID;

/** contract §2 Move. */
public record MoveDto(UUID gameId, int ply, String san, String uci, String fenAfter, Long clockMs, Integer timeMs,
                      Instant createdAt) {

    public static MoveDto from(GameMove m) {
        return new MoveDto(m.getGameId(), m.getPly(), m.getSan(), m.getUci(), m.getFenAfter(), m.getClockMs(),
                m.getTimeMs(), m.getCreatedAt());
    }
}
