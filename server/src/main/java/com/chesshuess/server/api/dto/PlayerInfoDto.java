package com.chesshuess.server.api.dto;

import com.chesshuess.server.domain.User;
import java.util.UUID;

/** contract §2 PlayerInfo. */
public record PlayerInfoDto(UUID id, String username, int rating, boolean isGuest) {

    public static PlayerInfoDto from(User u) {
        return u == null ? null : new PlayerInfoDto(u.getId(), u.getUsername(), u.getRating(), u.isGuest());
    }
}
