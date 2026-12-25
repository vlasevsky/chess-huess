package com.chesshuess.server.config;

import java.time.Duration;
import java.util.List;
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
 * @param ai                   подстановка ИИ-игрока, когда живого соперника нет
 */
@ConfigurationProperties(prefix = "app.rated")
public record RatedProperties(boolean enabled, Duration rdPeriod, double minDeviation, boolean timerEnabled,
                              Duration searchOfflineTimeout, Window window, Ai ai) {

    public record Window(int start, int step, Duration every, int max) {

        /** На сколько соперник может отличаться по рейтингу после такого ожидания. */
        public int after(Duration waited) {
            long steps = Math.max(0, waited.toMillis()) / every.toMillis();
            return (int) Math.min(max, start + steps * step);
        }
    }

    /**
     * ИИ-игроки (документ «Боты»).
     *
     * @param enabled         подставлять ли их; выключено — ищем только живых
     * @param searchMean      среднее время поиска живого соперника, дальше отклонение и границы
     * @param topRating       выше этого рейтинга живого ищем {@code topSearch}, а ИИ-игрок берётся слабее на 100–200
     * @param windows         допустимая разница рейтингов, по очереди
     * @param recentOpponents столько последних ИИ-соперников не повторяем, а если других нет — {@code recentAtLeast}
     * @param rest            сколько ИИ-игрок не берёт новую партию после прошлой: ему могут предложить реванш
     * @param minDeviation    отклонение рейтинга ИИ-игрока не ниже и не выше {@code maxDeviation}
     * @param anchorKeep      какая доля расстояния до якоря остаётся после партии
     * @param anchorMax       дальше от якоря рейтинг не уходит
     */
    public record Ai(boolean enabled, Duration searchMean, Duration searchDeviation, Duration searchMin,
                     Duration searchMax, int topRating, Duration topSearch, List<Integer> windows,
                     int recentOpponents, int recentAtLeast, Duration rest, double minDeviation, double maxDeviation,
                     double anchorKeep, double anchorMax) {
    }
}
