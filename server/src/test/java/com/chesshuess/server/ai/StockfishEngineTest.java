package com.chesshuess.server.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;

import com.chesshuess.server.ai.ChessEngine.Position;
import com.chesshuess.server.ai.ChessEngine.Thought;
import com.chesshuess.server.domain.Game;
import com.github.bhlangonijr.chesslib.Board;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.random.RandomGenerator;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.io.TempDir;

/** Разговор со Stockfish. Настоящий движок проверяется там, где он есть: путь в {@code STOCKFISH_TEST_PATH}. */
class StockfishEngineTest {

    static final Position START = new Position(Game.START_FEN, List.of());

    @TempDir
    Path dir;

    @Test
    void missingProgramIsNotAvailable() {
        try (StockfishEngine engine = engine("/no/such/stockfish")) {
            assertThat(engine.available()).isFalse();
            assertThatThrownBy(() -> engine.think(START, 10, false)).isInstanceOf(RuntimeException.class);
        }
    }

    @Test
    void programThatDiesOrHangsFailsTheRequest() throws Exception {
        for (String onGo : List.of("exit 1", "sleep 60")) {
            try (StockfishEngine engine = engine(script(onGo))) {
                assertThat(engine.available()).isTrue();
                assertThatThrownBy(() -> engine.think(START, 10, false)).isInstanceOf(RuntimeException.class);
                assertThat(engine.available()).as("пауза перед новым запуском").isFalse();
            }
        }
    }

    @Test
    void readsScoresAndChoosesAmongTheBestMoves() throws Exception {
        String answer = """
                echo 'info depth 1 seldepth 1 multipv 1 score cp 10 nodes 20 pv a2a3'
                echo 'info depth 2 seldepth 2 multipv 1 score cp 900 lowerbound nodes 30 pv h2h3'
                echo 'info depth 2 seldepth 2 multipv 1 score cp 55 nodes 40 pv e2e4 e7e5'
                echo 'info depth 2 seldepth 2 multipv 2 score cp 30 nodes 50 pv d2d4 d7d5'
                echo 'info depth 2 seldepth 2 multipv 3 score mate -2 nodes 60 pv f2f3 e7e5'
                echo 'bestmove e2e4 ponder e7e5'""";
        try (StockfishEngine engine = engine(script(answer))) {
            Thought t = engine.think(START, new StockfishLevel(100, 3, 0, 0), false);
            assertThat(t).isEqualTo(new Thought("e2e4", 0.55, 1.4, 0, false));
            List<String> weak = IntStream.range(0, 200)
                    .mapToObj(i -> engine.think(START, new StockfishLevel(100, 3, 1, 0), false).move()).toList();
            // Насколько выбранный ход хуже лучшего: по этому ИИ-игрок узнаёт свою ошибку.
            assertThat(IntStream.range(0, 200)
                    .mapToObj(i -> engine.think(START, new StockfishLevel(100, 3, 1, 0), false))
                    .filter(x -> x.move().equals("d2d4")).findFirst().orElseThrow().loss())
                    .isCloseTo(0.25, within(1e-9));
            assertThat(weak).contains("e2e4", "d2d4").doesNotContain("a2a3", "h2h3", "f2f3");
        }
    }

    @Nested
    @EnabledIfEnvironmentVariable(named = "STOCKFISH_TEST_PATH", matches = ".+")
    class Real {

        @Test
        void takesMatesAndKnowsWhoIsAhead() {
            try (StockfishEngine engine = real()) {
                Position foolsMate = new Position(Game.START_FEN, List.of("f2f3", "e7e5", "g2g4"));
                assertThat(engine.think(foolsMate, 20, false).move()).isEqualTo("d8h4");
                Position queenUp =
                        new Position("rnb1kbnr/pppp1ppp/8/4p3/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", List.of());
                assertThat(engine.evaluate(queenUp)).isGreaterThan(5);
                assertThat(engine.evaluate(new Position(queenUp.initialFen(), List.of("a2a3")))).isLessThan(-5);
                assertThat(engine.think(new Position("6rk/8/8/8/8/8/7r/7K w - - 0 1", List.of()), 5, false).obvious())
                        .isTrue();
            }
        }

        @Test
        void everyLevelPlaysLegalMovesAndRequestsQueueUp() {
            try (StockfishEngine engine = real()) {
                List<String> moves = List.of("e2e4", "c7c5", "g1f3", "d7d6");
                Board board = new Board();
                moves.forEach(board::doMove);
                List<String> legal = board.legalMoves().stream().map(Object::toString).toList();
                assertThat(IntStream.range(0, 100).parallel()
                        .mapToObj(i -> engine.think(new Position(Game.START_FEN, moves), 1 + i % 20, i % 2 == 0).move()))
                        .hasSize(100).allMatch(legal::contains);
            }
        }

        @Test
        void finishedGameHasNoMoveAndDoesNotBreakTheNextOne() {
            try (StockfishEngine engine = real()) {
                Position mated = new Position(Game.START_FEN, List.of("f2f3", "e7e5", "g2g4", "d8h4"));
                assertThatThrownBy(() -> engine.think(mated, 10, false)).hasMessageContaining("game is over");
                assertThat(engine.evaluate(mated)).isZero();
                assertThat(engine.think(START, 10, false).move()).hasSize(4);
            }
        }

        private StockfishEngine real() {
            return engine(System.getenv("STOCKFISH_TEST_PATH"));
        }
    }

    private static StockfishEngine engine(String path) {
        return new StockfishEngine(path, Duration.ofSeconds(1), RandomGenerator.getDefault());
    }

    /** Программа, которая здоровается как движок, а на {@code go} делает {@code onGo}. */
    private String script(String onGo) throws Exception {
        Path file = Files.createTempFile(dir, "engine", ".sh");
        Files.writeString(file, """
                #!/bin/sh
                while read -r line; do
                  case "$line" in
                    uci) echo uciok ;;
                    isready) echo readyok ;;
                    go*)
                %s
                ;;
                  esac
                done
                """.formatted(onGo));
        assertThat(file.toFile().setExecutable(true)).isTrue();
        return file.toString();
    }
}
