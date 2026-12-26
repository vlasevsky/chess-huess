package com.chesshuess.server.api.dto;

import com.chesshuess.server.domain.Game;
import com.chesshuess.server.domain.User;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/** contract §2 Game. */
public record GameDto(
        UUID id,
        String mode,
        String status,
        UUID whiteId,
        UUID blackId,
        PlayerInfoDto white,
        PlayerInfoDto black,
        Integer aiLevel,
        TimeControlDto timeControl,
        String initialFen,
        String currentFen,
        String pgn,
        String result,
        String endReason,
        String inviteCode,
        String drawOfferBy,
        String takebackOfferBy,
        String rematchOfferBy,
        boolean rematchDeclined,
        UUID rematchGameId,
        ClockDto clock,
        Instant clockRunningSince,
        Instant createdAt,
        Instant updatedAt,
        Instant finishedAt,
        boolean rated,
        RatingChangesDto ratingChange,
        Integer takebacks) {

    /** {@code players} — пользователи партии по id (может не содержать null-игроков). */
    public static GameDto from(Game g, Map<UUID, User> players) {
        TimeControlDto tc = g.getTimeInitialSec() == null ? null
                : new TimeControlDto(g.getTimeInitialSec(), g.getTimeIncrementSec());
        return new GameDto(
                g.getId(), g.getMode(), g.getStatus(), g.getWhiteId(), g.getBlackId(),
                g.getWhiteId() == null ? null : PlayerInfoDto.from(players.get(g.getWhiteId())),
                g.getBlackId() == null ? null : PlayerInfoDto.from(players.get(g.getBlackId())),
                g.getAiLevel() == null ? null : g.getAiLevel().intValue(),
                tc, g.getInitialFen(), g.getCurrentFen(), g.getPgn(), g.getResult(), g.getEndReason(),
                g.getInviteCode(), g.getDrawOfferBy(), g.getTakebackOfferBy(),
                g.getRematchOfferBy(), g.isRematchDeclined(), g.getRematchGameId(),
                g.getClockWMs() == null ? null : new ClockDto(g.getClockWMs(), g.getClockBMs()),
                g.getClockRunningSince(), g.getCreatedAt(), g.getUpdatedAt(), g.getFinishedAt(),
                g.isRated(), RatingChangesDto.of(g), g.getTakebacks());
    }

    /** Партия в чужой истории (contract §3 «Чужой профиль и приватность»): без кода приглашения. */
    public GameDto withoutInviteCode() {
        return new GameDto(id, mode, status, whiteId, blackId, white, black, aiLevel, timeControl, initialFen,
                currentFen, pgn, result, endReason, null, drawOfferBy, takebackOfferBy, rematchOfferBy,
                rematchDeclined, rematchGameId, clock, clockRunningSince, createdAt, updatedAt, finishedAt,
                rated, ratingChange, takebacks);
    }
}
