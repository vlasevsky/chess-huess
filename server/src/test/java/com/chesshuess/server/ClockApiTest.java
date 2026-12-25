package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;
import static org.mockito.Mockito.mockingDetails;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.chesshuess.server.api.dto.GameEventDto;
import com.chesshuess.server.domain.Game;
import com.chesshuess.server.service.ApiException;
import com.chesshuess.server.service.GameClockSweeper;
import com.chesshuess.server.service.GameEvents;
import com.chesshuess.server.service.GameService;
import com.chesshuess.server.service.ServerTime;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/**
 * contract §3–4 «Часы»: списание и инкремент, флаг по таймеру, последний момент, 30 с, 24 ч.
 * Время двигает тест; фоновый таймер выключен (база общая с другими тестами), таймер зовём руками.
 */
@Import(ClockApiTest.FakeClockConfig.class)
@TestPropertySource(properties = {"app.clock.timer-enabled=false", ClockApiTest.NO_CHALLENGE_TIMER})
class ClockApiTest extends IntegrationTest {

    /** Часы, ушедшие вперёд, сделали бы истёкшими вызовы соседних тестов: таймер вызовов их удалил бы. */
    static final String NO_CHALLENGE_TIMER = "app.challenges.sweep-interval-ms=86400000";

    /** Часы, которые двигает тест, только вперёд. */
    static final class MutableClock extends Clock {
        private volatile Instant now = Instant.now().truncatedTo(ChronoUnit.MILLIS);

        void advance(Duration d) {
            now = now.plus(d);
        }

        void set(Instant t) {
            if (t.isBefore(now)) {
                throw new IllegalArgumentException("clock goes only forward");
            }
            now = t;
        }

        @Override
        public Instant instant() {
            return now;
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }
    }

    @TestConfiguration
    static class FakeClockConfig {
        @Bean
        @Primary
        MutableClock testClock() {
            return new MutableClock();
        }
    }

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper json;

    @Autowired
    MutableClock clock;

    @Autowired
    GameClockSweeper sweeper;

    @Autowired
    GameService service;

    @Autowired
    JdbcTemplate jdbc;

    @MockitoSpyBean
    GameEvents events;

    record Player(String token, String id) {
    }

    record Online(String id, String code, Player white, Player black) {
    }

    @Test
    void timeIsChargedOnServerWithIncrement() throws Exception {
        Online g = online("{\"initialSec\":180,\"incrementSec\":2}");
        String url = "/api/v1/games/" + g.id();
        get(g.white(), url).andExpect(status().isOk())
                .andExpect(header().string("X-Server-Now", ServerTime.format(clock.instant())))
                .andExpect(jsonPath("$.game.clock.w").value(180_000))
                .andExpect(jsonPath("$.game.clock.b").value(180_000))
                .andExpect(jsonPath("$.game.clockRunningSince").isEmpty());

        // Первые ходы не тратят время, часы стоят до первого хода чёрных.
        clock.advance(Duration.ofSeconds(5));
        JsonNode r = body(move(g.white(), g.id(), "e2e4", 1).andExpect(status().isOk()));
        assertThat(r.path("move").path("clockMs").asLong()).isEqualTo(182_000);
        assertThat(r.path("game").path("clockRunningSince").isNull()).isTrue();

        clock.advance(Duration.ofSeconds(12));
        Instant blackMoved = clock.instant();
        r = body(move(g.black(), g.id(), "e7e5", 2).andExpect(status().isOk()));
        assertThat(r.path("move").path("clockMs").asLong()).isEqualTo(182_000);
        assertThat(Instant.parse(r.path("game").path("clockRunningSince").asText())).isEqualTo(blackMoved);

        // Клиенту не доверяем: списывается время по серверу между ходами.
        clock.advance(Duration.ofMillis(7_250));
        Instant whiteMoved = clock.instant();
        r = body(move(g.white(), g.id(), "g1f3", 3).andExpect(status().isOk()));
        assertThat(r.path("move").path("clockMs").asLong()).isEqualTo(182_000 - 7_250 + 2_000);
        assertThat(r.path("game").path("clock").path("w").asLong()).isEqualTo(176_750);
        assertThat(r.path("game").path("clock").path("b").asLong()).isEqualTo(182_000);
        assertThat(Instant.parse(r.path("game").path("clockRunningSince").asText())).isEqualTo(whiteMoved);

        // Сдача останавливает часы и списывает время у стороны, чей ход.
        clock.advance(Duration.ofSeconds(3));
        post(g.black(), url + "/resign", "").andExpect(status().isOk())
                .andExpect(jsonPath("$.clock.b").value(179_000))
                .andExpect(jsonPath("$.clockRunningSince").isEmpty());

        JsonNode full = body(get(g.black(), url));
        assertThat(full.path("moves").get(2).path("clockMs").asLong()).isEqualTo(176_750);
    }

    @Test
    void flagWithoutOpponentMove() throws Exception {
        Online g = online("{\"initialSec\":60,\"incrementSec\":1}");
        playFirstMoves(g);
        Mockito.clearInvocations(events);

        // У белых 61 с (60 + инкремент первого хода). За 1 мс до конца — ещё играем.
        clock.advance(Duration.ofMillis(60_999));
        sweeper.sweep();
        get(g.white(), "/api/v1/games/" + g.id()).andExpect(jsonPath("$.game.status").value("active"));

        clock.advance(Duration.ofMillis(1));
        sweeper.sweep();
        get(g.white(), "/api/v1/games/" + g.id()).andExpect(status().isOk())
                .andExpect(jsonPath("$.game.status").value("finished"))
                .andExpect(jsonPath("$.game.result").value("0-1"))
                .andExpect(jsonPath("$.game.endReason").value("timeout"))
                .andExpect(jsonPath("$.game.clock.w").value(0))
                .andExpect(jsonPath("$.game.clock.b").value(61_000))
                .andExpect(jsonPath("$.game.clockRunningSince").isEmpty());
        assertThat(gameOverEvents(g.id())).isEqualTo(1);

        move(g.white(), g.id(), "g1f3", 3).andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("game_over"));
    }

    @Test
    void flagWhenOpponentCannotMateIsDraw() throws Exception {
        Online g = online("{\"initialSec\":300,\"incrementSec\":0}");
        playFirstMoves(g);
        // У чёрных остались король и слон, ход белых.
        jdbc.update("update games set current_fen = ? where id = ?",
                "4k3/8/8/8/8/8/2b5/4K3 w - - 0 3", UUID.fromString(g.id()));
        clock.advance(Duration.ofSeconds(300));
        sweeper.sweep();
        get(g.black(), "/api/v1/games/" + g.id())
                .andExpect(jsonPath("$.game.status").value("finished"))
                .andExpect(jsonPath("$.game.result").value("1/2-1/2"))
                .andExpect(jsonPath("$.game.endReason").value("timeout"));
    }

    @Test
    void moveInTheLastMillisecond() throws Exception {
        Online g = online("{\"initialSec\":60,\"incrementSec\":1}");
        Instant started = clock.instant();
        playFirstMoves(g);
        Instant whiteFlag = started.plusMillis(61_000);

        // Ход за 1 мс до флага принят: остаток 1 мс + инкремент.
        clock.set(whiteFlag.minusMillis(1));
        JsonNode r = body(move(g.white(), g.id(), "g1f3", 3).andExpect(status().isOk()));
        assertThat(r.path("move").path("clockMs").asLong()).isEqualTo(1_001);
        assertThat(r.path("game").path("status").asText()).isEqualTo("active");

        // Ход ровно в момент флага (остаток 0) отклонён, партия кончилась по времени.
        clock.advance(Duration.ofMillis(61_000));
        move(g.black(), g.id(), "b8c6", 4).andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("game_over"));
        JsonNode full = body(get(g.white(), "/api/v1/games/" + g.id()));
        assertThat(full.path("game").path("status").asText()).isEqualTo("finished");
        assertThat(full.path("game").path("result").asText()).isEqualTo("1-0");
        assertThat(full.path("game").path("endReason").asText()).isEqualTo("timeout");
        assertThat(full.path("game").path("clock").path("b").asLong()).isZero();
        assertThat(full.path("moves")).hasSize(3);
    }

    @Test
    void moveRacingTheServerTimerEndsGameOnce() throws Exception {
        Online g = online("{\"initialSec\":300,\"incrementSec\":0}");
        playFirstMoves(g);
        Mockito.clearInvocations(events);
        clock.advance(Duration.ofSeconds(300));

        CountDownLatch start = new CountDownLatch(1);
        CompletableFuture<Throwable> mover = CompletableFuture.supplyAsync(() -> {
            await(start);
            return catchThrowable(() -> service.move(UUID.fromString(g.id()), UUID.fromString(g.white().id()),
                    "g1f3", 3));
        });
        CompletableFuture<Void> timer = CompletableFuture.runAsync(() -> {
            await(start);
            sweeper.sweep();
        });
        start.countDown();
        timer.get();
        Throwable moveError = mover.get();

        assertThat(moveError).isInstanceOf(ApiException.class);
        assertThat(((ApiException) moveError).code()).isEqualTo("game_over");
        JsonNode full = body(get(g.white(), "/api/v1/games/" + g.id()));
        assertThat(full.path("game").path("endReason").asText()).isEqualTo("timeout");
        assertThat(full.path("moves")).hasSize(2);
        assertThat(gameOverEvents(g.id())).isEqualTo(1);
    }

    @Test
    void thirtySecondsForTheFirstMoveWithClock() throws Exception {
        // Белые не сходили за 30 с от входа.
        Online a = online("{\"initialSec\":300,\"incrementSec\":0}");
        clock.advance(Duration.ofMillis(29_999));
        sweeper.sweep();
        get(a.white(), "/api/v1/games/" + a.id()).andExpect(jsonPath("$.game.status").value("active"));
        clock.advance(Duration.ofMillis(1));
        sweeper.sweep();
        get(a.white(), "/api/v1/games/" + a.id())
                .andExpect(jsonPath("$.game.status").value("aborted"))
                .andExpect(jsonPath("$.game.result").value("*"))
                .andExpect(jsonPath("$.game.endReason").isEmpty());

        // Чёрные не ответили за 30 с от первого хода белых.
        Online b = online("{\"initialSec\":300,\"incrementSec\":0}");
        move(b.white(), b.id(), "e2e4", 1).andExpect(status().isOk());
        clock.advance(Duration.ofSeconds(30));
        move(b.black(), b.id(), "e7e5", 2).andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("game_over"));
        get(b.black(), "/api/v1/games/" + b.id())
                .andExpect(jsonPath("$.game.status").value("aborted"))
                .andExpect(jsonPath("$.game.clock.w").value(300_000))
                .andExpect(jsonPath("$.game.clockRunningSince").isEmpty());
    }

    /** CHE-183: без лимита оба думают над первым ходом дольше 30 с, партия идёт. */
    @Test
    void untimedGameWaitsForeverForEveryMove() throws Exception {
        Online g = online(null);
        Mockito.clearInvocations(events);
        clock.advance(Duration.ofSeconds(31));
        sweeper.sweep();
        get(g.black(), "/api/v1/games/" + g.id()).andExpect(jsonPath("$.game.status").value("active"));
        JsonNode r = body(move(g.white(), g.id(), "e2e4", 1).andExpect(status().isOk()));
        assertThat(r.path("move").path("clockMs").isNull()).isTrue();
        clock.advance(Duration.ofDays(3));
        sweeper.sweep();
        move(g.black(), g.id(), "e7e5", 2).andExpect(status().isOk())
                .andExpect(jsonPath("$.game.clock").isEmpty())
                .andExpect(jsonPath("$.game.clockRunningSince").isEmpty());
        clock.advance(Duration.ofDays(3));
        sweeper.sweep();
        get(g.white(), "/api/v1/games/" + g.id()).andExpect(jsonPath("$.game.status").value("active"));
        assertThat(gameOverEvents(g.id())).isZero();
    }

    /** Партия без лимита началась до обновления сервера: срок первого хода остался в БД, но не действует. */
    @Test
    void untimedGameIgnoresFirstMoveDeadlineLeftByOldServer() throws Exception {
        Online g = online(null);
        jdbc.update("update games set deadline_at = ? where id = ?",
                java.sql.Timestamp.from(clock.instant().plusSeconds(30)), UUID.fromString(g.id()));
        clock.advance(Duration.ofMinutes(10));
        sweeper.sweep();
        assertThat(service.expireIfDue(UUID.fromString(g.id()))).isFalse();
        move(g.white(), g.id(), "e2e4", 1).andExpect(status().isOk())
                .andExpect(jsonPath("$.game.status").value("active"));
        assertThat(jdbc.queryForObject("select deadline_at from games where id = ?", java.sql.Timestamp.class,
                UUID.fromString(g.id()))).isNull();
    }

    /** Ссылка «Без лимита» живёт те же 24 часа, отменить её может создатель. */
    @Test
    void untimedInviteStillExpiresAndCanBeAborted() throws Exception {
        Player creator = guest();
        Player friend = guest();
        JsonNode cancelled = body(post(creator, "/api/v1/games", "{\"mode\":\"online\",\"color\":\"w\"}"));
        post(creator, "/api/v1/games/" + cancelled.path("id").asText() + "/abort", "")
                .andExpect(jsonPath("$.status").value("aborted"));

        JsonNode g = body(post(creator, "/api/v1/games", "{\"mode\":\"online\",\"color\":\"w\"}"));
        String id = g.path("id").asText();
        clock.advance(Game.WAITING_TTL.minusMillis(1));
        sweeper.sweep();
        get(creator, "/api/v1/games/" + id).andExpect(jsonPath("$.game.status").value("waiting"));
        clock.advance(Duration.ofMillis(1));
        sweeper.sweep();
        get(creator, "/api/v1/games/" + id).andExpect(jsonPath("$.game.status").value("aborted"));
        for (JsonNode x : java.util.List.of(cancelled, g)) {
            // Отменённое приглашение не становится просроченным, сколько бы ни прошло (CHE-288).
            get(friend, "/api/v1/games/" + x.path("id").asText() + "/invite?code=" + x.path("inviteCode").asText())
                    .andExpect(jsonPath("$.status").value("aborted"))
                    .andExpect(jsonPath("$.closeReason").value(x == g ? "expired" : "cancelled"));
            post(friend, "/api/v1/games/" + x.path("id").asText() + "/join",
                    "{\"inviteCode\":\"" + x.path("inviteCode").asText() + "\"}")
                    .andExpect(status().isConflict()).andExpect(jsonPath("$.error.code").value("already_full"));
        }
    }

    @Test
    void waitingGameExpiresAfter24Hours() throws Exception {
        Player creator = guest();
        Player friend = guest();
        JsonNode g = body(post(creator, "/api/v1/games",
                "{\"mode\":\"online\",\"color\":\"w\",\"timeControl\":{\"initialSec\":300,\"incrementSec\":0}}"));
        String id = g.path("id").asText();
        String code = g.path("inviteCode").asText();
        get(friend, "/api/v1/games/" + id + "/invite?code=" + code)
                .andExpect(jsonPath("$.timeControl.initialSec").value(300))
                .andExpect(jsonPath("$.timeControl.incrementSec").value(0));
        Mockito.clearInvocations(events);

        clock.advance(Game.WAITING_TTL.minusMillis(1));
        sweeper.sweep();
        get(friend, "/api/v1/games/" + id + "/invite?code=" + code).andExpect(jsonPath("$.status").value("waiting"))
                .andExpect(jsonPath("$.closeReason").isEmpty());
        clock.advance(Duration.ofMillis(1));
        sweeper.sweep();
        get(friend, "/api/v1/games/" + id + "/invite?code=" + code).andExpect(jsonPath("$.status").value("aborted"))
                .andExpect(jsonPath("$.closeReason").value("expired"));
        get(creator, "/api/v1/games/" + id).andExpect(jsonPath("$.game.result").value("*"))
                .andExpect(jsonPath("$.game.endReason").isEmpty());
        assertThat(gameOverEvents(id)).isEqualTo(1);
        post(friend, "/api/v1/games/" + id + "/join", "{\"inviteCode\":\"" + code + "\"}")
                .andExpect(status().isConflict()).andExpect(jsonPath("$.error.code").value("already_full"));
    }

    /** Вошли, но никто не сходил: партия отменена, а для третьего место всё равно занято (CHE-288). */
    @Test
    void abortedAfterJoinStaysTakenForStrangers() throws Exception {
        Online g = online("{\"initialSec\":300,\"incrementSec\":0}");
        clock.advance(Game.FIRST_MOVE_TIMEOUT);
        sweeper.sweep();
        get(g.white(), "/api/v1/games/" + g.id()).andExpect(jsonPath("$.game.status").value("aborted"));
        get(guest(), "/api/v1/games/" + g.id() + "/invite?code=" + g.code())
                .andExpect(jsonPath("$.status").value("active"))
                .andExpect(jsonPath("$.closeReason").isEmpty());
    }

    // ── помощники ──

    private long gameOverEvents(String gameId) {
        return mockingDetails(events).getInvocations().stream()
                .filter(i -> i.getMethod().getName().equals("publish"))
                .filter(i -> i.getArgument(0).equals(UUID.fromString(gameId)))
                .filter(i -> i.getArgument(1) instanceof GameEventDto.GameOver)
                .count();
    }

    private void playFirstMoves(Online g) throws Exception {
        move(g.white(), g.id(), "e2e4", 1).andExpect(status().isOk());
        move(g.black(), g.id(), "e7e5", 2).andExpect(status().isOk());
    }

    private static void await(CountDownLatch latch) {
        try {
            latch.await();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private Online online(String timeControl) throws Exception {
        Player w = guest();
        Player b = guest();
        String tc = timeControl == null ? "" : ",\"timeControl\":" + timeControl;
        JsonNode g = body(post(w, "/api/v1/games", "{\"mode\":\"online\",\"color\":\"w\"" + tc + "}")
                .andExpect(status().isOk()));
        String id = g.path("id").asText();
        String code = g.path("inviteCode").asText();
        post(b, "/api/v1/games/" + id + "/join", "{\"inviteCode\":\"" + code + "\"}").andExpect(status().isOk());
        return new Online(id, code, w, b);
    }

    private Player guest() throws Exception {
        JsonNode t = body(mvc.perform(MockMvcRequestBuilders.post("/api/v1/auth/guest")));
        return new Player(t.path("accessToken").asText(), t.path("profile").path("id").asText());
    }

    private ResultActions move(Player p, String gameId, String uci, int ply) throws Exception {
        return post(p, "/api/v1/games/" + gameId + "/moves", "{\"uci\":\"%s\",\"ply\":%d}".formatted(uci, ply));
    }

    private ResultActions post(Player p, String url, String body) throws Exception {
        var req = MockMvcRequestBuilders.post(url).header("Authorization", "Bearer " + p.token());
        if (!body.isEmpty()) {
            req.contentType(MediaType.APPLICATION_JSON).content(body);
        }
        return mvc.perform(req);
    }

    private ResultActions get(Player p, String url) throws Exception {
        return mvc.perform(MockMvcRequestBuilders.get(url).header("Authorization", "Bearer " + p.token()));
    }

    private JsonNode body(ResultActions r) throws Exception {
        return json.readTree(r.andReturn().getResponse().getContentAsString());
    }
}
