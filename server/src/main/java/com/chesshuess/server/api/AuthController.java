package com.chesshuess.server.api;

import com.chesshuess.server.api.dto.AuthTokensDto;
import com.chesshuess.server.api.dto.LoginRequest;
import com.chesshuess.server.api.dto.ProfileDto;
import com.chesshuess.server.api.dto.RefreshRequest;
import com.chesshuess.server.api.dto.RegisterRequest;
import com.chesshuess.server.service.AuthService;
import io.swagger.v3.oas.annotations.Operation;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

    private final AuthService auth;

    public AuthController(AuthService auth) {
        this.auth = auth;
    }

    @Operation(summary = "Гостевой аккаунт")
    @PostMapping("/guest")
    public AuthTokensDto guest() {
        return toDto(auth.guest());
    }

    @Operation(summary = "Регистрация; с access-токеном гостя превращает гостя в обычный аккаунт")
    @PostMapping("/register")
    public AuthTokensDto register(@Valid @RequestBody RegisterRequest req) {
        return toDto(auth.register(req.email(), req.password(), req.username(), CurrentUser.id()));
    }

    @Operation(summary = "Вход по email и паролю")
    @PostMapping("/login")
    public AuthTokensDto login(@Valid @RequestBody LoginRequest req) {
        return toDto(auth.login(req.email(), req.password()));
    }

    @Operation(summary = "Новая пара токенов по refresh-токену (старый refresh-токен сгорает)")
    @PostMapping("/refresh")
    public AuthTokensDto refresh(@Valid @RequestBody RefreshRequest req) {
        return toDto(auth.refresh(req.refreshToken()));
    }

    private static AuthTokensDto toDto(AuthService.Result r) {
        return new AuthTokensDto(r.tokens().accessToken(), r.tokens().refreshToken(), ProfileDto.from(r.user()));
    }
}
