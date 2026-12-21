package com.chesshuess.server.service;

import com.chesshuess.server.config.RateLimitProperties.Limit;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Счётчики попыток с фиксированным окном: окно начинается с первой попытки. Живут в памяти одного
 * инстанса и сбрасываются при рестарте; при нескольких репликах нужен общий счётчик.
 */
@Component
public class RateLimiter {

    private record Counter(int count, Instant resetAt) {
    }

    private final Map<String, Counter> counters = new ConcurrentHashMap<>();
    private final Clock clock;

    public RateLimiter(Clock clock) {
        this.clock = clock;
    }

    /** Бросает {@code too_many_requests}, если лимит по ключу уже исчерпан. Попытку не считает. */
    public void check(String key, Limit limit) {
        Counter c = counters.get(key);
        Instant now = clock.instant();
        if (c != null && c.count() >= limit.max() && c.resetAt().isAfter(now)) {
            throw tooMany(Duration.between(now, c.resetAt()));
        }
    }

    /** Считает попытку. */
    public void record(String key, Limit limit) {
        hit(key, limit);
    }

    /** Считает попытку и бросает {@code too_many_requests}, если она сверх лимита. */
    public void acquire(String key, Limit limit) {
        Counter c = hit(key, limit);
        if (c.count() > limit.max()) {
            throw tooMany(Duration.between(clock.instant(), c.resetAt()));
        }
    }

    public void reset(String key) {
        counters.remove(key);
    }

    private Counter hit(String key, Limit limit) {
        Instant now = clock.instant();
        return counters.compute(key, (k, c) -> c == null || !c.resetAt().isAfter(now)
                ? new Counter(1, now.plus(limit.window()))
                : new Counter(c.count() + 1, c.resetAt()));
    }

    @Scheduled(fixedDelay = 60_000)
    void dropExpired() {
        Instant now = clock.instant();
        counters.values().removeIf(c -> !c.resetAt().isAfter(now));
    }

    private static TooManyRequestsException tooMany(Duration left) {
        return new TooManyRequestsException(Math.max(1, left.toSeconds() + 1));
    }
}
