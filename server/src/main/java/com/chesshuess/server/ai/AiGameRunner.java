package com.chesshuess.server.ai;

import com.chesshuess.server.ai.ChessEngine.Position;
import com.chesshuess.server.ai.ChessEngine.Thought;
import com.chesshuess.server.api.dto.GameEventDto;
import com.chesshuess.server.config.AiBehaviorProperties;
import com.chesshuess.server.config.RatedProperties;
import com.chesshuess.server.domain.AiGame;
import com.chesshuess.server.domain.AiPlayer;
import com.chesshuess.server.domain.GameMove;
import com.chesshuess.server.repository.AiPlayerRepository;
import com.chesshuess.server.repository.GameMoveRepository;
import com.chesshuess.server.service.ApiException;
import com.chesshuess.server.service.GameEvents;
import com.chesshuess.server.service.GameService;
import com.chesshuess.server.service.ServerTime;
import com.chesshuess.server.ws.PresenceTracker;
import jakarta.annotation.PreDestroy;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.SplittableRandom;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executor;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.random.RandomGenerator;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Ведёт партии ИИ-игроков: ходит, думает, сдаётся, отвечает на ничью и реванш, иногда теряет связь.
 * Действует через {@link GameService}, как и человек, поэтому часы и правила у них общие.
 *
 * <p>Раз в {@code app.ai-behavior.tick-ms} читает партии из базы и для каждой делает шаг. В памяти лежат только
 * намерения (когда пойти, на что ответить): после рестарта они придумываются заново, а партия продолжается.
 */
@Component
public class AiGameRunner {

    private static final Logger log = LoggerFactory.getLogger(AiGameRunner.class);
    private static final Duration IDLE_POLL = Duration.ofSeconds(1);
    private static final Duration BEAT_EVERY = Duration.ofSeconds(10);
    private static final Duration ENGINE_RETRY = Duration.ofSeconds(2);
    /** Чаще, чем присутствие успевает стать idle (contract §4). */
    private static final Duration ACTIVITY_EVERY = Duration.ofSeconds(15);

    private final AiPlayerRepository players;
    private final GameMoveRepository moves;
    private final GameService games;
    private final GameEvents events;
    private final PresenceTracker presence;
    private final ChessEngine engine;
    private final AiBehaviorProperties props;
    private final RatedProperties rated;
    private final Clock clock;
    private final Executor engineThreads;
    private final RandomGenerator random = new Random();

    private final Map<UUID, Seat> seats = new HashMap<>();
    private Instant nextPoll = Instant.EPOCH;
    private Instant lastBeat;

    public AiGameRunner(AiPlayerRepository players, GameMoveRepository moves, GameService games, GameEvents events,
                        PresenceTracker presence, ChessEngine engine, AiBehaviorProperties props,
                        RatedProperties rated, Clock clock) {
        this.players = players;
        this.moves = moves;
        this.games = games;
        this.events = events;
        this.presence = presence;
        this.engine = engine;
        this.props = props;
        this.rated = rated;
        this.clock = clock;
        this.engineThreads = props.engineThreads() == 0 ? Runnable::run
                : Executors.newFixedThreadPool(props.engineThreads(),
                        Thread.ofPlatform().name("ai-engine-", 0).daemon().factory());
    }

    @PreDestroy
    void stop() {
        if (engineThreads instanceof ExecutorService s) {
            s.shutdownNow();
        }
    }

    @Scheduled(fixedDelayString = "${app.ai-behavior.tick-ms:100}")
    void tick() {
        if (props.timerEnabled() && (!seats.isEmpty() || !clock.instant().isBefore(nextPoll))) {
            run();
        }
    }

    /** Один шаг во всех партиях. */
    public synchronized void run() {
        Instant now = ServerTime.now(clock);
        nextPoll = now.plus(IDLE_POLL);
        List<AiGame> current = players.games(now.minus(rated.ai().rest()));
        if (lastBeat == null) {
            giveUpAbandoned(current, now);
        }
        Map<UUID, AiGame> byId = current.stream().collect(Collectors.toMap(AiGame::id, g -> g));
        seats.values().removeIf(s -> {
            boolean left = !byId.containsKey(s.gameId);
            if (left) {
                s.disconnect();
            }
            return left;
        });
        boolean sat = false;
        for (AiGame g : current) {
            Seat seat = seats.get(g.id());
            if (seat == null) {
                seat = new Seat(g, players.find(g.aiId()).orElseThrow());
                seats.put(g.id(), seat);
                sat = true;
            }
            try {
                seat.step(g, now);
            } catch (ApiException e) {
                // Партия изменилась, пока мы решали: на следующем шаге увидим её заново.
                log.debug("AI player action was refused in game {}: {}", g.id(), e.getMessage());
            } catch (RuntimeException e) {
                log.warn("AI player failed in game {}", g.id(), e);
            }
        }
        if (lastBeat == null || sat || !current.isEmpty() && !now.isBefore(lastBeat.plus(BEAT_EVERY))) {
            players.beat(now);
            lastBeat = now;
        }
    }

    /** Сервер не работал дольше {@code resume-within}: соперники ИИ-игроков побеждают. */
    private void giveUpAbandoned(List<AiGame> current, Instant now) {
        Instant alive = players.heartbeat().orElse(now);
        if (Duration.between(alive, now).compareTo(props.resumeWithin()) <= 0) {
            return;
        }
        for (AiGame g : current) {
            if (g.isActive() && !g.turnSince().isAfter(alive.plus(BEAT_EVERY))) {
                try {
                    games.resign(g.id(), g.aiId());
                } catch (ApiException e) {
                    log.debug("Game {} was already over: {}", g.id(), e.getMessage());
                }
            }
        }
    }

    /** ИИ-игрок за доской: его намерения в одной партии. */
    private final class Seat {

        private final UUID gameId;
        private final String color;
        private final AiPlayer me;
        private final String session;

        // Судьба партии зависит от её id: рестарт её не перебрасывает.
        private final int bookMoves;
        private final boolean gone;
        private final int disconnectAt;
        private final boolean reacts;

        private boolean connected;
        private Instant lastActivity = Instant.EPOCH;
        private boolean disconnectDone;
        private Instant awayUntil;

        /** Полуход, который сейчас обдумываем; 0 — никакой. */
        private int thinkingPly;
        private Instant thinkingSince;
        private CompletableFuture<Thought> thought;
        private Instant actAt;
        private Instant engineDownSince;
        private Double lastEval;
        private double lastLoss;
        private int badMoves;
        private boolean resigning;

        private boolean drawOffered;
        private Instant drawAnswerAt;
        private CompletableFuture<Double> drawEval;

        private int reactions;
        private String reaction;
        private Instant reactAt;
        private boolean greeted;
        private Instant rematchAnswerAt;

        Seat(AiGame g, AiPlayer me) {
            this.gameId = g.id();
            this.color = g.color();
            this.me = me;
            this.session = "ai:" + g.id();
            RandomGenerator fate = new SplittableRandom(g.id().getLeastSignificantBits());
            AiBehaviorProperties.Disconnect d = props.disconnect();
            this.bookMoves = fate.nextInt(props.thinking().bookMovesMin(), props.thinking().bookMovesMax() + 1);
            double luck = fate.nextDouble();
            this.gone = luck < d.goneChance();
            boolean blinks = !gone && luck < d.goneChance() + d.chance();
            this.disconnectAt = gone || blinks ? fate.nextInt(d.afterMove(), d.beforeMove()) : Integer.MAX_VALUE;
            this.reacts = fate.nextDouble() < props.reactions().chance();
        }

        void step(AiGame g, Instant now) {
            if (awayUntil != null) {
                if (now.isBefore(awayUntil)) {
                    return;
                }
                awayUntil = null;
                thinkingPly = 0; // вернулся и смотрит на позицию заново
            }
            if (g.isActive() && loseConnection(g, now)) {
                return;
            }
            stayOnline(now);
            if (g.isActive()) {
                showEmotion(g, now);
                if (!answerDraw(g, now) && g.isMyTurn()) {
                    play(g, now);
                }
            } else {
                afterGame(g, now);
            }
        }

        // ── связь ──

        private boolean loseConnection(AiGame g, Instant now) {
            if (disconnectDone || !g.isMyTurn() || g.myMoves() < disconnectAt
                    || g.clockLeft(now) < props.disconnect().minClock().toMillis()) {
                return false;
            }
            disconnectDone = true;
            awayUntil = gone ? Instant.MAX : now.plus(props.disconnect().away().pick(random));
            disconnect();
            return true;
        }

        private void stayOnline(Instant now) {
            if (!connected) {
                connected = true;
                lastActivity = now;
                presence.subscribed(session, "0", gameId, color);
            } else if (!now.isBefore(lastActivity.plus(ACTIVITY_EVERY))) {
                lastActivity = now;
                presence.activity(session, gameId, true);
            }
        }

        void disconnect() {
            if (connected) {
                connected = false;
                presence.unsubscribed(session, "0");
            }
        }

        // ── ход ──

        private void play(AiGame g, Instant now) {
            int ply = g.ply() + 1;
            if (thinkingPly != ply) {
                boolean back = disconnectDone && thinkingPly == 0;
                thinkingPly = ply;
                thinkingSince = back ? now : g.turnSince();
                think(g, now);
            }
            if (!thought.isDone()) {
                return;
            }
            if (thought.isCompletedExceptionally()) {
                engineFailed(g, now);
                return;
            }
            Thought t = thought.join();
            if (actAt == null) {
                engineDownSince = null;
                actAt = thinkingSince.plus(ThinkingTime.pick(g, g.clockLeft(now), t, bookMoves, me.tempo(),
                        props.thinking(), random));
                noticeTurn(t, now);
                resigning = wantsToResign(g, t);
            }
            if (now.isBefore(actAt)) {
                return;
            }
            thinkingPly = 0;
            if (resigning) {
                games.resign(gameId, me.id());
                return;
            }
            boolean over = !"active".equals(games.move(gameId, me.id(), t.move(), ply).game().status());
            if (!over && wantsDraw(g, t)) {
                drawOffered = true;
                games.draw(gameId, me.id(), "offer");
            }
        }

        private void think(AiGame g, Instant now) {
            boolean hurried = ThinkingTime.hurried(g, g.clockLeft(now), props.thinking());
            Position position = position(g);
            actAt = null;
            thought = CompletableFuture.supplyAsync(
                    () -> engine.think(position, me.engineLevel(), hurried), engineThreads);
        }

        /** Движок не ответил: пробуем ещё, а если он молчит слишком долго, партию отдаём сопернику. */
        private void engineFailed(AiGame g, Instant now) {
            if (engineDownSince == null) {
                engineDownSince = now;
                actAt = now.plus(ENGINE_RETRY);
                log.warn("ai-engine-failed: game {}: {}", gameId, thought.exceptionNow().toString());
            } else if (!now.isBefore(engineDownSince.plus(props.resumeWithin()))) {
                games.resign(gameId, me.id());
            } else if (actAt == null) {
                actAt = now.plus(ENGINE_RETRY);
            } else if (!now.isBefore(actAt)) {
                think(g, now);
            }
        }

        private Position position(AiGame g) {
            return new Position(g.initialFen(),
                    moves.findByGameIdOrderByPlyAsc(gameId).stream().map(GameMove::getUci).toList());
        }

        // ── сдача и ничья ──

        private boolean wantsToResign(AiGame g, Thought t) {
            AiBehaviorProperties.Resign p = props.resign();
            boolean longLost = badMoves >= p.moves();
            badMoves = t.eval() < p.eval() ? badMoves + 1 : 0;
            return longLost && badMoves > 0 && g.opponentClockMs() >= p.opponentClock().toMillis()
                    && random.nextDouble() < resignChance(p, g.rating(), me);
        }

        private boolean wantsDraw(AiGame g, Thought t) {
            AiBehaviorProperties.Draw p = props.draw();
            return !drawOffered && g.myMoves() + 1 > p.offerAfterMove() && Math.abs(t.eval()) <= p.offerEval()
                    && random.nextDouble() < p.offerChance() * me.drawFactor();
        }

        /** @return true — сначала ответ на ничью, ход подождёт */
        private boolean answerDraw(AiGame g, Instant now) {
            if (!g.offeredByOpponent(g.drawOfferBy())) {
                drawAnswerAt = null;
                return false;
            }
            if (g.isMyTurn() && ThinkingTime.hurried(g, g.clockLeft(now), props.thinking())) {
                return false; // не до разговоров: ход сам снимет предложение
            }
            if (drawAnswerAt == null) {
                drawAnswerAt = now.plus(props.draw().answer().pick(random));
                Position position = position(g);
                drawEval = CompletableFuture.supplyAsync(() -> engine.evaluate(position), engineThreads);
            }
            if (now.isBefore(drawAnswerAt) || !drawEval.isDone()) {
                return true;
            }
            boolean accepts = !drawEval.isCompletedExceptionally() && g.myMoves() >= props.draw().acceptAfterMove()
                    && (g.isMyTurn() ? 1 : -1) * drawEval.join() <= props.draw().acceptEval();
            drawAnswerAt = null;
            games.draw(gameId, me.id(), accepts ? "accept" : "decline");
            return true;
        }

        // ── эмоции и реванш ──

        /** Партия началась — «Удачи!»; пришло время задуманной эмоции — отправляем. */
        private void showEmotion(AiGame g, Instant now) {
            if (!greeted) {
                greeted = true;
                if (g.ply() <= 1) { // после рестарта посреди партии не здороваемся
                    react("gl", now);
                }
            }
            if (reaction != null && !now.isBefore(reactAt)) {
                events.publish(gameId, new GameEventDto.Reaction(color, reaction));
                reaction = null;
            }
        }

        /** Позиция резко ухудшилась: виноват мой прошлый ход — «Упс!», иначе силён ответ соперника — «Вау!». */
        private void noticeTurn(Thought t, Instant now) {
            double drop = lastEval == null ? 0 : lastEval - t.eval();
            if (drop >= props.reactions().strongMove()) {
                react(lastLoss * 2 >= drop ? "oops" : "wow", now);
            }
            lastEval = t.eval();
            lastLoss = t.loss();
        }

        private void react(String code, Instant now) {
            if (reacts && reaction == null && reactions < props.reactions().max()) {
                reactions++;
                reaction = code;
                reactAt = now.plus(props.reactions().delay().pick(random));
            }
        }

        private void afterGame(AiGame g, Instant now) {
            if (g.rematchGameId() != null) {
                disconnect(); // ушёл в новую партию
                awayUntil = Instant.MAX;
                return;
            }
            if (!g.offeredByOpponent(g.rematchOfferBy())) {
                rematchAnswerAt = null;
                return;
            }
            if (rematchAnswerAt == null) {
                rematchAnswerAt = now.plus(props.rematch().answer().pick(random));
            }
            if (now.isBefore(rematchAnswerAt)) {
                return;
            }
            rematchAnswerAt = null;
            games.rematch(gameId, me.id(),
                    random.nextDouble() < rematchChance(props.rematch(), g.outcome(), me) ? "accept" : "decline");
        }
    }

    /** Слабые сдаются вдвое реже: чаще доигрывают до мата. */
    static double resignChance(AiBehaviorProperties.Resign p, int rating, AiPlayer me) {
        return p.chance() * me.resignFactor() * (rating < p.weakRating() ? 0.5 : 1);
    }

    /** @param outcome итог для ИИ-игрока: 1 — победа, 0 — ничья, −1 — поражение */
    static double rematchChance(AiBehaviorProperties.Rematch p, int outcome, AiPlayer me) {
        double base = outcome > 0 ? p.chanceAfterWin() : outcome < 0 ? p.chanceAfterLoss() : p.chance();
        return base * me.rematchFactor();
    }
}
