package com.chesshuess.server.service;

import com.chesshuess.server.config.JwtProperties;
import com.chesshuess.server.domain.RefreshToken;
import com.chesshuess.server.domain.User;
import com.chesshuess.server.repository.RefreshTokenRepository;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Access-токен — JWT (HS256), subject = id пользователя, живёт {@code app.jwt.access-ttl}.
 * Refresh-токен — случайная строка; в БД хранится только её SHA-256. При обновлении старый
 * refresh-токен удаляется и выдаётся новый (ротация).
 */
@Service
public class TokenService {

    public static final String ISSUER = "chess-huess";
    private static final SecureRandom RANDOM = new SecureRandom();

    private final JwtEncoder jwtEncoder;
    private final JwtProperties props;
    private final RefreshTokenRepository refreshTokens;
    private final Clock clock;

    public TokenService(JwtEncoder jwtEncoder, JwtProperties props, RefreshTokenRepository refreshTokens, Clock clock) {
        this.jwtEncoder = jwtEncoder;
        this.props = props;
        this.refreshTokens = refreshTokens;
        this.clock = clock;
    }

    public record Pair(String accessToken, String refreshToken) {
    }

    @Transactional
    public Pair issue(User user) {
        Instant now = clock.instant();
        JwtClaimsSet claims = JwtClaimsSet.builder()
                .issuer(ISSUER)
                .subject(user.getId().toString())
                .issuedAt(now)
                .expiresAt(now.plus(props.accessTtl()))
                .claim("guest", user.isGuest())
                .build();
        String access = jwtEncoder.encode(JwtEncoderParameters.from(
                JwsHeader.with(MacAlgorithm.HS256).build(), claims)).getTokenValue();

        byte[] raw = new byte[32];
        RANDOM.nextBytes(raw);
        String refresh = Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
        refreshTokens.save(new RefreshToken(user.getId(), hash(refresh), now.plus(props.refreshTtl()), now));
        return new Pair(access, refresh);
    }

    /** Проверяет и «сжигает» refresh-токен. Возвращает id владельца. */
    @Transactional
    public UUID consumeRefreshToken(String refreshToken) {
        if (refreshToken == null || refreshToken.isBlank()) {
            throw invalidToken();
        }
        RefreshToken stored = refreshTokens.findByTokenHash(hash(refreshToken)).orElseThrow(TokenService::invalidToken);
        refreshTokens.delete(stored);
        refreshTokens.flush();
        if (!stored.getExpiresAt().isAfter(clock.instant())) {
            throw invalidToken();
        }
        return stored.getUserId();
    }

    /** Выход: отзывает один refresh-токен. Неизвестный токен — не ошибка. */
    @Transactional
    public void revoke(String refreshToken) {
        refreshTokens.findByTokenHash(hash(refreshToken)).ifPresent(refreshTokens::delete);
    }

    @Transactional
    public void revokeAll(UUID userId) {
        refreshTokens.deleteAllByUserId(userId);
    }

    static String hash(String token) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static ApiException invalidToken() {
        return new ApiException(HttpStatus.UNAUTHORIZED, "invalid_token", "Refresh token is invalid or expired");
    }
}
