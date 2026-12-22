package com.chesshuess.server.api.dto;

import com.chesshuess.server.domain.Game;

/** contract §2 Game.ratingChange: рейтинг обеих сторон до и после рейтинговой партии. */
public record RatingChangesDto(RatingChange w, RatingChange b) {

    public record RatingChange(int before, int after) {
    }

    /** {@code null}, если партия рейтинг не меняла. */
    static RatingChangesDto of(Game g) {
        return g.getWhiteRatingAfter() == null ? null : new RatingChangesDto(
                new RatingChange(g.getWhiteRatingBefore(), g.getWhiteRatingAfter()),
                new RatingChange(g.getBlackRatingBefore(), g.getBlackRatingAfter()));
    }
}
