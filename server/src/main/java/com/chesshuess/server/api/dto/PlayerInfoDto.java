package com.chesshuess.server.api.dto;

import com.chesshuess.server.domain.User;
import com.chesshuess.server.service.ProfileService;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.UUID;

/** contract §2 PlayerInfo. Ник и аватар берутся из текущего профиля, копии в партии нет. */
public record PlayerInfoDto(
        UUID id,
        String username,
        String displayName,
        @Schema(minimum = "" + ProfileService.AVATAR_MIN, maximum = "" + ProfileService.AVATAR_MAX) int avatar,
        int rating,
        boolean ratingProvisional,
        boolean isGuest) {

    public static PlayerInfoDto from(User u) {
        return u == null ? null : new PlayerInfoDto(u.getId(), u.getUsername(), u.getDisplayName(), u.getAvatar(),
                u.getRating(), u.isRatingProvisional(), u.isGuest());
    }
}
