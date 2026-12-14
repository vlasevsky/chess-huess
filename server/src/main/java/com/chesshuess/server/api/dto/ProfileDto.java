package com.chesshuess.server.api.dto;

import com.chesshuess.server.domain.User;
import java.time.Instant;
import java.util.UUID;

/** contract §2 Profile. */
public record ProfileDto(
        UUID id,
        String username,
        boolean isGuest,
        String avatarUrl,
        int rating,
        Instant createdAt) {

    public static ProfileDto from(User u) {
        return new ProfileDto(u.getId(), u.getUsername(), u.isGuest(), u.getAvatarUrl(), u.getRating(), u.getCreatedAt());
    }
}
