package com.chesshuess.server.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Рейтинговая игра (contract §3 «Рейтинговая игра»).
 *
 * @param enabled      флаг режима: выключен — новых рейтинговых партий нет, начатые доигрываются
 * @param rdPeriod     период Glicko-2: за каждый такой период без игры точность рейтинга падает на шаг волатильности
 * @param minDeviation ниже этого отклонение не опускается, иначе рейтинг частого игрока почти перестаёт меняться
 * @param timerEnabled         подбор по таймеру; в тестах его зовут руками
 * @param searchOfflineTimeout сколько поиск живёт без игрока на сайте (contract SEARCH_OFFLINE_TIMEOUT_MS)
 * @param window               допустимая разница рейтингов: растёт на {@code step} каждые {@code every} до {@code max}
 */
@ConfigurationProperties(prefix = "app.rated")
public record RatedProperties(boolean enabled, Duration rdPeriod, double minDeviation, boolean timerEnabled,
                              Duration searchOfflineTimeout, Window window) {

    public record Window(int start, int step, Duration every, int max) {
    }
}
