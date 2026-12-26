package com.chesshuess.server.api.dto;

import com.chesshuess.server.domain.Game;
import com.chesshuess.server.domain.GameMove;
import com.chesshuess.server.domain.User;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** DTO публичной ссылки на разбор партии (CHE-248). */
public final class ReviewShareDtos {

    private ReviewShareDtos() {
    }

    /** Состояние доступа к разбору партии для её участника. */
    public record ReviewShare(String token, Instant enabledAt) {
        public static ReviewShare from(Game g) {
            return new ReviewShare(g.getReviewShareToken(), g.getReviewShareEnabledAt());
        }
    }

    /** Минимум публичных данных игрока: без id, username, почты и приватных флагов. */
    public record SharedReviewPlayer(String displayName, int avatar, Integer rating) {
        public static SharedReviewPlayer from(User u, boolean rated) {
            if (u == null) {
                return null;
            }
            return new SharedReviewPlayer(u.getDisplayName(), u.getAvatar(), rated ? u.getRating() : null);
        }
    }

    /** Публичный разбор партии для `/review/{token}` без авторизации. */
    public record SharedGameReview(
            String mode,
            String initialFen,
            String result,
            String endReason,
            TimeControlDto timeControl,
            Integer aiLevel,
            boolean rated,
            RatingChangesDto ratingChange,
            Instant finishedAt,
            SharedReviewPlayer white,
            SharedReviewPlayer black,
            List<String> moves) {

        public static SharedGameReview from(Game g, Map<UUID, User> players, List<GameMove> moves) {
            TimeControlDto tc = g.getTimeInitialSec() == null ? null
                    : new TimeControlDto(g.getTimeInitialSec(), g.getTimeIncrementSec());
            return new SharedGameReview(
                    g.getMode(),
                    g.getInitialFen(),
                    g.getResult(),
                    g.getEndReason(),
                    tc,
                    g.getAiLevel() == null ? null : g.getAiLevel().intValue(),
                    g.isRated(),
                    RatingChangesDto.of(g),
                    g.getFinishedAt(),
                    g.getWhiteId() == null ? null : SharedReviewPlayer.from(players.get(g.getWhiteId()), g.isRated()),
                    g.getBlackId() == null ? null : SharedReviewPlayer.from(players.get(g.getBlackId()), g.isRated()),
                    moves.stream().map(GameMove::getUci).toList());
        }
    }
}
