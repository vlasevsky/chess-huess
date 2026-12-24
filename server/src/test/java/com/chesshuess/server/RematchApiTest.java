package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mockingDetails;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.chesshuess.server.api.dto.GameEventDto;
import com.chesshuess.server.domain.Game;
import com.chesshuess.server.service.GameClockSweeper;
import com.chesshuess.server.service.GameEvents;
import com.chesshuess.server.service.GameService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/**
 * contract §3 «Реванш», §4: все переходы и ошибки POST /games/{id}/rematch, новая партия
 * (цвета, timeControl, часы), «30 с на первый ход» в ней, события в топик старой партии.
 * Контекст тот же, что у {@link ClockApiTest}: время двигает тест, фоновый таймер выключен.
 */
@Import(ClockApiTest.FakeClockConfig.class)
@TestPropertySource(properties = {"app.clock.timer-enabled=false", ClockApiTest.NO_CHALLENGE_TIMER})
class RematchApiTest extends IntegrationTest {

    static final String START_FEN = Game.START_FEN;

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper json;

    @Autowired
    ClockApiTest.MutableClock clock;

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

    record Online(String id, Player white, Player black) {
        String rematch() {
            return "/api/v1/games/" + id + "/rematch";
        }
    }

    @Test
    void offerCancelOfferAcceptCreatesGameWithSwappedColors() throws Exception {
        Online g = online("{\"initialSec\":180,\"incrementSec\":2}");
        // Пока партия идёт — реванша нет.
        rematch(g.white(), g, "offer").andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("game_not_finished"));
        move(g.white(), g.id(), "e2e4", 1);
        move(g.black(), g.id(), "e7e5", 2);
        post(g.black(), "/api/v1/games/" + g.id() + "/resign", "").andExpect(status().isOk())
                .andExpect(jsonPath("$.rematchOfferBy").isEmpty())
                .andExpect(jsonPath("$.rematchDeclined").value(false))
                .andExpect(jsonPath("$.rematchGameId").isEmpty());

        // Нет предложения: отвечать и отзывать нечего.
        for (String action : List.of("accept", "decline", "cancel")) {
            rematch(g.white(), g, action).andExpect(status().isConflict())
                    .andExpect(jsonPath("$.error.code").value("no_offer"));
        }

        clock.advance(Duration.ofSeconds(1));
        Instant offeredAt = clock.instant();
        assertThat(updatedAt(rematch(g.white(), g, "offer").andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("finished"))
                .andExpect(jsonPath("$.rematchOfferBy").value("w")))).isEqualTo(offeredAt);
        // Повторное offer того же — без изменений и без нового события.
        clock.advance(Duration.ofSeconds(1));
        assertThat(updatedAt(rematch(g.white(), g, "offer").andExpect(status().isOk())
                .andExpect(jsonPath("$.rematchOfferBy").value("w")))).isEqualTo(offeredAt);
        // accept/decline — только соперник предложившего, cancel — только предложивший.
        rematch(g.white(), g, "accept").andExpect(jsonPath("$.error.code").value("no_offer"));
        rematch(g.white(), g, "decline").andExpect(jsonPath("$.error.code").value("no_offer"));
        rematch(g.black(), g, "cancel").andExpect(jsonPath("$.error.code").value("no_offer"));

        // Отзыв, потом снова можно предложить.
        rematch(g.white(), g, "cancel").andExpect(status().isOk())
                .andExpect(jsonPath("$.rematchOfferBy").isEmpty())
                .andExpect(jsonPath("$.rematchDeclined").value(false));
        rematch(g.white(), g, "offer").andExpect(jsonPath("$.rematchOfferBy").value("w"));

        clock.advance(Duration.ofSeconds(3));
        Instant acceptedAt = clock.instant();
        JsonNode old = body(rematch(g.black(), g, "accept").andExpect(status().isOk()));
        assertThat(old.path("id").asText()).isEqualTo(g.id());
        assertThat(old.path("status").asText()).isEqualTo("finished");
        assertThat(old.path("result").asText()).isEqualTo("1-0");
        assertThat(old.path("rematchOfferBy").isNull()).isTrue();
        assertThat(old.path("rematchDeclined").asBoolean()).isFalse();
        String nextId = old.path("rematchGameId").asText();
        assertThat(nextId).isNotEmpty().isNotEqualTo(g.id());

        // Новая партия: online, сразу active, цвета поменяны, тот же timeControl, часы полные и стоят.
        for (Player p : List.of(g.white(), g.black())) {
            JsonNode next = body(get(p, "/api/v1/games/" + nextId).andExpect(status().isOk()));
            JsonNode n = next.path("game");
            assertThat(n.path("mode").asText()).isEqualTo("online");
            assertThat(n.path("status").asText()).isEqualTo("active");
            assertThat(n.path("whiteId").asText()).isEqualTo(g.black().id());
            assertThat(n.path("blackId").asText()).isEqualTo(g.white().id());
            assertThat(n.path("white").path("id").asText()).isEqualTo(g.black().id());
            assertThat(n.path("black").path("id").asText()).isEqualTo(g.white().id());
            assertThat(n.path("timeControl").path("initialSec").asInt()).isEqualTo(180);
            assertThat(n.path("timeControl").path("incrementSec").asInt()).isEqualTo(2);
            assertThat(n.path("inviteCode").isNull()).isTrue();
            assertThat(n.path("initialFen").asText()).isEqualTo(START_FEN);
            assertThat(n.path("currentFen").asText()).isEqualTo(START_FEN);
            assertThat(n.path("pgn").asText()).isEmpty();
            assertThat(n.path("result").asText()).isEqualTo("*");
            assertThat(n.path("endReason").isNull()).isTrue();
            assertThat(n.path("drawOfferBy").isNull()).isTrue();
            assertThat(n.path("rematchOfferBy").isNull()).isTrue();
            assertThat(n.path("rematchDeclined").asBoolean()).isFalse();
            assertThat(n.path("rematchGameId").isNull()).isTrue();
            assertThat(n.path("clock").path("w").asLong()).isEqualTo(180_000);
            assertThat(n.path("clock").path("b").asLong()).isEqualTo(180_000);
            assertThat(n.path("clockRunningSince").isNull()).isTrue();
            assertThat(Instant.parse(n.path("createdAt").asText())).isEqualTo(acceptedAt);
            assertThat(next.path("moves")).isEmpty();
        }
        // Старая партия по GET тоже несёт rematchGameId.
        get(g.white(), "/api/v1/games/" + g.id()).andExpect(jsonPath("$.game.rematchGameId").value(nextId));

        // После создания: offer/accept любого — без изменений, decline/cancel — no_offer.
        clock.advance(Duration.ofSeconds(1));
        for (Player p : List.of(g.white(), g.black())) {
            for (String action : List.of("offer", "accept")) {
                assertThat(updatedAt(rematch(p, g, action).andExpect(status().isOk())
                        .andExpect(jsonPath("$.rematchGameId").value(nextId))
                        .andExpect(jsonPath("$.rematchOfferBy").isEmpty()))).isEqualTo(acceptedAt);
            }
            for (String action : List.of("decline", "cancel")) {
                rematch(p, g, action).andExpect(jsonPath("$.error.code").value("no_offer"));
            }
        }
        assertThat(gamesBetween(g.black(), g.white())).isEqualTo(1);

        // В новой партии ходит бывший чёрный — белыми.
        move(g.white(), nextId, "e2e4", 1).andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("not_your_turn"));
        move(g.black(), nextId, "e2e4", 1).andExpect(status().isOk());

        // События — в топик старой партии, by — цвет в ней.
        assertThat(rematchEvents(g.id())).containsExactly(
                new GameEventDto.RematchOffer("w"),
                new GameEventDto.RematchCancelled("w"),
                new GameEventDto.RematchOffer("w"),
                new GameEventDto.Rematch(UUID.fromString(nextId)));
        assertThat(rematchEvents(nextId)).isEmpty();
    }

    @Test
    void counterOfferIsAgreementAndUntimedGameStaysUntimed() throws Exception {
        Online g = finished(null);
        rematch(g.black(), g, "offer").andExpect(jsonPath("$.rematchOfferBy").value("b"));
        JsonNode old = body(rematch(g.white(), g, "offer").andExpect(status().isOk()));
        assertThat(old.path("rematchOfferBy").isNull()).isTrue();
        String nextId = old.path("rematchGameId").asText();
        assertThat(nextId).isNotEmpty();

        JsonNode n = body(get(g.white(), "/api/v1/games/" + nextId)).path("game");
        assertThat(n.path("status").asText()).isEqualTo("active");
        assertThat(n.path("timeControl").isNull()).isTrue();
        assertThat(n.path("clock").isNull()).isTrue();
        assertThat(n.path("clockRunningSince").isNull()).isTrue();
        assertThat(n.path("whiteId").asText()).isEqualTo(g.black().id());
        assertThat(rematchEvents(g.id())).containsExactly(
                new GameEventDto.RematchOffer("b"),
                new GameEventDto.Rematch(UUID.fromString(nextId)));
    }

    @Test
    void declineIsFinalForThisGame() throws Exception {
        Online g = finished("{\"initialSec\":60,\"incrementSec\":1}");
        rematch(g.black(), g, "offer").andExpect(status().isOk());
        rematch(g.black(), g, "decline").andExpect(jsonPath("$.error.code").value("no_offer"));
        rematch(g.white(), g, "decline").andExpect(status().isOk())
                .andExpect(jsonPath("$.rematchOfferBy").isEmpty())
                .andExpect(jsonPath("$.rematchDeclined").value(true))
                .andExpect(jsonPath("$.rematchGameId").isEmpty());

        // Больше никто не предложит; отвечать и отзывать нечего.
        for (Player p : List.of(g.white(), g.black())) {
            rematch(p, g, "offer").andExpect(status().isConflict())
                    .andExpect(jsonPath("$.error.code").value("rematch_declined"));
            for (String action : List.of("accept", "decline", "cancel")) {
                rematch(p, g, action).andExpect(jsonPath("$.error.code").value("no_offer"));
            }
        }
        get(g.black(), "/api/v1/games/" + g.id()).andExpect(jsonPath("$.game.rematchDeclined").value(true));
        assertThat(gamesBetween(g.black(), g.white())).isZero();
        assertThat(rematchEvents(g.id())).containsExactly(
                new GameEventDto.RematchOffer("b"),
                new GameEventDto.RematchDeclined("w"));
    }

    @Test
    void waitingActiveAndAbortedGamesAreNotFinished() throws Exception {
        Player creator = guest();
        JsonNode w = body(post(creator, "/api/v1/games", "{\"mode\":\"online\",\"color\":\"w\"}"));
        String waitingId = w.path("id").asText();
        post(creator, "/api/v1/games/" + waitingId + "/rematch", "{\"action\":\"offer\"}")
                .andExpect(status().isConflict()).andExpect(jsonPath("$.error.code").value("game_not_finished"));
        post(creator, "/api/v1/games/" + waitingId + "/abort", "").andExpect(status().isOk());
        post(creator, "/api/v1/games/" + waitingId + "/rematch", "{\"action\":\"offer\"}")
                .andExpect(status().isConflict()).andExpect(jsonPath("$.error.code").value("game_not_finished"));

        // Партия, отменённая по «30 с на первый ход», тоже не переигрывается.
        Online g = online("{\"initialSec\":300,\"incrementSec\":0}");
        clock.advance(Game.FIRST_MOVE_TIMEOUT);
        rematch(g.black(), g, "offer").andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("game_not_finished"));
        get(g.black(), "/api/v1/games/" + g.id()).andExpect(jsonPath("$.game.status").value("aborted"));
    }

    @Test
    void finishedByFlagOnRequestAllowsRematch() throws Exception {
        // Часы истекли, но таймер ещё не успел: запрос сам доводит партию до finished.
        Online g = online("{\"initialSec\":60,\"incrementSec\":1}");
        move(g.white(), g.id(), "e2e4", 1);
        move(g.black(), g.id(), "e7e5", 2);
        clock.advance(Duration.ofSeconds(61)); // 60 с + прибавка за первый ход
        rematch(g.black(), g, "offer").andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("finished"))
                .andExpect(jsonPath("$.endReason").value("timeout"))
                .andExpect(jsonPath("$.rematchOfferBy").value("b"));
    }

    @Test
    void onlyParticipantsOfOnlineGames() throws Exception {
        Online g = finished(null);
        Player stranger = guest();
        rematch(stranger, g, "offer").andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("not_found"));
        post(g.white(), "/api/v1/games/" + UUID.randomUUID() + "/rematch", "{\"action\":\"offer\"}")
                .andExpect(status().isNotFound());
        rematch(g.white(), g, "again").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("invalid_params"));
        post(g.white(), g.rematch(), "{}").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("invalid_params"));

        // vs_ai и local: эндпоинт forbidden, поля реванша null/false.
        Player p = guest();
        for (String create : List.of("{\"mode\":\"vs_ai\",\"aiLevel\":2,\"color\":\"w\"}", "{\"mode\":\"local\"}")) {
            JsonNode game = body(post(p, "/api/v1/games", create).andExpect(status().isOk()));
            assertThat(game.path("rematchOfferBy").isNull()).isTrue();
            assertThat(game.path("rematchDeclined").asBoolean()).isFalse();
            assertThat(game.path("rematchGameId").isNull()).isTrue();
            post(p, "/api/v1/games/" + game.path("id").asText() + "/rematch", "{\"action\":\"offer\"}")
                    .andExpect(status().isForbidden()).andExpect(jsonPath("$.error.code").value("forbidden"));
        }
    }

    /** CHE-183: реванш партии без лимита тоже без лимита, срока на первый ход в нём нет. */
    @Test
    void untimedRematchWaitsForTheFirstMove() throws Exception {
        Online g = finished(null);
        rematch(g.white(), g, "offer");
        String nextId = body(rematch(g.black(), g, "accept")).path("rematchGameId").asText();
        clock.advance(Duration.ofHours(1));
        sweeper.sweep();
        get(g.white(), "/api/v1/games/" + nextId).andExpect(jsonPath("$.game.status").value("active"));
    }

    @Test
    void rematchGameIsAbortedIfNobodyMovesIn30Seconds() throws Exception {
        Online g = finished("{\"initialSec\":300,\"incrementSec\":0}");
        rematch(g.white(), g, "offer");
        String nextId = body(rematch(g.black(), g, "accept")).path("rematchGameId").asText();

        clock.advance(Game.FIRST_MOVE_TIMEOUT.minusMillis(1));
        sweeper.sweep();
        get(g.white(), "/api/v1/games/" + nextId).andExpect(jsonPath("$.game.status").value("active"));

        clock.advance(Duration.ofMillis(1));
        sweeper.sweep();
        get(g.white(), "/api/v1/games/" + nextId)
                .andExpect(jsonPath("$.game.status").value("aborted"))
                .andExpect(jsonPath("$.game.result").value("*"))
                .andExpect(jsonPath("$.game.endReason").isEmpty())
                .andExpect(jsonPath("$.game.clock.w").value(300_000))
                .andExpect(jsonPath("$.game.clockRunningSince").isEmpty());
        // Без поражения, отменённую не переиграть; старая партия не тронута.
        post(g.white(), "/api/v1/games/" + nextId + "/rematch", "{\"action\":\"offer\"}")
                .andExpect(jsonPath("$.error.code").value("game_not_finished"));
        get(g.black(), "/api/v1/games/" + g.id())
                .andExpect(jsonPath("$.game.status").value("finished"))
                .andExpect(jsonPath("$.game.rematchGameId").value(nextId));
    }

    @Test
    void simultaneousOffersCreateOneGame() throws Exception {
        Online g = finished(null);
        UUID id = UUID.fromString(g.id());
        CountDownLatch start = new CountDownLatch(1);
        List<CompletableFuture<Void>> calls = List.of(g.white(), g.black()).stream()
                .map(p -> CompletableFuture.runAsync(() -> {
                    try {
                        start.await();
                    } catch (InterruptedException e) {
                        Thread.currentThread().interrupt();
                    }
                    service.rematch(id, UUID.fromString(p.id()), "offer");
                }))
                .toList();
        start.countDown();
        for (CompletableFuture<Void> c : calls) {
            c.get();
        }
        JsonNode old = body(get(g.white(), "/api/v1/games/" + g.id())).path("game");
        assertThat(old.path("rematchGameId").isNull()).isFalse();
        assertThat(old.path("rematchOfferBy").isNull()).isTrue();
        assertThat(gamesBetween(g.black(), g.white())).isEqualTo(1);
    }

    @Test
    void openApiHasRematchEndpointAndFields() throws Exception {
        JsonNode doc = body(mvc.perform(MockMvcRequestBuilders.get("/v3/api-docs")).andExpect(status().isOk()));
        assertThat(doc.path("paths").path("/api/v1/games/{id}/rematch").has("post")).isTrue();
        JsonNode game = doc.path("components").path("schemas").path("GameDto").path("properties");
        assertThat(game.has("rematchOfferBy")).isTrue();
        assertThat(game.has("rematchDeclined")).isTrue();
        assertThat(game.has("rematchGameId")).isTrue();
    }

    // ── помощники ──

    /** Сколько партий, где {@code white} играет белыми против {@code black}. */
    private int gamesBetween(Player white, Player black) {
        Integer n = jdbc.queryForObject("select count(*) from games where white_id = ? and black_id = ?",
                Integer.class, UUID.fromString(white.id()), UUID.fromString(black.id()));
        return n == null ? 0 : n;
    }

    private List<GameEventDto> rematchEvents(String gameId) {
        return mockingDetails(events).getInvocations().stream()
                .filter(i -> i.getMethod().getName().equals("publish"))
                .filter(i -> i.getArgument(0).equals(UUID.fromString(gameId)))
                .map(i -> (GameEventDto) i.getArgument(1))
                .filter(e -> e.type().startsWith("rematch"))
                .toList();
    }

    /** Партия online, белые сдались после 1. e4 e5. */
    private Online finished(String timeControl) throws Exception {
        Online g = online(timeControl);
        move(g.white(), g.id(), "e2e4", 1);
        move(g.black(), g.id(), "e7e5", 2);
        post(g.white(), "/api/v1/games/" + g.id() + "/resign", "").andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("finished"));
        return g;
    }

    private Online online(String timeControl) throws Exception {
        Player w = guest();
        Player b = guest();
        String tc = timeControl == null ? "" : ",\"timeControl\":" + timeControl;
        JsonNode g = body(post(w, "/api/v1/games", "{\"mode\":\"online\",\"color\":\"w\"" + tc + "}")
                .andExpect(status().isOk()));
        String id = g.path("id").asText();
        post(b, "/api/v1/games/" + id + "/join", "{\"inviteCode\":\"" + g.path("inviteCode").asText() + "\"}")
                .andExpect(status().isOk());
        return new Online(id, w, b);
    }

    private ResultActions rematch(Player p, Online g, String action) throws Exception {
        return post(p, g.rematch(), "{\"action\":\"" + action + "\"}");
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

    private Instant updatedAt(ResultActions r) throws Exception {
        return Instant.parse(body(r).path("updatedAt").asText());
    }

    private JsonNode body(ResultActions r) throws Exception {
        return json.readTree(r.andReturn().getResponse().getContentAsString());
    }
}
