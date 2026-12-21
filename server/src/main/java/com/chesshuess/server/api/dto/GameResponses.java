package com.chesshuess.server.api.dto;

import java.util.List;
import java.util.UUID;

/** Тела ответов /games (contract §3). */
public final class GameResponses {

    private GameResponses() {
    }

    public record MakeMove(GameDto game, MoveDto move) {
    }

    /** Страница истории; {@code nextCursor} == null — дальше пусто. */
    public record GamePage(List<GameDto> items, String nextCursor) {
    }

    public record ScoreLine(long wins, long draws, long losses) {
    }

    public record PlayerStats(ScoreLine online, ScoreLine vsAi) {
    }

    public record WithMoves(GameDto game, List<MoveDto> moves) {
    }

    public record InvitePreview(UUID gameId, String status, PlayerInfoDto creator, String creatorColor,
                                TimeControlDto timeControl) {
    }
}
