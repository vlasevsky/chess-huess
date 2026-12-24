package com.chesshuess.server.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import com.chesshuess.server.ai.ChessEngine.Position;
import com.chesshuess.server.ai.ChessEngine.Thought;
import com.chesshuess.server.config.AiBehaviorProperties.Range;
import com.chesshuess.server.config.AiBehaviorProperties.Rematch;
import com.chesshuess.server.config.AiBehaviorProperties.Resign;
import com.chesshuess.server.config.AiBehaviorProperties.Thinking;
import com.chesshuess.server.domain.AiGame;
import com.chesshuess.server.domain.AiPlayer;
import com.chesshuess.server.domain.Game;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.random.RandomGenerator;
import java.util.stream.DoubleStream;
import org.junit.jupiter.api.Test;

/** Числа поведения ИИ-игрока без базы и времени: сколько думает, с какой вероятностью сдаётся и соглашается. */
class AiDecisionsTest {

    static final Thinking THINKING = new Thinking(range(2000, 8000), range(500, 2000), 6, 10, range(300, 1000),
            1 / 30.0, 0.5, 2, 0.1, range(200, 1500));
    static final AiPlayer PLAIN = new AiPlayer(UUID.randomUUID(), 1203, 8, 1, 1, 1, 1);

    @Test
    void thinkingTimeDependsOnTheMove() {
        Thought normal = new Thought("e2e4", 0, 1, 0, false);
        Thought hard = new Thought("e2e4", 0, 3, 0, false);
        Thought obvious = new Thought("e2e4", 0, 1, 0, true);
        assertBetween(times(0, 300_000, normal, 1), 2, 8);
        assertBetween(times(3, 290_000, normal, 1), 0.5, 2);
        assertBetween(times(3, 290_000, obvious, 1), 0.3, 1);
        assertBetween(times(20, 150_000, normal, 1), 2.5, 10); // остаток / 30 × 0,5–2
        assertBetween(times(20, 150_000, hard, 1), 7.5, 30);
        assertBetween(times(20, 150_000, normal, 0.7), 1.75, 7);
        // Цейтнот важнее всего, кроме самого первого хода.
        assertBetween(times(20, 29_999, hard, 1), 0.2, 1.5);
        assertBetween(times(3, 29_999, normal, 1), 0.2, 1.5);
    }

    @Test
    void weakPlayersResignTwiceAsRarelyAndRematchDependsOnTheResult() {
        Resign resign = new Resign(-8, 5, 0.1, 1000, Duration.ofSeconds(15));
        assertThat(AiGameRunner.resignChance(resign, 1000, PLAIN)).isCloseTo(0.1, within(1e-9));
        assertThat(AiGameRunner.resignChance(resign, 999, PLAIN)).isCloseTo(0.05, within(1e-9));
        Rematch rematch = new Rematch(0.5, 0.6, 0.35, range(2000, 6000));
        assertThat(AiGameRunner.rematchChance(rematch, 1, PLAIN)).isEqualTo(0.6);
        assertThat(AiGameRunner.rematchChance(rematch, 0, PLAIN)).isEqualTo(0.5);
        assertThat(AiGameRunner.rematchChance(rematch, -1, PLAIN)).isEqualTo(0.35);
    }

    @Test
    void testEngineTakesMatesAndKnowsWhoIsAhead() {
        MaterialEngine engine = new MaterialEngine();
        Position foolsMate = new Position(Game.START_FEN, List.of("f2f3", "e7e5", "g2g4"));
        assertThat(engine.think(foolsMate, 20, false).move()).isEqualTo("d8h4");
        // Белые взяли ферзя, чёрные только что ответили пешкой.
        Position queenUp = new Position("rnb1kbnr/pppp1ppp/8/4p3/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", List.of());
        assertThat(engine.evaluate(queenUp)).isGreaterThan(8);
        assertThat(engine.evaluate(new Position(queenUp.initialFen(), List.of("a2a3")))).isLessThan(-8);
        // От шаха есть два поля, а в следующей позиции один ход.
        assertThat(engine.think(new Position("7k/8/8/8/8/8/8/1r5K w - - 0 1", List.of()), 5, false).obvious())
                .isFalse();
        assertThat(engine.think(new Position("6rk/8/8/8/8/8/7r/7K w - - 0 1", List.of()), 5, false).obvious())
                .isTrue();
    }

    private static double[] times(int myMoves, long clockLeft, Thought t, double tempo) {
        AiGame g = new AiGame(UUID.randomUUID(), PLAIN.id(), "w", 1203, "active", "*", Game.START_FEN, "w",
                myMoves * 2, Instant.EPOCH, 300_000, clockLeft, 300_000, null, null, null, null);
        return DoubleStream.generate(() -> ThinkingTime.pick(g, clockLeft, t, 8, tempo, THINKING,
                RandomGenerator.getDefault()).toMillis() / 1000.0).limit(500).toArray();
    }

    /** Все значения внутри границ, и границы достижимы: разброс занимает больше половины отрезка. */
    private static void assertBetween(double[] seconds, double min, double max) {
        double low = DoubleStream.of(seconds).min().orElseThrow();
        double high = DoubleStream.of(seconds).max().orElseThrow();
        assertThat(low).isGreaterThanOrEqualTo(min - 0.001);
        assertThat(high).isLessThanOrEqualTo(max + 0.001);
        assertThat(high - low).isGreaterThan((max - min) / 2);
    }

    static Range range(long min, long max) {
        return new Range(Duration.ofMillis(min), Duration.ofMillis(max));
    }
}
