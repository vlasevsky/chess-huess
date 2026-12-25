package com.chesshuess.server.service;

import com.chesshuess.server.domain.User;
import com.chesshuess.server.repository.UserRepository;
import java.time.Clock;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.random.RandomGenerator;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Ник и аватар (contract v0.5 §3, «Профиль гостя»). */
@Service
public class ProfileService {

    public static final int DISPLAY_NAME_MAX = 16;
    public static final int AVATAR_MIN = 1;
    public static final int AVATAR_MAX = 20;
    public static final String AVATAR_ERROR =
            "avatar must be an integer from " + AVATAR_MIN + " to " + AVATAR_MAX;

    public static final String USERNAME_PATTERN = "^[A-Za-z0-9_]{3,20}$";

    private static final Pattern USERNAME = Pattern.compile(USERNAME_PATTERN);

    private final UserRepository users;
    private final Clock clock;

    public ProfileService(UserRepository users, Clock clock) {
        this.users = users;
        this.clock = clock;
    }

    /** «Игрок #NNN», NNN — 100–999. */
    public static String defaultDisplayName(RandomGenerator random) {
        return "Игрок #" + random.nextInt(100, 1000);
    }

    /**
     * Ник в том виде, в каком его хранит сервер: без управляющих символов, обрезан по краям.
     * Пустой или длиннее 16 символов Unicode (code points, не UTF-16) → {@code invalid_params}.
     */
    public static String normalizeDisplayName(String raw) {
        StringBuilder sb = new StringBuilder(raw.length());
        raw.codePoints().filter(cp -> !Character.isISOControl(cp)).forEach(sb::appendCodePoint);
        String name = sb.toString().strip();
        if (name.isEmpty()) {
            throw invalid("displayName must not be empty");
        }
        if (name.codePointCount(0, name.length()) > DISPLAY_NAME_MAX) {
            throw invalid("displayName must be at most " + DISPLAY_NAME_MAX + " characters");
        }
        return name;
    }

    /**
     * {@code PATCH /me}: меняет только переданные (не {@code null}) поля.
     */
    @Transactional
    public User update(UUID userId, String displayName, Integer avatar, String username) {
        String name = displayName == null ? null : normalizeDisplayName(displayName);
        if (avatar != null && (avatar < AVATAR_MIN || avatar > AVATAR_MAX)) {
            throw invalid(AVATAR_ERROR);
        }
        User user = users.findById(userId).orElseThrow(ApiException::unauthorized);
        if (username != null) {
            rename(user, username);
        }
        user.updateProfile(name, avatar, clock.instant());
        return users.saveAndFlush(user);
    }

    private void rename(User user, String username) {
        if (user.isGuest()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "forbidden", "Guests cannot change username");
        }
        if (!USERNAME.matcher(username).matches()) {
            throw invalid("username must match " + USERNAME_PATTERN);
        }
        if (users.existsByUsernameExcept(username, user.getId())) {
            throw new ApiException(HttpStatus.CONFLICT, "username_taken", "Username is already taken");
        }
        user.rename(username, clock.instant());
    }

    static ApiException invalid(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, "invalid_params", message);
    }
}
