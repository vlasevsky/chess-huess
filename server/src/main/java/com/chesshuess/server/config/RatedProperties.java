package com.chesshuess.server.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Рейтинговая игра (contract §3 «Рейтинговая игра»).
 *
 * @param enabled      флаг режима: выключен — новых рейтинговых партий нет, начатые доигрываются
 * @param rdPeriod     период Glicko-2: за каждый такой период без игры точность рейтинга падает на шаг волатильности
 * @param minDeviation ниже этого отклонение не опускается, иначе рейтинг частого игрока почти перестаёт меняться
 */
@ConfigurationProperties(prefix = "app.rated")
public record RatedProperties(boolean enabled, Duration rdPeriod, double minDeviation) {
}
