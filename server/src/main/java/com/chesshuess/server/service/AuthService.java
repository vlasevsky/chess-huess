package com.chesshuess.server.service;

import com.chesshuess.server.domain.User;
import com.chesshuess.server.repository.UserRepository;
import java.security.SecureRandom;
import java.time.Clock;
import java.util.HexFormat;
import java.util.Optional;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final UUID NO_USER = new UUID(0, 0);

    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final TokenService tokens;
    private final Clock clock;

    public AuthService(UserRepository users, PasswordEncoder passwordEncoder, TokenService tokens, Clock clock) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.tokens = tokens;
        this.clock = clock;
    }

    public record Result(User user, TokenService.Pair tokens) {
    }

    @Transactional
    public Result guest() {
        String username;
        do {
            byte[] b = new byte[4];
            RANDOM.nextBytes(b);
            username = "guest_" + HexFormat.of().formatHex(b);
        } while (users.existsByUsernameExcept(username, NO_USER));
        User user = users.save(User.guest(username, ProfileService.defaultDisplayName(RANDOM), clock.instant()));
        return new Result(user, tokens.issue(user));
    }

    /**
     * Регистрация. Если запрос пришёл с access-токеном гостя, гость превращается в обычный
     * аккаунт (тот же id, партии сохраняются), его старые refresh-токены отзываются.
     */
    @Transactional
    public Result register(String email, String password, String username, Optional<UUID> callerId) {
        String normalizedEmail = email.trim();
        Optional<User> guest = callerId.flatMap(users::findById).filter(User::isGuest);
        UUID selfId = guest.map(User::getId).orElse(NO_USER);

        if (users.existsByEmail(normalizedEmail)) {
            throw new ApiException(HttpStatus.CONFLICT, "email_taken", "Email is already registered");
        }
        if (users.existsByUsernameExcept(username, selfId)) {
            throw new ApiException(HttpStatus.CONFLICT, "username_taken", "Username is already taken");
        }

        String hash = passwordEncoder.encode(password);
        User user;
        if (guest.isPresent()) {
            user = guest.get();
            user.upgrade(normalizedEmail, hash, username, clock.instant());
            tokens.revokeAll(user.getId());
        } else {
            user = User.registered(normalizedEmail, hash, username,
                    ProfileService.defaultDisplayName(RANDOM), clock.instant());
        }
        user = users.saveAndFlush(user);
        return new Result(user, tokens.issue(user));
    }

    @Transactional
    public Result login(String email, String password) {
        User user = users.findByEmail(email.trim())
                .filter(u -> !u.isGuest() && passwordEncoder.matches(password, u.getPasswordHash()))
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "invalid_credentials",
                        "Wrong email or password"));
        return new Result(user, tokens.issue(user));
    }

    @Transactional
    public Result refresh(String refreshToken) {
        UUID userId = tokens.consumeRefreshToken(refreshToken);
        User user = users.findById(userId).orElseThrow(
                () -> new ApiException(HttpStatus.UNAUTHORIZED, "invalid_token", "Refresh token is invalid or expired"));
        return new Result(user, tokens.issue(user));
    }

    @Transactional(readOnly = true)
    public User currentUser(UUID userId) {
        return users.findById(userId).orElseThrow(ApiException::unauthorized);
    }
}
