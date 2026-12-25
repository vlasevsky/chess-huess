package com.chesshuess.server.api.dto;

import com.chesshuess.server.domain.User;
import com.chesshuess.server.service.ProfileService;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.UUID;

/** contract §2 Profile. */
public record ProfileDto(
        UUID id,
        String username,
        boolean isGuest,
        String displayName,
        @Schema(minimum = "" + ProfileService.AVATAR_MIN, maximum = "" + ProfileService.AVATAR_MAX) int avatar,
        String avatarUrl,
        int rating,
        boolean ratingProvisional,
        Instant createdAt,
        String email,
        boolean hasPassword,
        boolean hasGoogle) {

    public static ProfileDto from(User u) {
        return new ProfileDto(u.getId(), u.getUsername(), u.isGuest(), u.getDisplayName(), u.getAvatar(),
                u.getAvatarUrl(), u.getRating(), u.isRatingProvisional(), u.getCreatedAt(), u.getEmail(),
                u.getPasswordHash() != null, u.getGoogleSub() != null);
    }
}
