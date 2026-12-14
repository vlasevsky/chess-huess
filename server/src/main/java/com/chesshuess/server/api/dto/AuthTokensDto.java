package com.chesshuess.server.api.dto;

/** contract §3 AuthTokens. */
public record AuthTokensDto(String accessToken, String refreshToken, ProfileDto profile) {
}
