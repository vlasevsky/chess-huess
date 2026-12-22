package com.chesshuess.server.ai;

import com.github.bhlangonijr.chesslib.Board;
import com.github.bhlangonijr.chesslib.Side;
import com.github.bhlangonijr.chesslib.move.Move;
import com.chesshuess.server.ai.ChessEngine.Position;
import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.IOException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.random.RandomGenerator;

/**
 * Калибровка силы ИИ-игроков (CHE-201): {@code ./gradlew calibrate -Pengine=/usr/games/stockfish -Pgames=200}.
 * {@code -Plevels=3,7} измеряет только эти настройки, рейтинги остальных берёт из {@link StockfishLevel}.
 *
 * <p>Настройки играют с соседними настройками и с тем же Stockfish в режиме {@code UCI_Elo}: его рейтинг известен
 * и держит всю шкалу. Рейтинги считаются разом по всем партиям, методом максимального правдоподобия.
 */
public final class Calibration {

    private static final String START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    private static final int[] KNOWN = {1350, 1500, 1650, 1800, 1950, 2100, 2250};
    private static final int MAX_PLIES = 300;

    /**
     * Участник.
     *
     * @param level настройка ИИ-игрока; null — Stockfish в режиме {@code UCI_Elo}
     * @param elo   рейтинг; у измеряемой настройки 0
     */
    private record Player(StockfishLevel level, int elo) {
        boolean known() {
            return elo > 0;
        }
    }

    private record Pair(int a, int b) {
    }

    private record Result(Pair pair, double score) {
    }

    public static void main(String[] args) throws Exception {
        String path = args[0];
        int games = Integer.parseInt(args[1]);
        List<Player> players = new ArrayList<>();
        List<String> only = args.length < 3 || args[2].isBlank() ? List.of() : List.of(args[2].split(","));
        for (int i = 0; i < StockfishLevel.ALL.size(); i++) {
            StockfishLevel l = StockfishLevel.ALL.get(i);
            players.add(new Player(l, only.isEmpty() || only.contains("" + (i + 1)) ? 0 : l.rating()));
        }
        int levels = players.size();
        for (int elo : KNOWN) {
            players.add(new Player(null, elo));
        }
        List<Pair> pairs = new ArrayList<>();
        for (int i = 0; i < levels; i++) {
            for (int step : new int[] {1, 3}) {
                if (i + step < levels) {
                    pairs.add(new Pair(i, i + step));
                }
            }
            // Слабым настройкам соперник с известным рейтингом слишком силён: их держит цепочка соседей.
            for (int k = 0; i >= 6 && k < KNOWN.length; k++) {
                if (Math.abs(KNOWN[k] - players.get(i).level.rating()) <= 250) {
                    pairs.add(new Pair(i, levels + k));
                }
            }
        }
        pairs.removeIf(p -> players.get(p.a).known() && players.get(p.b).known());
        int[] perLevel = new int[levels];
        for (Pair p : pairs) {
            perLevel[p.a]++;
            if (p.b < levels) {
                perLevel[p.b]++;
            }
        }
        int threads = Math.max(1, Runtime.getRuntime().availableProcessors() - 1);
        List<Result> results = new ArrayList<>();
        try (ExecutorService pool = Executors.newFixedThreadPool(threads)) {
            List<Future<List<Result>>> waiting = new ArrayList<>();
            for (Pair p : pairs) {
                // Каждая настройка играет не меньше games партий, цвета поровну.
                int need = Math.ceilDiv(games, players.get(p.a).known() ? perLevel[p.b]
                        : p.b < levels && !players.get(p.b).known() ? Math.min(perLevel[p.a], perLevel[p.b])
                        : perLevel[p.a]);
                for (int from = 0; from < need; from += 10) {
                    int count = Math.min(10, need - from);
                    int first = from;
                    Callable<List<Result>> task = () -> play(path, players, p, first, count);
                    waiting.add(pool.submit(task));
                }
            }
            for (Future<List<Result>> f : waiting) {
                results.addAll(f.get());
            }
        }
        double[] rating = fit(players, results);
        System.out.println("| Уровень | Позиций | Ходов | Ошибка, пешек | Рейтинг | ± | Партий |");
        System.out.println("| -- | -- | -- | -- | -- | -- | -- |");
        for (int i = 0; i < levels; i++) {
            if (players.get(i).known()) {
                continue;
            }
            StockfishLevel l = players.get(i).level;
            int at = i;
            double info = results.stream().filter(r -> r.pair.a == at || r.pair.b == at).mapToDouble(r -> {
                double e = expected(rating[r.pair.a] - rating[r.pair.b]);
                return e * (1 - e) * Math.pow(Math.log(10) / 400, 2);
            }).sum();
            long n = results.stream().filter(r -> r.pair.a == at || r.pair.b == at).count();
            System.out.printf(Locale.ROOT, "| %d | %d | %d | %.2f | %.0f | %.0f | %d |%n", i + 1, l.nodes(), l.lines(),
                    l.noise(), rating[i], 1.96 / Math.sqrt(info), n);
        }
    }

    private static double expected(double diff) {
        return 1 / (1 + Math.pow(10, -diff / 400));
    }

    /** Рейтинги, при которых наблюдавшиеся очки вероятнее всего; известные не двигаются. */
    private static double[] fit(List<Player> players, List<Result> results) {
        double[] rating = new double[players.size()];
        for (int i = 0; i < rating.length; i++) {
            rating[i] = players.get(i).known() ? players.get(i).elo : players.get(i).level.rating();
        }
        double k = Math.log(10) / 400;
        for (int round = 0; round < 5000; round++) {
            double[] slope = new double[rating.length];
            double[] curve = new double[rating.length];
            for (Result r : results) {
                double e = expected(rating[r.pair.a] - rating[r.pair.b]);
                slope[r.pair.a] += k * (r.score - e);
                slope[r.pair.b] -= k * (r.score - e);
                curve[r.pair.a] += k * k * e * (1 - e);
                curve[r.pair.b] += k * k * e * (1 - e);
            }
            for (int i = 0; i < rating.length; i++) {
                if (!players.get(i).known() && curve[i] > 0) {
                    rating[i] += Math.clamp(0.5 * slope[i] / curve[i], -50, 50);
                }
            }
        }
        return rating;
    }

    private static List<Result> play(String path, List<Player> players, Pair p, int first, int count)
            throws IOException {
        List<Result> done = new ArrayList<>();
        try (Mover a = mover(path, players.get(p.a)); Mover b = mover(path, players.get(p.b))) {
            for (int i = 0; i < count; i++) {
                boolean aWhite = (first + i) % 2 == 0;
                double white = game(aWhite ? a : b, aWhite ? b : a);
                done.add(new Result(p, aWhite ? white : 1 - white));
            }
        }
        return done;
    }

    /** Очки белых. Первые два полухода случайные, чтобы партии не повторялись. */
    private static double game(Mover white, Mover black) throws IOException {
        Board board = new Board();
        List<String> moves = new ArrayList<>();
        while (true) {
            List<Move> legal = board.legalMoves();
            if (legal.isEmpty()) {
                return !board.isKingAttacked() ? 0.5 : board.getSideToMove() == Side.WHITE ? 0 : 1;
            }
            if (board.isDraw() || moves.size() >= MAX_PLIES) {
                return 0.5;
            }
            String move = moves.size() < 2
                    ? legal.get(RandomGenerator.getDefault().nextInt(legal.size())).toString()
                    : (board.getSideToMove() == Side.WHITE ? white : black).move(moves);
            board.doMove(move);
            moves.add(move);
        }
    }

    private interface Mover extends AutoCloseable {
        String move(List<String> moves) throws IOException;

        @Override
        void close();
    }

    private static Mover mover(String path, Player p) throws IOException {
        return p.level == null ? new KnownElo(path, p.elo) : new Mover() {
            private final StockfishEngine engine =
                    new StockfishEngine(path, Duration.ofSeconds(10), RandomGenerator.getDefault());

            @Override
            public String move(List<String> moves) {
                return engine.think(new Position(START, moves), p.level, false).move();
            }

            @Override
            public void close() {
                engine.close();
            }
        };
    }

    /**
     * Stockfish с {@code UCI_LimitStrength}. Ход он выбирает на глубине, которая зависит только от рейтинга
     * (для 2250 это 10), поэтому дальше считать незачем.
     */
    private static final class KnownElo implements Mover {

        private final Process process;
        private final BufferedWriter in;
        private final BufferedReader out;

        KnownElo(String path, int elo) throws IOException {
            process = new ProcessBuilder(path).start();
            in = process.outputWriter();
            out = process.inputReader();
            send("setoption name Hash value 4\nsetoption name UCI_LimitStrength value true\n"
                    + "setoption name UCI_Elo value " + elo);
        }

        private void send(String s) throws IOException {
            in.write(s + "\n");
            in.flush();
        }

        @Override
        public String move(List<String> moves) throws IOException {
            send("position startpos moves " + String.join(" ", moves) + "\ngo depth 11");
            for (String s = out.readLine(); s != null; s = out.readLine()) {
                if (s.startsWith("bestmove")) {
                    return s.split(" ")[1];
                }
            }
            throw new IOException("Stockfish has stopped");
        }

        @Override
        public void close() {
            process.destroyForcibly();
        }
    }

    private Calibration() {
    }
}
