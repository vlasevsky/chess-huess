package com.chesshuess.server.api.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** contract §3: ID-токен Google Identity Services. */
public record GoogleTokenRequest(@NotBlank @Size(max = 8192) String idToken) {
}
