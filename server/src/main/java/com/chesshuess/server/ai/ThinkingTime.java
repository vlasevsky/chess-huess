package com.chesshuess.server.ai;

import com.chesshuess.server.ai.ChessEngine.Thought;
import com.chesshuess.server.config.AiBehaviorProperties.Thinking;
import com.chesshuess.server.domain.AiGame;
import java.time.Duration;
import java.util.random.RandomGenerator;

/** Сколько ИИ-игрок думает над ходом (документ «Боты», «Время на ход»). */
final class ThinkingTime {

    private ThinkingTime() {
    }

    static boolean hurried(AiGame g, long clockLeft, Thinking p) {
        return clockLeft < g.initialMs() * p.hurryBelow();
    }

    /**
     * @param bookMoves сколько ходов в этой партии длится дебют
     * @param tempo     стиль ИИ-игрока: меньше 1 — играет быстрее
     */
    static Duration pick(AiGame g, long clockLeft, Thought thought, int bookMoves, double tempo, Thinking p,
                         RandomGenerator random) {
        if (g.myMoves() == 0) {
            return p.firstMove().pick(random);
        }
        if (hurried(g, clockLeft, p)) {
            return p.hurry().pick(random);
        }
        if (thought.obvious()) {
            return p.obvious().pick(random);
        }
        if (g.myMoves() < bookMoves) {
            return p.book().pick(random);
        }
        double ms = clockLeft * p.shareOfClock() * Math.clamp(thought.complexity(), 1.0, 3.0) * tempo
                * random.nextDouble(p.randomMin(), p.randomMax());
        return Duration.ofMillis(Math.round(ms));
    }
}
