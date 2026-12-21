package com.chesshuess.server.api.dto;

/** contract §3 GoogleAuthResult: {@code created} — аккаунт создан сейчас, а не вход в существующий. */
public record GoogleAuthResultDto(String accessToken, String refreshToken, ProfileDto profile, boolean created) {
}
