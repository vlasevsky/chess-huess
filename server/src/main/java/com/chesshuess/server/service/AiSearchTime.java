package com.chesshuess.server.service;

import com.chesshuess.server.config.RatedProperties;
import java.time.Duration;
import java.util.random.RandomGenerator;

/** Сколько искать живого соперника, прежде чем предложить ИИ-игрока (документ «Боты», «Время поиска T»). */
final class AiSearchTime {

    private AiSearchTime() {
    }

    static Duration pick(int rating, RatedProperties.Ai p, RandomGenerator random) {
        if (rating > p.topRating()) {
            return p.topSearch();
        }
        double factor = rating >= 2000 ? 1.5 : rating >= 1600 ? 1.25 : 1;
        double ms = random.nextGaussian(p.searchMean().toMillis(), p.searchDeviation().toMillis()) * factor;
        return Duration.ofMillis(Math.round(
                Math.clamp(ms, (double) p.searchMin().toMillis(), (double) p.searchMax().toMillis())));
    }
}
