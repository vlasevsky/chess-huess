package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;

import com.chesshuess.server.domain.Game;
import com.chesshuess.server.service.ChessRules;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** contract §4 «Часы»: логика часов в Game и материал для флага, без Spring. */
class GameClockTest {

    static final Instant T0 = Instant.parse("2026-12-17T12:00:00.000Z");
    static final String AFTER_E4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
    static final String AFTER_E5 = "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2";
    static final String AFTER_NF3 = "rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2";

    private static Game timed(int initialSec, int incSec) {
        Game g = Game.createOnline(UUID.randomUUID(), true, "abcdefgh", T0);
        g.setTimeControl(initialSec, incSec);
        g.join(UUID.randomUUID(), T0);
        return g;
    }

    @Test
    void firstMovesDoNotSpendTimeThenClocksAlternateWithIncrement() {
        Game g = timed(180, 2);
        assertThat(g.getClockWMs()).isEqualTo(180_000);
        assertThat(g.getClockRunningSince()).isNull();
        assertThat(g.getDeadlineAt()).isEqualTo(T0.plusSeconds(30));

        Instant t1 = T0.plusSeconds(10);
        assertThat(g.applyMove(1, AFTER_E4, "1. e4", t1)).isEqualTo(182_000);
        assertThat(g.getClockRunningSince()).isNull();
        assertThat(g.getDeadlineAt()).isEqualTo(t1.plusSeconds(30));

        Instant t2 = t1.plusSeconds(20);
        assertThat(g.applyMove(2, AFTER_E5, "1. e4 e5", t2)).isEqualTo(182_000);
        assertThat(g.getClockRunningSince()).isEqualTo(t2);
        assertThat(g.getDeadlineAt()).isEqualTo(t2.plusMillis(182_000));

        Instant t3 = t2.plusMillis(7_250);
        assertThat(g.applyMove(3, AFTER_NF3, "1. e4 e5 2. Nf3", t3)).isEqualTo(182_000 - 7_250 + 2_000);
        assertThat(g.getClockWMs()).isEqualTo(176_750);
        assertThat(g.getClockBMs()).isEqualTo(182_000);
        assertThat(g.getClockRunningSince()).isEqualTo(t3);
        assertThat(g.getDeadlineAt()).isEqualTo(t3.plusMillis(182_000));
    }

    @Test
    void expiryAbortsBeforeFirstMovesAndFlagsAfter() {
        Game g = timed(60, 1);
        assertThat(g.expiry(T0.plusMillis(29_999))).isEqualTo(Game.Expiry.NONE);
        assertThat(g.expiry(T0.plusSeconds(30))).isEqualTo(Game.Expiry.ABORT);

        g.applyMove(1, AFTER_E4, "1. e4", T0);
        g.applyMove(2, AFTER_E5, "1. e4 e5", T0);
        assertThat(g.expiry(T0.plusMillis(60_999))).isEqualTo(Game.Expiry.NONE);
        assertThat(g.expiry(T0.plusMillis(61_000))).isEqualTo(Game.Expiry.FLAG);

        g.flag(true, T0.plusMillis(61_000));
        assertThat(g.getStatus()).isEqualTo("finished");
        assertThat(g.getResult()).isEqualTo("0-1");
        assertThat(g.getEndReason()).isEqualTo("timeout");
        assertThat(g.getClockWMs()).isZero();
        assertThat(g.getClockBMs()).isEqualTo(61_000);
        assertThat(g.getClockRunningSince()).isNull();
        assertThat(g.getDeadlineAt()).isNull();
        assertThat(g.expiry(T0.plus(Duration.ofDays(1)))).isEqualTo(Game.Expiry.NONE);
    }

    @Test
    void flagAgainstBareMaterialIsDraw() {
        Game g = timed(60, 0);
        g.applyMove(1, AFTER_E4, "1. e4", T0);
        g.applyMove(2, AFTER_E5, "1. e4 e5", T0);
        g.flag(false, T0.plusSeconds(60));
        assertThat(g.getResult()).isEqualTo("1/2-1/2");
        assertThat(g.getEndReason()).isEqualTo("timeout");
    }

    @Test
    void finishingStopsClockAndChargesElapsedTime() {
        Game g = timed(300, 0);
        g.applyMove(1, AFTER_E4, "1. e4", T0);
        g.applyMove(2, AFTER_E5, "1. e4 e5", T0);
        g.finish("0-1", "resign", T0.plusMillis(4_500));
        assertThat(g.getClockWMs()).isEqualTo(295_500);
        assertThat(g.getClockRunningSince()).isNull();
        assertThat(g.getDeadlineAt()).isNull();
    }

    @Test
    void untimedGameHasNoClockAndNoDeadlineAfterJoin() {
        Game g = Game.createOnline(UUID.randomUUID(), true, "abcdefgh", T0);
        assertThat(g.getDeadlineAt()).isEqualTo(T0.plus(Game.WAITING_TTL));
        assertThat(g.expiry(T0.plus(Game.WAITING_TTL))).isEqualTo(Game.Expiry.ABORT);
        g.join(UUID.randomUUID(), T0);
        assertThat(g.getClockWMs()).isNull();
        assertThat(g.getDeadlineAt()).isNull();
        assertThat(g.expiry(T0.plus(Duration.ofDays(30)))).isEqualTo(Game.Expiry.NONE);
        assertThat(g.applyMove(1, AFTER_E4, "1. e4", T0)).isNull();
        assertThat(g.getDeadlineAt()).isNull();
        assertThat(g.expiry(T0.plus(Duration.ofDays(30)))).isEqualTo(Game.Expiry.NONE);
        // Отмена хода возвращает к первому ходу чёрных или белых, срок не появляется.
        g.applyTakeback(0, Game.START_FEN, "", T0);
        assertThat(g.getDeadlineAt()).isNull();
        assertThat(g.applyMove(1, AFTER_E4, "1. e4", T0)).isNull();
        assertThat(g.applyMove(2, AFTER_E5, "1. e4 e5", T0)).isNull();
        assertThat(g.getDeadlineAt()).isNull();
        assertThat(g.getClockRunningSince()).isNull();
    }

    /** Вызов друга и реванш: срок первого хода есть с часами и на рейтинг, без лимита — нет. */
    @Test
    void startedGameHasFirstMoveDeadlineOnlyWithClock() {
        UUID w = UUID.randomUUID();
        UUID b = UUID.randomUUID();
        Game untimed = Game.started(UUID.randomUUID(), w, w, b, null, null, T0);
        assertThat(untimed.getDeadlineAt()).isNull();
        assertThat(Game.rematchOf(untimed, b, T0).getDeadlineAt()).isNull();

        Game timed = Game.started(UUID.randomUUID(), w, w, b, 300, 0, T0);
        assertThat(timed.getDeadlineAt()).isEqualTo(T0.plusSeconds(30));
        assertThat(Game.rematchOf(timed, b, T0).getDeadlineAt()).isEqualTo(T0.plusSeconds(30));
        assertThat(Game.rated(w, b, 300, 0, T0).getDeadlineAt()).isEqualTo(T0.plusSeconds(30));
    }

    @Test
    void matingMaterial() {
        // Белые: только король; король и слон; король и конь — мат невозможен.
        assertThat(ChessRules.canMate("4k3/8/8/8/8/8/8/4K3 w - - 0 1", "w")).isFalse();
        assertThat(ChessRules.canMate("4k3/pppppppp/8/8/8/8/8/2B1K3 w - - 0 1", "w")).isFalse();
        assertThat(ChessRules.canMate("4k3/8/8/8/8/8/8/1N2K3 w - - 0 1", "w")).isFalse();
        // Пешка, ладья, ферзь или две лёгкие фигуры — мат возможен.
        assertThat(ChessRules.canMate("4k3/8/8/8/8/8/4P3/4K3 w - - 0 1", "w")).isTrue();
        assertThat(ChessRules.canMate("4k3/8/8/8/8/8/8/R3K3 w - - 0 1", "w")).isTrue();
        assertThat(ChessRules.canMate("4k3/8/8/8/8/8/8/1N2KN2 w - - 0 1", "w")).isTrue();
        assertThat(ChessRules.canMate("4k3/8/8/8/8/8/8/2B1KB2 w - - 0 1", "w")).isTrue();
        // Чёрные: король и слон.
        assertThat(ChessRules.canMate("2b1k3/8/8/8/8/8/PPPPPPPP/RNBQKBNR w - - 0 1", "b")).isFalse();
    }
}
