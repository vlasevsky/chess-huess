package com.chesshuess.server.config;

import java.time.Duration;
import java.util.random.RandomGenerator;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Поведение ИИ-игрока в партии (документ «Боты», «Поведение ИИ-игрока в партии»). Доли — от 0 до 1.
 *
 * @param timerEnabled  вести партии по таймеру; в тестах его зовут руками
 * @param engineThreads сколько позиций движок считает разом; 0 — прямо в вызывающем потоке
 * @param resumeWithin  после рестарта или отказа движка партия должна продолжиться за это время, иначе ИИ-игрок сдаётся
 */
@ConfigurationProperties(prefix = "app.ai-behavior")
public record AiBehaviorProperties(boolean timerEnabled, int engineThreads, Duration resumeWithin, Thinking thinking,
                                   Resign resign, Draw draw, Rematch rematch, Disconnect disconnect,
                                   Reactions reactions) {

    /** Случайная длительность от {@code min} до {@code max}. */
    public record Range(Duration min, Duration max) {
        public Duration pick(RandomGenerator random) {
            return Duration.ofMillis(random.nextLong(min.toMillis(), max.toMillis() + 1));
        }
    }

    /**
     * @param book           ход в дебюте; дебют длится от {@code bookMovesMin} до {@code bookMovesMax} ходов
     * @param obvious        единственный ход или взятие в ответ
     * @param shareOfClock   обычный ход: такая доля остатка, умноженная на сложность и случайный множитель
     * @param hurryBelow     цейтнот: осталась меньшая доля начального времени
     */
    public record Thinking(Range firstMove, Range book, int bookMovesMin, int bookMovesMax, Range obvious,
                           double shareOfClock, double randomMin, double randomMax, double hurryBelow, Range hurry) {
    }

    /**
     * @param eval          сдаётся, только если оценка хуже {@code moves} ходов подряд
     * @param chance        вероятность сдаться на каждом следующем ходу; ниже {@code weakRating} — вдвое меньше
     * @param opponentClock не сдаётся, если у соперника осталось меньше
     */
    public record Resign(double eval, int moves, double chance, int weakRating, Duration opponentClock) {
    }

    /**
     * @param offerAfterMove предлагает после этого хода, если оценка в пределах {@code offerEval}, один раз за партию
     * @param offerChance    с такой вероятностью на каждом подходящем ходу
     * @param acceptEval     принимает, если оценка не лучше; до хода {@code acceptAfterMove} не принимает
     */
    public record Draw(int offerAfterMove, double offerEval, double offerChance, double acceptEval,
                       int acceptAfterMove, Range answer) {
    }

    public record Rematch(double chance, double chanceAfterWin, double chanceAfterLoss, Range answer) {
    }

    /**
     * @param chance     доля партий, где ИИ-игрок пропадает и возвращается через {@code away}
     * @param goneChance доля партий, где он не возвращается
     * @param afterMove  не раньше этого хода и только пока на часах больше {@code minClock}
     * @param beforeMove разрыв приходится на случайный ход до этого
     */
    public record Disconnect(double chance, double goneChance, Range away, int afterMove, int beforeMove,
                             Duration minClock) {
    }

    /**
     * Эмоции: «Удачи!» в начале, «Вау!» на сильный ход соперника, «Упс!» после своей ошибки.
     *
     * @param chance     доля партий, где ИИ-игрок вообще шлёт эмоции
     * @param max        не больше стольких за партию
     * @param strongMove на сколько пешек должна ухудшиться оценка между ходами ИИ-игрока, чтобы он это отметил
     */
    public record Reactions(double chance, int max, double strongMove, Range delay) {
    }
}
