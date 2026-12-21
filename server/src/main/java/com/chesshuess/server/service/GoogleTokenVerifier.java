package com.chesshuess.server.service;

import com.chesshuess.server.config.GoogleProperties;
import java.util.List;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtClaimValidator;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.stereotype.Component;

/**
 * Проверяет ID-токен Google Identity Services (contract §3 «Вход через Google»): подпись по ключам Google
 * (кэшируются декодером), {@code iss}, {@code aud}, срок, подтверждённая почта.
 * Декодер не бин: бин {@code JwtDecoder} в приложении один, для наших access-токенов.
 */
@Component
public class GoogleTokenVerifier {

    private static final Logger log = LoggerFactory.getLogger(GoogleTokenVerifier.class);
    private static final Set<String> ISSUERS = Set.of("https://accounts.google.com", "accounts.google.com");

    /** {@code sub} — постоянный id пользователя Google. */
    public record GoogleUser(String sub, String email) {
    }

    private final NimbusJwtDecoder decoder;

    public GoogleTokenVerifier(GoogleProperties props) {
        if (!props.enabled()) {
            log.info("GOOGLE_CLIENT_ID is not set: Google sign-in is disabled");
            decoder = null;
            return;
        }
        String clientId = props.clientId().trim();
        decoder = NimbusJwtDecoder.withJwkSetUri(props.jwksUri())
                .jwsAlgorithm(SignatureAlgorithm.RS256)
                .build();
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
                new JwtTimestampValidator(),
                new JwtClaimValidator<Object>("iss", iss -> iss != null && ISSUERS.contains(iss.toString())),
                new JwtClaimValidator<List<String>>("aud", aud -> aud != null && aud.contains(clientId)),
                new JwtClaimValidator<Object>("exp", exp -> exp != null)));
    }

    public GoogleUser verify(String idToken) {
        if (decoder == null) {
            throw unavailable();
        }
        Jwt jwt;
        try {
            jwt = decoder.decode(idToken);
        } catch (BadJwtException e) {
            throw invalid();
        } catch (JwtException e) {
            // Не BadJwtException — не удалось получить ключи Google.
            log.warn("Google keys are unavailable", e);
            throw unavailable();
        }
        String sub = jwt.getSubject();
        String email = jwt.getClaimAsString("email");
        if (sub == null || sub.isBlank() || email == null || email.isBlank() || email.length() > 254
                || !Boolean.TRUE.equals(jwt.getClaimAsBoolean("email_verified"))) {
            throw invalid();
        }
        return new GoogleUser(sub, email.trim());
    }

    private static ApiException invalid() {
        return new ApiException(HttpStatus.UNAUTHORIZED, "invalid_google_token", "Google token is invalid or expired");
    }

    private static ApiException unavailable() {
        return new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "google_unavailable", "Google sign-in is unavailable");
    }
}
