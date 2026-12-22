package com.chesshuess.server.domain;

import java.util.List;

/**
 * Рейтинг Glicko-2, шаги 2–8 из описания автора: https://www.glicko.net/glicko/glicko2.pdf.
 * Чистая математика: ни базы, ни времени.
 */
public final class Glicko2 {

    public static final double MAX_DEVIATION = 350;
    public static final double DEFAULT_VOLATILITY = 0.06;

    /** Множитель между обычной шкалой и внутренней. */
    private static final double SCALE = 173.7178;
    /** Сдерживает изменение волатильности; автор советует 0,3–1,2. */
    private static final double TAU = 0.5;
    private static final double EPSILON = 0.000001;

    /** Рейтинг, отклонение (RD) и волатильность. */
    public record Rating(double value, double deviation, double volatility) {
    }

    /** Партия с соперником; {@code score}: 1 — победа, 0,5 — ничья, 0 — поражение. */
    public record Outcome(Rating opponent, double score) {
    }

    private Glicko2() {
    }

    /** Отклонение после {@code periods} периодов без игры (можно дробное число): растёт, но не выше стартового. */
    public static Rating idle(Rating r, double periods) {
        double phi = r.deviation / SCALE;
        double grown = Math.sqrt(phi * phi + r.volatility * r.volatility * Math.max(0, periods)) * SCALE;
        return new Rating(r.value, Math.min(MAX_DEVIATION, grown), r.volatility);
    }

    /**
     * Новый рейтинг после партий.
     *
     * @param periods сколько периодов прошло с прошлого пересчёта; у автора всегда 1
     */
    public static Rating update(Rating r, List<Outcome> outcomes, double periods) {
        if (outcomes.isEmpty()) {
            return idle(r, periods);
        }
        double phi = r.deviation / SCALE;
        double precision = 0; // 1/v
        double gain = 0;
        for (Outcome o : outcomes) {
            double g = g(o.opponent.deviation / SCALE);
            double expected = 1 / (1 + Math.exp(-g * (r.value - o.opponent.value) / SCALE));
            precision += g * g * expected * (1 - expected);
            gain += g * (o.score - expected);
        }
        double v = 1 / precision;
        double sigma = volatility(phi, r.volatility, v, v * gain);
        double before = phi * phi + sigma * sigma * Math.max(0, periods);
        double after = 1 / (1 / before + precision);
        return new Rating(r.value + SCALE * after * gain,
                Math.min(MAX_DEVIATION, Math.sqrt(after) * SCALE), sigma);
    }

    private static double g(double phi) {
        return 1 / Math.sqrt(1 + 3 * phi * phi / (Math.PI * Math.PI));
    }

    /** Шаг 5: новая волатильность методом Illinois. */
    private static double volatility(double phi, double sigma, double v, double delta) {
        double a = Math.log(sigma * sigma);
        double lower = a;
        double upper;
        if (delta * delta > phi * phi + v) {
            upper = Math.log(delta * delta - phi * phi - v);
        } else {
            int k = 1;
            while (f(a - k * TAU, phi, v, delta, a) < 0) {
                k++;
            }
            upper = a - k * TAU;
        }
        double fLower = f(lower, phi, v, delta, a);
        double fUpper = f(upper, phi, v, delta, a);
        while (Math.abs(upper - lower) > EPSILON) {
            double next = lower + (lower - upper) * fLower / (fUpper - fLower);
            double fNext = f(next, phi, v, delta, a);
            if (fNext * fUpper <= 0) {
                lower = upper;
                fLower = fUpper;
            } else {
                fLower /= 2;
            }
            upper = next;
            fUpper = fNext;
        }
        return Math.exp(lower / 2);
    }

    private static double f(double x, double phi, double v, double delta, double a) {
        double ex = Math.exp(x);
        double sum = phi * phi + v + ex;
        return ex * (delta * delta - sum) / (2 * sum * sum) - (x - a) / (TAU * TAU);
    }
}
