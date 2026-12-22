package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import com.chesshuess.server.domain.Glicko2;
import com.chesshuess.server.domain.Glicko2.Outcome;
import com.chesshuess.server.domain.Glicko2.Rating;
import java.util.List;
import org.junit.jupiter.api.Test;

class Glicko2Test {

    static final Rating START = new Rating(1200, 350, 0.06);

    /** Пример из описания: https://www.glicko.net/glicko/glicko2.pdf, «Example calculation». */
    @Test
    void matchesExampleFromThePaper() {
        Rating r = Glicko2.update(new Rating(1500, 200, 0.06), List.of(
                new Outcome(new Rating(1400, 30, 0.06), 1),
                new Outcome(new Rating(1550, 100, 0.06), 0),
                new Outcome(new Rating(1700, 300, 0.06), 0)), 1);
        assertThat(r.value()).isCloseTo(1464.06, within(0.02));
        assertThat(r.deviation()).isCloseTo(151.52, within(0.01));
        assertThat(r.volatility()).isCloseTo(0.05999, within(0.00001));
    }

    @Test
    void winRaisesLossLowersDrawOfEqualsKeeps() {
        Rating win = Glicko2.update(START, List.of(new Outcome(START, 1)), 0);
        Rating loss = Glicko2.update(START, List.of(new Outcome(START, 0)), 0);
        Rating draw = Glicko2.update(START, List.of(new Outcome(START, 0.5)), 0);
        assertThat(win.value()).isGreaterThan(1200);
        assertThat(win.value() - 1200).isCloseTo(1200 - loss.value(), within(0.001));
        assertThat(draw.value()).isCloseTo(1200, within(0.001));
        assertThat(win.deviation()).isLessThan(350);
    }

    @Test
    void deviationGrowsWithoutPlayButNotAboveStart() {
        Rating regular = new Rating(1500, 60, 0.06);
        assertThat(Glicko2.idle(regular, 0).deviation()).isCloseTo(60, within(0.0001));
        // Период 112 ч из application.yml: за год примерно до 110.
        assertThat(Glicko2.idle(regular, 365 * 24 / 112.0).deviation()).isCloseTo(110, within(1.0));
        assertThat(Glicko2.idle(regular, 1_000_000).deviation()).isEqualTo(350);
        assertThat(Glicko2.idle(regular, 100).value()).isEqualTo(1500);
    }

    /** Большая неожиданность повышает волатильность (другая ветка шага 5). */
    @Test
    void bigUpsetRaisesVolatility() {
        Rating strong = new Rating(2200, 45, 0.06);
        Rating r = Glicko2.update(strong, List.of(new Outcome(new Rating(800, 45, 0.06), 0)), 0);
        assertThat(r.volatility()).isGreaterThan(0.06);
        assertThat(r.value()).isLessThan(2200);
    }
}
