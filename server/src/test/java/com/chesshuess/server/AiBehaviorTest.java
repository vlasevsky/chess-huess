package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mockingDetails;

import com.chesshuess.server.ai.AiGameRunner;
import com.chesshuess.server.ai.ChessEngine;
import com.chesshuess.server.ai.MaterialEngine;
import com.chesshuess.server.api.dto.GameEventDto;
import com.chesshuess.server.config.AiBehaviorProperties;
import com.chesshuess.server.config.AiBehaviorProperties.Disconnect;
import com.chesshuess.server.config.AiBehaviorProperties.Draw;
import com.chesshuess.server.config.AiBehaviorProperties.Reactions;
import com.chesshuess.server.config.AiBehaviorProperties.Rematch;
import com.chesshuess.server.config.AiBehaviorProperties.Resign;
import com.chesshuess.server.config.RatedProperties;
import com.chesshuess.server.domain.Game;
import com.chesshuess.server.domain.GameMove;
import com.chesshuess.server.repository.AiPlayerRepository;
import com.chesshuess.server.repository.GameMoveRepository;
import com.chesshuess.server.repository.GameRepository;
import com.chesshuess.server.service.ChessRules;
import com.chesshuess.server.service.GameClockSweeper;
import com.chesshuess.server.service.GameEvents;
import com.chesshuess.server.service.GameService;
import com.chesshuess.server.ws.PresenceTracker;
import java.time.Duration;
import java.util.List;
import java.util.Random;
import java.util.UUID;
import java.util.function.BooleanSupplier;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

/** Как ИИ-игрок ведёт партию (CHE-198). Время двигает тест, движок и вероятности у каждого теста свои. */
@Import(ClockApiTest.FakeClockConfig.class)
@TestPropertySource(properties = {"app.clock.timer-enabled=false", "app.rated.enabled=true",
        ClockApiTest.NO_CHALLENGE_TIMER})
class AiBehaviorTest extends IntegrationTest {

    @Autowired
    ClockApiTest.MutableClock clock;
    @Autowired
    GameService service;
    @Autowired
    GameRepository games;
    @Autowired
    GameMoveRepository moves;
    @Autowired
    GameClockSweeper sweeper;
    @Autowired
    AiPlayerRepository players;
    @Autowired
    PresenceTracker presence;
    @Autowired
    AiBehaviorProperties defaults;
    @Autowired
    RatedProperties rated;
    @Autowired
    JdbcTemplate jdbc;
    @MockitoSpyBean
    GameEvents events;

    /** Ходит первым легальным ходом, оценку задаёт тест. */
    static class ScriptedEngine implements ChessEngine {
        double eval;
        double loss;
        boolean broken;

        @Override
        public Thought think(Position p, int level, boolean hurried) {
            if (broken) {
                throw new IllegalStateException("engine is down");
            }
            // Тихий ход без взятий, чтобы партия не кончилась раньше времени.
            ChessRules rules = ChessRules.replay(p.initialFen(), p.moves());
            return new Thought(quiet(rules, p.moves().size()), eval, 1, loss, false);
        }

        @Override
        public double evaluate(Position p) {
            return eval;
        }
    }

    private final ScriptedEngine engine = new ScriptedEngine();
    private Resign resign;
    private Draw draw;
    private Rematch rematch;
    private Disconnect disconnect;
    private Reactions reactions;
    private UUID me;
    private UUID ai;

    @BeforeEach
    void calmAi() {
        jdbc.update("delete from ai_heartbeat");
        jdbc.update("delete from games where white_id in (select user_id from ai_players) "
                + "or black_id in (select user_id from ai_players)");
        // По умолчанию ничего случайного не происходит.
        resign = new Resign(-8, 5, 0, 1000, Duration.ofSeconds(15));
        draw = new Draw(40, 0.3, 0, 0.5, 2, defaults.draw().answer());
        rematch = defaults.rematch();
        disconnect = new Disconnect(0, 0, defaults.disconnect().away(), 5, 35, Duration.ofSeconds(30));
        reactions = new Reactions(0, 2, 2, defaults.reactions().delay());
        me = account();
        ai = jdbc.queryForObject("select user_id from ai_players where anchor > 1200 order by anchor limit 1",
                UUID.class);
        jdbc.update("update ai_players set tempo = 1, resign_factor = 1, draw_factor = 1, rematch_factor = 1 "
                + "where user_id = ?", ai);
    }

    @Test
    void wholeGameIsPlayedToTheEnd() {
        for (boolean aiWhite : List.of(true, false)) {
            UUID id = game(aiWhite);
            AiGameRunner runner = runner(new MaterialEngine());
            Random random = new Random(7);
            for (int i = 0; i < 1500 && !over(id); i++) {
                if (myTurn(id)) {
                    List<String> legal = rules(id).legalMoves();
                    move(id, legal.get(random.nextInt(legal.size())));
                }
                runner.run();
                clock.advance(Duration.ofMillis(700));
                sweeper.sweep();
            }
            Game g = games.findById(id).orElseThrow();
            assertThat(g.getStatus()).isEqualTo("finished");
            assertThat(moves.findByGameIdOrderByPlyAsc(id)).hasSizeGreaterThan(10);
            assertThat(g.getWhiteRatingAfter()).isNotNull();
        }
    }

    @Test
    void firstMoveTakesTwoToEightSecondsAndOpponentSeesAiOnline() {
        UUID id = game(true);
        AiGameRunner runner = runner(engine);
        runner.run();
        assertThat(presence.status(id, "w")).isEqualTo("online");
        clock.advance(Duration.ofMillis(1_999));
        runner.run();
        assertThat(ply(id)).isZero();
        clock.advance(Duration.ofMillis(6_001));
        runner.run();
        assertThat(ply(id)).isEqualTo(1);
        // Не её ход: ждёт, сколько бы ни прошло.
        clock.advance(Duration.ofSeconds(20));
        runner.run();
        assertThat(ply(id)).isEqualTo(1);
    }

    @Test
    void resignsOnlyAfterFiveLostMovesAndNotWhenOpponentIsInTimeTrouble() {
        resign = new Resign(-8, 5, 1, 1000, Duration.ofSeconds(15));
        engine.eval = -8.1;
        UUID id = game(true);
        jdbc.update("update games set clock_b_ms = 14000 where id = ?", id);
        AiGameRunner runner = runner(engine);
        playMoves(runner, id, 7); // соперник в цейтноте: играет дальше
        assertThat(over(id)).isFalse();
        jdbc.update("update games set clock_b_ms = 200000 where id = ?", id);
        untilAiActs(runner, id);
        assertThat(games.findById(id).orElseThrow().getEndReason()).isEqualTo("resign");
        assertThat(games.findById(id).orElseThrow().getResult()).isEqualTo("0-1");

        // Пять плохих оценок подряд: на первых пяти ходах не сдаётся, на шестом сдаётся.
        UUID next = game(true);
        playMoves(runner, next, 5);
        assertThat(over(next)).isFalse();
        untilAiActs(runner, next);
        assertThat(over(next)).isTrue();

        // Позиция не проиграна — не сдаётся.
        engine.eval = -7.9;
        UUID fine = game(true);
        playMoves(runner, fine, 9);
        assertThat(over(fine)).isFalse();
    }

    @Test
    void offersDrawOnceInAnEqualLateGame() {
        draw = new Draw(3, 0.3, 1, 0.5, 2, defaults.draw().answer());
        UUID id = game(true);
        AiGameRunner runner = runner(engine);
        engine.eval = 0.4;
        playMoves(runner, id, 4);
        assertThat(sent(id, GameEventDto.DrawOffer.class)).isEmpty();
        engine.eval = -0.3;
        untilAiActs(runner, id);
        assertThat(games.findById(id).orElseThrow().getDrawOfferBy()).isEqualTo("w");
        reply(id);
        playMoves(runner, id, 3);
        assertThat(sent(id, GameEventDto.DrawOffer.class)).hasSize(1);
    }

    @Test
    void answersDrawOfferInOneToFourSeconds() {
        UUID id = game(false);
        AiGameRunner runner = runner(engine);
        reply(id);
        // Самое начало партии: ничьей не будет даже в равной позиции.
        service.draw(id, me, "offer");
        waitFor(runner, 5, () -> games.findById(id).orElseThrow().getDrawOfferBy() == null);
        assertThat(sent(id, GameEventDto.DrawDeclined.class)).hasSize(1);
        untilAiActs(runner, id);
        reply(id);
        playMoves(runner, id, 3);

        untilAiActs(runner, id);
        engine.eval = -0.6; // ход мой, мне хуже: ИИ-игроку лучше
        service.draw(id, me, "offer");
        runner.run();
        clock.advance(Duration.ofMillis(999));
        runner.run();
        assertThat(games.findById(id).orElseThrow().getDrawOfferBy()).isEqualTo("w");
        clock.advance(Duration.ofMillis(3_001));
        runner.run();
        assertThat(games.findById(id).orElseThrow().getDrawOfferBy()).isNull();
        assertThat(over(id)).isFalse();

        engine.eval = -0.5;
        service.draw(id, me, "offer");
        waitFor(runner, 5, () -> over(id));
        assertThat(games.findById(id).orElseThrow().getEndReason()).isEqualTo("agreement");
    }

    @Test
    void acceptsOrRefusesRematchInTwoToSixSecondsAndRemembersRefusal() {
        AiGameRunner agrees = runner(engine, new Rematch(1, 1, 1, rematch.answer()));
        UUID id = game(true);
        playMoves(agrees, id, 2);
        service.resign(id, me);
        agrees.run();
        service.rematch(id, me, "offer");
        agrees.run();
        clock.advance(Duration.ofMillis(1_999));
        agrees.run();
        assertThat(games.findById(id).orElseThrow().getRematchGameId()).isNull();
        clock.advance(Duration.ofMillis(4_001));
        agrees.run();
        UUID next = games.findById(id).orElseThrow().getRematchGameId();
        assertThat(next).isNotNull();
        // В новой партии ИИ-игрок играет, а на вопрос в старой уже не отвечает.
        reply(next);
        untilAiActs(agrees, next);
        assertThat(ply(next)).isEqualTo(2);

        service.resign(next, me);
        AiGameRunner refuses = runner(engine, new Rematch(0, 0, 0, rematch.answer()));
        service.rematch(next, me, "offer");
        waitFor(refuses, 7, () -> games.findById(next).orElseThrow().isRematchDeclined());
        assertThat(jdbc.queryForObject("select count(*) from ai_refusals where player_id = ? and ai_id = ?",
                Integer.class, me, ai)).isEqualTo(1);
    }

    @Test
    void losesConnectionAndComesBack() {
        disconnect = new Disconnect(1, 0, defaults.disconnect().away(), 2, 3, Duration.ofSeconds(30));
        UUID id = game(true);
        AiGameRunner runner = runner(engine);
        playMoves(runner, id, 2);
        runner.run();
        assertThat(presence.status(id, "w")).isEqualTo("offline");
        clock.advance(Duration.ofMillis(4_999));
        runner.run();
        assertThat(presence.status(id, "w")).isEqualTo("offline");
        assertThat(ply(id)).isEqualTo(4);
        clock.advance(Duration.ofMillis(20_001));
        runner.run();
        assertThat(presence.status(id, "w")).isEqualTo("online");
        // Вернулся, доиграл, второй раз не пропадает; время шло по его часам.
        playMoves(runner, id, 4);
        assertThat(ply(id)).isEqualTo(12);
        assertThat(games.findById(id).orElseThrow().getClockWMs()).isLessThan(275_000);
    }

    @Test
    void doesNotLoseConnectionWithLittleTime() {
        disconnect = new Disconnect(1, 0, defaults.disconnect().away(), 2, 3, Duration.ofSeconds(30));
        UUID id = game(true);
        AiGameRunner runner = runner(engine);
        playMoves(runner, id, 2);
        jdbc.update("update games set clock_w_ms = 29000 where id = ?", id);
        runner.run();
        assertThat(presence.status(id, "w")).isEqualTo("online");
    }

    @Test
    void neverComesBackAndHumanWinsOnTime() {
        disconnect = new Disconnect(0, 1, defaults.disconnect().away(), 2, 3, Duration.ofSeconds(30));
        UUID id = game(true);
        AiGameRunner runner = runner(engine);
        playMoves(runner, id, 2);
        runner.run();
        clock.advance(Duration.ofSeconds(40));
        // Рестарт судьбу партии не меняет.
        runner(engine).run();
        assertThat(ply(id)).isEqualTo(4);
        clock.advance(Duration.ofMinutes(5));
        sweeper.sweep();
        Game g = games.findById(id).orElseThrow();
        assertThat(g.getEndReason()).isEqualTo("timeout");
        assertThat(g.getResult()).isEqualTo("0-1");
    }

    @Test
    void greetsAndAdmiresStrongMove() {
        reactions = new Reactions(1, 2, 2, defaults.reactions().delay());
        UUID id = game(true);
        AiGameRunner runner = runner(engine);
        playMoves(runner, id, 2);
        engine.eval = -2;
        playMoves(runner, id, 1);
        clock.advance(Duration.ofSeconds(3));
        runner.run();
        assertThat(emotions(id)).containsExactly("gl", "wow");

        // Не больше двух за партию, и конец партии молча.
        engine.eval = -6;
        reply(id); // на прошлом шаге ИИ-игрок уже сходил
        playMoves(runner, id, 1);
        service.resign(id, me);
        runner.run();
        clock.advance(Duration.ofSeconds(3));
        runner.run();
        assertThat(emotions(id)).hasSize(2);
    }

    @Test
    void saysOopsAfterItsOwnMistake() {
        reactions = new Reactions(1, 2, 2, defaults.reactions().delay());
        UUID id = game(true);
        AiGameRunner runner = runner(engine);
        playMoves(runner, id, 1);
        engine.loss = 3;
        playMoves(runner, id, 1);
        engine.eval = -3;
        engine.loss = 0;
        playMoves(runner, id, 1);
        clock.advance(Duration.ofSeconds(3));
        runner.run();
        assertThat(emotions(id)).containsExactly("gl", "oops");
    }

    @Test
    void doesNotGreetAgainAfterRestart() {
        reactions = new Reactions(1, 2, 2, defaults.reactions().delay());
        UUID id = game(true);
        playMoves(runner(engine), id, 2);
        AiGameRunner after = runner(engine);
        playMoves(after, id, 1);
        clock.advance(Duration.ofSeconds(3));
        after.run();
        assertThat(emotions(id)).containsExactly("gl");
    }

    @Test
    void gameGoesOnAfterRestartOrGoesToTheHumanAfterAMinute() {
        UUID id = game(true);
        AiGameRunner before = runner(engine);
        playMoves(before, id, 2);
        // Короткий рестарт: новый сервер подхватывает партию.
        clock.advance(Duration.ofSeconds(30));
        AiGameRunner after = runner(engine);
        untilAiActs(after, id);
        assertThat(ply(id)).isEqualTo(5);
        reply(id);

        clock.advance(Duration.ofSeconds(75));
        runner(engine).run();
        Game g = games.findById(id).orElseThrow();
        assertThat(g.getStatus()).isEqualTo("finished");
        assertThat(g.getResult()).isEqualTo("0-1");
    }

    @Test
    void brokenEngineIsRetriedAndAfterAMinuteTheHumanWins() {
        UUID id = game(true);
        AiGameRunner runner = runner(engine);
        playMoves(runner, id, 2);
        engine.broken = true;
        runner.run();
        clock.advance(Duration.ofSeconds(30));
        runner.run();
        engine.broken = false;
        untilAiActs(runner, id);
        assertThat(ply(id)).isEqualTo(5);
        reply(id);

        engine.broken = true;
        waitFor(runner, 59, () -> over(id));
        assertThat(over(id)).isFalse();
        waitFor(runner, 5, () -> over(id));
        assertThat(games.findById(id).orElseThrow().getResult()).isEqualTo("0-1");
    }

    // ── помощники ──

    private List<String> emotions(UUID id) {
        return sent(id, GameEventDto.Reaction.class).stream().map(GameEventDto.Reaction::code).toList();
    }

    private AiGameRunner runner(ChessEngine e) {
        return runner(e, rematch);
    }

    private AiGameRunner runner(ChessEngine e, Rematch r) {
        return new AiGameRunner(players, moves, service, events, presence, e, new AiBehaviorProperties(false, 0,
                Duration.ofSeconds(60), defaults.thinking(), resign, draw, r, disconnect, reactions), rated, clock);
    }

    private UUID game(boolean aiWhite) {
        return games.save(Game.rated(aiWhite ? ai : me, aiWhite ? me : ai, 300, 0, clock.instant())).getId();
    }

    /** {@code n} раз: ход ИИ-игрока и мой ответ. */
    private void playMoves(AiGameRunner runner, UUID id, int n) {
        for (int i = 0; i < n; i++) {
            untilAiActs(runner, id);
            if (!over(id)) {
                reply(id);
            }
        }
    }

    private void untilAiActs(AiGameRunner runner, UUID id) {
        int ply = ply(id);
        waitFor(runner, 40, () -> ply(id) > ply || over(id));
        assertThat(ply(id) > ply || over(id)).as("ИИ-игрок сходил").isTrue();
    }

    private void waitFor(AiGameRunner runner, int seconds, BooleanSupplier done) {
        runner.run();
        for (int i = 0; i < seconds * 4 && !done.getAsBoolean(); i++) {
            clock.advance(Duration.ofMillis(250));
            runner.run();
        }
    }

    private void reply(UUID id) {
        move(id, quiet(rules(id), ply(id)));
    }

    private void move(UUID id, String uci) {
        service.move(id, me, uci, ply(id) + 1);
    }

    /** Ход, после которого партия продолжается: пешки по очереди вперёд, без взятий. */
    private static String quiet(ChessRules rules, int ply) {
        String[] files = {"a", "b", "c", "d", "e", "f", "g", "h"};
        List<String> legal = rules.legalMoves();
        int n = ply / 2;
        String file = files[n % 8];
        boolean white = ply % 2 == 0;
        int rank = white ? 2 + n / 8 : 7 - n / 8;
        String uci = file + rank + file + (white ? rank + 1 : rank - 1);
        return legal.contains(uci) ? uci : legal.getFirst();
    }

    private ChessRules rules(UUID id) {
        return ChessRules.replay(Game.START_FEN,
                moves.findByGameIdOrderByPlyAsc(id).stream().map(GameMove::getUci).toList());
    }

    private boolean myTurn(UUID id) {
        Game g = games.findById(id).orElseThrow();
        return g.sideToMove().equals(g.colorOf(me));
    }

    private int ply(UUID id) {
        return moves.findByGameIdOrderByPlyAsc(id).size();
    }

    private boolean over(UUID id) {
        return games.findById(id).orElseThrow().isOver();
    }

    private <T extends GameEventDto> List<T> sent(UUID id, Class<T> type) {
        return mockingDetails(events).getInvocations().stream()
                .filter(i -> i.getMethod().getName().equals("publish") && i.getArgument(0).equals(id))
                .map(i -> i.<Object>getArgument(1)).filter(type::isInstance).map(type::cast).toList();
    }

    private UUID account() {
        UUID id = UUID.randomUUID();
        String name = "h_" + id.toString().substring(0, 8);
        jdbc.update("insert into users (id, username, is_guest, email, password_hash, display_name, rating, "
                + "created_at, updated_at) values (?, ?, false, ?, 'x', 'Игрок', 1200, now(), now())", id, name,
                name + "@example.com");
        return id;
    }
}
