package com.chesshuess.server.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** Пороги ограничения попыток (contract §3). Окно фиксированное, счётчики в памяти инстанса. */
@ConfigurationProperties(prefix = "app.rate-limit")
public record RateLimitProperties(
        Limit loginPerEmailAndIp, Limit loginPerEmail, Limit loginPerIp, Limit registerPerIp, Limit guestPerIp,
        Limit friendRequestPerPlayer, Limit challengePerPlayer, Limit playerSearchPerPlayer) {

    public record Limit(int max, Duration window) {
    }
}
