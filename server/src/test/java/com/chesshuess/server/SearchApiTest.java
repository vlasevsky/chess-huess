package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.mockingDetails;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.chesshuess.server.api.dto.PlayerEventDto;
import com.chesshuess.server.service.Matchmaker;
import com.chesshuess.server.service.OnlinePlayers;
import com.chesshuess.server.service.PlayerEvents;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** contract §3 «Рейтинговая игра»: поиск, подбор живого соперника. Время и подбор двигает тест. */
@Import(ClockApiTest.FakeClockConfig.class)
@TestPropertySource(properties = {"app.clock.timer-enabled=false", "app.rated.enabled=true",
        "app.rated.ai.enabled=false",
        ClockApiTest.NO_CHALLENGE_TIMER})
class SearchApiTest extends IntegrationTest {

    static final String BLITZ = "{\"timeControl\":{\"initialSec\":300,\"incrementSec\":0}}";
    static final String RAPID = "{\"timeControl\":{\"initialSec\":600,\"incrementSec\":0}}";

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper json;

    @Autowired
    ClockApiTest.MutableClock clock;

    @Autowired
    Matchmaker matchmaker;

    @Autowired
    JdbcTemplate jdbc;

    @MockitoSpyBean
    OnlinePlayers online;

    @MockitoSpyBean
    PlayerEvents events;

    record Player(String token, UUID id) {
    }

    @BeforeEach
    void emptyQueue() {
        jdbc.update("delete from match_searches");
        doReturn(true).when(online).isSubscribed(any());
    }

    @Test
    void twoPlayersMeetAtOnceAndBothTabsSeeTheGame() throws Exception {
        Player a = account(1200);
        Player b = account(1290);
        Instant started = clock.instant();
        search(a, BLITZ).andExpect(status().isOk())
                .andExpect(jsonPath("$.search.timeControl.initialSec").value(300))
                .andExpect(jsonPath("$.gameId").isEmpty());
        matchmaker.run();
        // Вторая вкладка: тот же поиск, даже если выбрала другое время.
        clock.advance(Duration.ofSeconds(3));
        JsonNode second = body(search(a, RAPID)).path("search");
        assertThat(second.path("timeControl").path("initialSec").asInt()).isEqualTo(300);
        assertThat(Instant.parse(second.path("startedAt").asText())).isEqualTo(started);
        assertThat(eventsOf(a)).containsExactly("search_changed");

        search(b, BLITZ);
        matchmaker.run();
        JsonNode state = body(get(a, "/api/v1/me/search"));
        assertThat(state.path("search").isNull()).isTrue();
        String gameId = state.path("gameId").asText();
        get(b, "/api/v1/me/search").andExpect(jsonPath("$.gameId").value(gameId));
        JsonNode g = body(get(a, "/api/v1/games/" + gameId)).path("game");
        assertThat(g.path("rated").asBoolean()).isTrue();
        assertThat(g.path("status").asText()).isEqualTo("active");
        assertThat(g.path("inviteCode").isNull()).isTrue();
        assertThat(g.path("clockRunningSince").isNull()).isTrue();
        assertThat(g.path("clock").path("w").asLong()).isEqualTo(300_000);
        assertThat(eventsOf(a)).containsExactly("search_changed", "match_found");
        assertThat(eventsOf(b)).containsExactly("search_changed", "match_found");

        // Пока партия идёт, новый поиск не начинается; отмена безопасна и показывает партию.
        search(a, BLITZ).andExpect(jsonPath("$.search").isEmpty()).andExpect(jsonPath("$.gameId").value(gameId));
        cancel(a).andExpect(status().isOk()).andExpect(jsonPath("$.gameId").value(gameId));
        post(a, "/api/v1/games/" + gameId + "/resign", "").andExpect(status().isOk());
        search(a, BLITZ).andExpect(jsonPath("$.gameId").isEmpty()).andExpect(jsonPath("$.search").isNotEmpty());
        cancel(a);
        assertThat(outcomes(a)).containsExactly("human", "cancelled");
        assertThat(outcomes(b)).containsExactly("human");
    }

    @Test
    void windowGrowsEveryFiveSecondsUpToThreeHundred() throws Exception {
        Player a = account(1200);
        Player b = account(1340);
        Player far = account(1501);
        search(a, BLITZ);
        search(far, BLITZ);
        search(b, RAPID); // другая очередь
        matchmaker.run();
        assertThat(playing(a)).isFalse();
        cancel(b).andExpect(jsonPath("$.search").isEmpty());
        clock.advance(Duration.ofMillis(9_999)); // окно 125
        search(b, BLITZ);
        jdbc.update("delete from match_searches where player_id = ?", far.id());
        matchmaker.run();
        assertThat(playing(a)).isFalse();
        clock.advance(Duration.ofMillis(1)); // окно 150 у того, кто ждёт дольше
        matchmaker.run();
        assertThat(playing(a)).isTrue();
        assertThat(playing(b)).isTrue();

        // Дальше 300 не сводим, сколько ни жди.
        Player low = account(1200);
        search(low, BLITZ);
        search(far, BLITZ);
        clock.advance(Duration.ofMinutes(5));
        matchmaker.run();
        assertThat(playing(low)).isFalse();
        jdbc.update("update users set rating = 1500 where id = ?", far.id());
        matchmaker.run();
        assertThat(playing(low)).isTrue();
    }

    @Test
    void closestRatingWinsAndBlockedPlayersNeverMeet() throws Exception {
        Player a = account(1200);
        Player near = account(1210);
        Player further = account(1260);
        jdbc.update("insert into blocks (blocker_id, blocked_id, created_at) values (?, ?, now())", near.id(), a.id());
        search(a, BLITZ);
        clock.advance(Duration.ofMillis(1)); // первым соперника выбирает тот, кто ждёт дольше
        search(near, BLITZ);
        matchmaker.run();
        assertThat(playing(a)).isFalse();
        search(further, BLITZ);
        Player nearest = account(1205);
        search(nearest, BLITZ);
        matchmaker.run();
        assertThat(opponent(a)).isEqualTo(nearest.id());
        assertThat(opponent(near)).isEqualTo(further.id());
    }

    @Test
    void whiteGoesToWhoeverPlayedItLess() throws Exception {
        Player a = account(1200);
        Player b = account(1200);
        String previousWhite = null;
        for (int i = 0; i < 4; i++) {
            search(a, BLITZ);
            search(b, BLITZ);
            matchmaker.run();
            String id = body(get(a, "/api/v1/me/search")).path("gameId").asText();
            String white = body(get(a, "/api/v1/games/" + id)).path("game").path("whiteId").asText();
            if (i % 2 == 1) { // после нечётной партии у одного перевес белых
                assertThat(white).isNotEqualTo(previousWhite);
            }
            previousWhite = white;
            post(a, "/api/v1/games/" + id + "/resign", "").andExpect(status().isOk());
            jdbc.update("update users set rating = 1200 where id in (?, ?)", a.id(), b.id());
        }
    }

    @Test
    void searchEndsWhenPlayerLeavesOrStartsAnotherGame() throws Exception {
        Player gone = account(1200);
        search(gone, BLITZ);
        matchmaker.run();
        doReturn(false).when(online).isSubscribed(eq(gone.id()));
        clock.advance(Duration.ofMillis(14_999));
        // Пока его нет, соперника ему не дают, но место в очереди сохраняется.
        Player waiting = account(1200);
        search(waiting, BLITZ);
        matchmaker.run();
        assertThat(playing(waiting)).isFalse();
        cancel(waiting);
        get(gone, "/api/v1/me/search").andExpect(jsonPath("$.search").isNotEmpty());
        clock.advance(Duration.ofMillis(1));
        matchmaker.run();
        get(gone, "/api/v1/me/search").andExpect(jsonPath("$.search").isEmpty());
        assertThat(eventsOf(gone)).containsExactly("search_changed", "search_changed");

        // Соперник принял приглашение: поиск снят у обоих.
        Player a = account(1200);
        Player b = account(2000);
        search(a, BLITZ);
        search(b, BLITZ);
        JsonNode g = body(post(a, "/api/v1/games", "{\"mode\":\"online\",\"color\":\"w\"}"));
        get(a, "/api/v1/me/search").andExpect(jsonPath("$.search").isNotEmpty());
        post(b, "/api/v1/games/" + g.path("id").asText() + "/join",
                "{\"inviteCode\":\"" + g.path("inviteCode").asText() + "\"}").andExpect(status().isOk());
        for (Player p : List.of(a, b)) {
            get(p, "/api/v1/me/search").andExpect(jsonPath("$.search").isEmpty())
                    .andExpect(jsonPath("$.gameId").isEmpty()); // партия не рейтинговая
        }

        Player deleted = account(1200);
        search(deleted, BLITZ);
        mvc.perform(auth(MockMvcRequestBuilders.delete("/api/v1/me"), deleted)).andExpect(status().isNoContent());
        assertThat(jdbc.queryForObject("select count(*) from match_searches where player_id = ?", Integer.class,
                deleted.id())).isZero();
        assertThat(outcomes(gone)).containsExactly("left");
        assertThat(outcomes(a)).containsExactly("other_game");
        assertThat(outcomes(deleted)).as("история поисков удалена с аккаунтом").isEmpty();
    }

    /** Много игроков начинают, отменяют и сводятся разом: никто не попадает в две партии. */
    @Test
    void nobodyGetsTwoGames() throws Exception {
        List<Player> players = new ArrayList<>();
        for (int i = 0; i < 12; i++) {
            players.add(account(1200 + i));
        }
        List<CompletableFuture<Void>> work = new ArrayList<>();
        for (Player p : players) {
            for (int tab = 0; tab < 2; tab++) {
                work.add(CompletableFuture.runAsync(() -> quietly(() -> search(p, BLITZ).andExpect(status().isOk()))));
            }
        }
        for (int i = 0; i < 4; i++) {
            work.add(CompletableFuture.runAsync(matchmaker::run));
        }
        work.add(CompletableFuture.runAsync(() -> quietly(() -> cancel(players.getFirst()).andExpect(status().isOk()))));
        CompletableFuture.allOf(work.toArray(CompletableFuture[]::new)).get();
        search(players.getFirst(), BLITZ);
        matchmaker.run();
        for (Player p : players) {
            assertThat(jdbc.queryForObject("select count(*) from games where rated and (white_id = ? or black_id = ?)",
                    Integer.class, p.id(), p.id())).isEqualTo(1);
        }
        assertThat(jdbc.queryForObject("select count(*) from match_searches", Integer.class)).isZero();
    }

    @Test
    void onlyAccountsAndOnlyRatedTimeControls() throws Exception {
        Player a = account(1200);
        for (String bad : List.of("{}", "{\"timeControl\":null}",
                "{\"timeControl\":{\"initialSec\":60,\"incrementSec\":1}}")) {
            search(a, bad).andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error.code").value("invalid_params"));
        }
        JsonNode t = body(mvc.perform(MockMvcRequestBuilders.post("/api/v1/auth/guest")));
        Player guest = new Player(t.path("accessToken").asText(), UUID.fromString(t.path("profile").path("id").asText()));
        for (ResultActions r : List.of(search(guest, BLITZ), cancel(guest), get(guest, "/api/v1/me/search"))) {
            r.andExpect(status().isForbidden()).andExpect(jsonPath("$.error.code").value("forbidden"));
        }
        mvc.perform(MockMvcRequestBuilders.get("/api/v1/me/search")).andExpect(status().isUnauthorized());
        mvc.perform(MockMvcRequestBuilders.get("/api/v1/config")).andExpect(status().isOk())
                .andExpect(jsonPath("$.rated").value(true))
                .andExpect(jsonPath("$.searchWindow.start").value(100))
                .andExpect(jsonPath("$.searchWindow.step").value(25))
                .andExpect(jsonPath("$.searchWindow.everyMs").value(5_000))
                .andExpect(jsonPath("$.searchWindow.max").value(300));
    }

    // ── помощники ──

    interface Call {
        void run() throws Exception;
    }

    private static void quietly(Call c) {
        try {
            c.run();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private List<String> outcomes(Player p) {
        return jdbc.queryForList("select outcome from search_log where player_id = ? order by id", String.class, p.id());
    }

    private boolean playing(Player p) throws Exception {
        return !body(get(p, "/api/v1/me/search")).path("gameId").isNull();
    }

    private UUID opponent(Player p) throws Exception {
        String id = body(get(p, "/api/v1/me/search")).path("gameId").asText();
        JsonNode g = body(get(p, "/api/v1/games/" + id)).path("game");
        String white = g.path("whiteId").asText();
        return UUID.fromString(white.equals(p.id().toString()) ? g.path("blackId").asText() : white);
    }

    private List<String> eventsOf(Player p) {
        return mockingDetails(events).getInvocations().stream()
                .filter(i -> i.getMethod().getName().equals("publish"))
                .filter(i -> i.getArgument(0).equals(p.id()))
                .map(i -> ((PlayerEventDto) i.getArgument(1)).type()).toList();
    }

    private Player account(int rating) throws Exception {
        String name = "s_" + UUID.randomUUID().toString().substring(0, 8);
        JsonNode t = body(mvc.perform(MockMvcRequestBuilders.post("/api/v1/auth/register")
                .header("X-Real-IP", name)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"%s@example.com\",\"password\":\"secret123\",\"username\":\"%s\"}"
                        .formatted(name, name))));
        UUID id = UUID.fromString(t.path("profile").path("id").asText());
        jdbc.update("update users set rating = ? where id = ?", rating, id);
        return new Player(t.path("accessToken").asText(), id);
    }

    private ResultActions search(Player p, String body) throws Exception {
        return post(p, "/api/v1/me/search", body);
    }

    private ResultActions cancel(Player p) throws Exception {
        return mvc.perform(auth(MockMvcRequestBuilders.delete("/api/v1/me/search"), p));
    }

    private ResultActions post(Player p, String url, String body) throws Exception {
        MockHttpServletRequestBuilder req = auth(MockMvcRequestBuilders.post(url), p);
        return mvc.perform(body.isEmpty() ? req : req.contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private ResultActions get(Player p, String url) throws Exception {
        return mvc.perform(auth(MockMvcRequestBuilders.get(url), p));
    }

    private static MockHttpServletRequestBuilder auth(MockHttpServletRequestBuilder r, Player p) {
        return r.header("Authorization", "Bearer " + p.token());
    }

    private JsonNode body(ResultActions r) throws Exception {
        return json.readTree(r.andReturn().getResponse().getContentAsString());
    }
}
