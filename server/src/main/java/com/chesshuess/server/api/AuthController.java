package com.chesshuess.server.api;

import com.chesshuess.server.api.dto.AuthTokensDto;
import com.chesshuess.server.api.dto.GoogleAuthResultDto;
import com.chesshuess.server.api.dto.GoogleTokenRequest;
import com.chesshuess.server.api.dto.LoginRequest;
import com.chesshuess.server.api.dto.LogoutRequest;
import com.chesshuess.server.api.dto.ProfileDto;
import com.chesshuess.server.api.dto.RefreshRequest;
import com.chesshuess.server.api.dto.RegisterRequest;
import com.chesshuess.server.service.ApiException;
import com.chesshuess.server.service.AuthRateLimits;
import com.chesshuess.server.service.AuthService;
import io.swagger.v3.oas.annotations.Operation;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

    private final AuthService auth;
    private final AuthRateLimits limits;
    private final ClientIp clientIp;

    public AuthController(AuthService auth, AuthRateLimits limits, ClientIp clientIp) {
        this.auth = auth;
        this.limits = limits;
        this.clientIp = clientIp;
    }

    @Operation(summary = "Гостевой аккаунт")
    @PostMapping("/guest")
    public AuthTokensDto guest(HttpServletRequest http) {
        limits.guest(clientIp.of(http));
        return toDto(auth.guest());
    }

    @Operation(summary = "Регистрация; с access-токеном гостя превращает гостя в обычный аккаунт")
    @PostMapping("/register")
    public AuthTokensDto register(@Valid @RequestBody RegisterRequest req, HttpServletRequest http) {
        limits.register(clientIp.of(http));
        return toDto(auth.register(req.email(), req.password(), req.username(), CurrentUser.id()));
    }

    @Operation(summary = "Вход по email и паролю")
    @PostMapping("/login")
    public AuthTokensDto login(@Valid @RequestBody LoginRequest req, HttpServletRequest http) {
        String ip = clientIp.of(http);
        limits.beforeLogin(req.email(), ip);
        try {
            AuthService.Result result = auth.login(req.email(), req.password());
            limits.loginSucceeded(req.email(), ip);
            return toDto(result);
        } catch (ApiException e) {
            limits.loginFailed(req.email(), ip);
            throw e;
        }
    }

    @Operation(summary = "Вход через Google; с access-токеном гостя превращает гостя в аккаунт")
    @PostMapping("/google")
    public GoogleAuthResultDto google(@Valid @RequestBody GoogleTokenRequest req, HttpServletRequest http) {
        String ip = clientIp.of(http);
        limits.checkSignIn(ip);
        try {
            AuthService.GoogleResult r = auth.google(req.idToken(), CurrentUser.id());
            return new GoogleAuthResultDto(r.tokens().accessToken(), r.tokens().refreshToken(),
                    ProfileDto.from(r.user()), r.created());
        } catch (ApiException e) {
            if ("invalid_google_token".equals(e.code())) {
                limits.signInFailed(ip);
            }
            throw e;
        }
    }

    @Operation(summary = "Выход: отзывает refresh-токен этого устройства")
    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logout(@Valid @RequestBody LogoutRequest req) {
        auth.logout(req.refreshToken());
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
