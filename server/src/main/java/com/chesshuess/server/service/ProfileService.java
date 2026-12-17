package com.chesshuess.server.service;

import com.chesshuess.server.domain.User;
import com.chesshuess.server.repository.UserRepository;
import java.time.Clock;
import java.util.UUID;
import java.util.random.RandomGenerator;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Ник и аватар (contract v0.5 §3, «Профиль гостя»). */
@Service
public class ProfileService {

    public static final int DISPLAY_NAME_MAX = 16;
    public static final int AVATAR_MIN = 1;
    public static final int AVATAR_MAX = 3;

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
    public User update(UUID userId, String displayName, Integer avatar) {
        String name = displayName == null ? null : normalizeDisplayName(displayName);
        if (avatar != null && (avatar < AVATAR_MIN || avatar > AVATAR_MAX)) {
            throw invalid("avatar must be one of 1, 2, 3");
        }
        User user = users.findById(userId).orElseThrow(ApiException::unauthorized);
        user.updateProfile(name, avatar, clock.instant());
        return users.saveAndFlush(user);
    }

    static ApiException invalid(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, "invalid_params", message);
    }
}
