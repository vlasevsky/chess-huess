package com.chesshuess.server.ai;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.io.Writer;
import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.random.RandomGenerator;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * ИИ-игроки на Stockfish: отдельная программа без изменений (GPLv3), разговариваем с ней по UCI.
 *
 * <p>Процесс один, запросы идут по очереди: ход занимает миллисекунды. Поиск ограничен числом позиций, а не временем,
 * поэтому сила не зависит от нагрузки на сервер. Слабость даём сами: Stockfish оценивает несколько лучших ходов,
 * к каждой оценке добавляется случайная ошибка по уровню ({@link StockfishLevel}), играем лучший на вид.
 *
 * <p>Программа умерла или молчит дольше {@code timeout}: запрос падает, следующий запускает её заново,
 * но не чаще раза в {@link #RESTART_PAUSE}.
 */
public class StockfishEngine implements ChessEngine, AutoCloseable {

    private static final Logger log = LoggerFactory.getLogger(StockfishEngine.class);
    private static final Duration RESTART_PAUSE = Duration.ofSeconds(2);
    /** Мат в пешках; оценки крупнее этой для нас одинаковы. */
    private static final double MATE = 100;
    /** Ходы с такой разницей считаем почти равными. */
    private static final double CLOSE = 0.3;
    private static final double RECAPTURE_GAP = 1.5;
    private static final int EVAL_NODES = 5000;
    /** На сервере 0,5 ГБ памяти на всё, а на такой глубине большая таблица не нужна. */
    private static final int HASH_MB = 4;

    private record Line(String move, double eval) {
    }

    private final String path;
    private final Duration timeout;
    private final RandomGenerator random;

    private Process process;
    private Writer in;
    private BlockingQueue<String> out;
    private int multiPv;
    private Long failedAt;

    public StockfishEngine(String path, Duration timeout, RandomGenerator random) {
        this.path = path;
        this.timeout = timeout;
        this.random = random;
    }

    @Override
    public Thought think(Position position, int level, boolean hurried) {
        return think(position, StockfishLevel.of(level), hurried);
    }

    Thought think(Position position, StockfishLevel level, boolean hurried) {
        List<Line> lines = search(position, level.nodes(), level.lines());
        if (lines.isEmpty()) {
            throw new IllegalStateException("The game is over, there is nothing to think about");
        }
        double noise = level.noise() * (hurried ? 2 : 1);
        Line chosen = null;
        double chosenLooks = Double.NEGATIVE_INFINITY;
        for (Line l : lines) {
            double looks = Math.clamp(l.eval, -20, 20) + random.nextGaussian() * noise;
            if (looks > chosenLooks) {
                chosenLooks = looks;
                chosen = l;
            }
        }
        Line best = lines.getFirst();
        long close = lines.stream().filter(l -> best.eval - l.eval <= CLOSE).count();
        boolean recapture = lines.size() > 1 && !position.moves().isEmpty()
                && target(position.moves().getLast()).equals(target(best.move))
                && best.eval - lines.get(1).eval >= RECAPTURE_GAP;
        return new Thought(chosen.move, best.eval, 1 + 2 * Math.min(1, (close - 1) / 5.0),
                best.eval - chosen.eval, lines.size() == 1 || recapture);
    }

    @Override
    public double evaluate(Position position) {
        List<Line> lines = search(position, EVAL_NODES, 1);
        // Ходов нет: мат или пат. Партия уже закончена, оценка ничего не решает.
        return lines.isEmpty() ? 0 : lines.getFirst().eval;
    }

    @Override
    public synchronized boolean available() {
        try {
            ensureStarted();
            return true;
        } catch (RuntimeException e) {
            return false;
        }
    }

    /** Лучшие ходы от лучшего к худшему; пусто — ходов нет. */
    private synchronized List<Line> search(Position position, int nodes, int lines) {
        ensureStarted();
        try {
            if (multiPv != lines) {
                send("setoption name MultiPV value " + lines);
                multiPv = lines;
            }
            send("position fen " + position.initialFen()
                    + (position.moves().isEmpty() ? "" : " moves " + String.join(" ", position.moves())));
            send("go nodes " + nodes);
            // Последняя глубина может оборваться на середине: место в списке занимает свежая оценка.
            Line[] found = new Line[lines];
            for (String s = read(); !s.startsWith("bestmove"); s = read()) {
                parse(s, found);
            }
            return Arrays.stream(found).filter(l -> l != null)
                    .sorted((a, b) -> Double.compare(b.eval, a.eval)).toList();
        } catch (RuntimeException e) {
            fail();
            throw e;
        }
    }

    private static void parse(String s, Line[] found) {
        List<String> w = Arrays.asList(s.split(" "));
        int score = w.indexOf("score");
        int pv = w.indexOf("pv");
        // Границы вместо точной оценки приходят, пока поиск ещё уточняет окно.
        if (score < 0 || pv < 0 || w.contains("lowerbound") || w.contains("upperbound")) {
            return;
        }
        int value = Integer.parseInt(w.get(score + 2));
        double eval = "mate".equals(w.get(score + 1)) ? (value > 0 ? MATE : -MATE) : value / 100.0;
        int at = w.indexOf("multipv");
        found[at < 0 ? 0 : Integer.parseInt(w.get(at + 1)) - 1] = new Line(w.get(pv + 1), eval);
    }

    private static String target(String uci) {
        return uci.substring(2, 4);
    }

    // ── процесс ──

    private void ensureStarted() {
        if (process != null && process.isAlive()) {
            return;
        }
        if (failedAt != null && System.nanoTime() - failedAt < RESTART_PAUSE.toNanos()) {
            throw new IllegalStateException("Stockfish has just failed, waiting before the restart");
        }
        try {
            process = new ProcessBuilder(path).redirectErrorStream(true).start();
            in = process.outputWriter();
            out = new LinkedBlockingQueue<>();
            BlockingQueue<String> lines = out;
            BufferedReader reader = process.inputReader();
            Thread.ofVirtual().name("stockfish-out").start(() -> pump(reader, lines));
            multiPv = 1;
            send("uci");
            await("uciok");
            send("setoption name Hash value " + HASH_MB);
            send("isready");
            await("readyok");
            failedAt = null;
            log.info("Stockfish started: {}", path);
        } catch (IOException e) {
            fail();
            throw new UncheckedIOException("Could not start Stockfish at " + path, e);
        } catch (RuntimeException e) {
            fail();
            throw e;
        }
    }

    private static void pump(BufferedReader reader, BlockingQueue<String> lines) {
        try (reader) {
            for (String s = reader.readLine(); s != null; s = reader.readLine()) {
                lines.add(s);
            }
        } catch (IOException e) {
            log.debug("Stockfish output closed: {}", e.getMessage());
        }
    }

    private void fail() {
        failedAt = System.nanoTime();
        close();
    }

    private void send(String command) {
        try {
            in.write(command + "\n");
            in.flush();
        } catch (IOException e) {
            throw new UncheckedIOException("Stockfish does not take commands", e);
        }
    }

    private void await(String word) {
        while (!read().equals(word)) {
            // остальное приветствие нам не нужно
        }
    }

    private String read() {
        try {
            String s = out.poll(timeout.toMillis(), TimeUnit.MILLISECONDS);
            if (s == null) {
                throw new IllegalStateException("Stockfish has not answered in " + timeout);
            }
            return s;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Interrupted while waiting for Stockfish", e);
        }
    }

    @Override
    public synchronized void close() {
        if (process != null) {
            process.destroyForcibly();
            process = null;
        }
    }
}
