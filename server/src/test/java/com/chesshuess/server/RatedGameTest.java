package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mockingDetails;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.chesshuess.server.api.dto.GameEventDto;
import com.chesshuess.server.domain.Game;
import com.chesshuess.server.repository.GameRepository;
import com.chesshuess.server.service.AccountService;
import com.chesshuess.server.service.GameClockSweeper;
import com.chesshuess.server.service.GameEvents;
import com.chesshuess.server.service.GameService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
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

/** contract §3 «Рейтинговая игра»: как конец партии меняет рейтинг. Время двигает тест. */
@Import(ClockApiTest.FakeClockConfig.class)
@TestPropertySource(properties = {"app.clock.timer-enabled=false", "app.rated.enabled=true",
        "app.rated.ai.enabled=false",
        ClockApiTest.NO_CHALLENGE_TIMER})
class RatedGameTest extends IntegrationTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper json;

    @Autowired
    ClockApiTest.MutableClock clock;

    @Autowired
    GameClockSweeper sweeper;

    @Autowired
    GameRepository games;

    @Autowired
    GameService service;

    @Autowired
    AccountService accounts;

    @Autowired
    JdbcTemplate jdbc;

    @MockitoSpyBean
    GameEvents events;

    record Player(String token, UUID id) {
    }

    record Rated(String id, Player white, Player black) {
    }

    @Test
    void checkmateRatesBothSidesOnceAndTellsEverybody() throws Exception {
        Rated g = rated();
        assertThat(game(g).path("rated").asBoolean()).isTrue();
        assertThat(game(g).path("ratingChange").isNull()).isTrue();
        play(g, "f2f3", "e7e5", "g2g4");
        JsonNode over = body(move(g.black(), g.id(), "d8h4", 4).andExpect(status().isOk())).path("game");
        assertThat(over.path("endReason").asText()).isEqualTo("checkmate");
        assertChange(over, -1);
        assertThat(over.path("ratingChange")).isEqualTo(game(g).path("ratingChange"));
        // Плашка несёт уже новый рейтинг, калибровка идёт.
        assertThat(over.path("black").path("rating").asInt()).isEqualTo(rating(g.black()));
        assertThat(over.path("black").path("ratingProvisional").asBoolean()).isTrue();
        // Ответ на законченную партию ничего не пересчитывает.
        post(g.white(), "/api/v1/games/" + g.id() + "/resign", "").andExpect(status().isConflict());
        sweeper.sweep();
        assertThat(ratedGames(g.white())).isEqualTo(1);
        assertThat(ratedGames(g.black())).isEqualTo(1);

        List<GameEventDto> sent = mockingDetails(events).getInvocations().stream()
                .filter(i -> i.getMethod().getName().equals("publish"))
                .filter(i -> i.getArgument(0).equals(UUID.fromString(g.id())))
                .map(i -> (GameEventDto) i.getArgument(1)).toList();
        GameEventDto.MoveEvent last = (GameEventDto.MoveEvent) sent.get(sent.size() - 2);
        assertThat(last.game().ratingChange().b().after()).isEqualTo(rating(g.black()));
        assertThat(((GameEventDto.GameOver) sent.getLast()).game().ratingChange()).isNotNull();
    }

    @Test
    void resignFlagAndDrawAreRated() throws Exception {
        Rated resigned = rated();
        play(resigned, "e2e4", "e7e5");
        post(resigned.black(), "/api/v1/games/" + resigned.id() + "/resign", "").andExpect(status().isOk());
        assertChange(game(resigned), 1);

        Rated flagged = rated();
        play(flagged, "e2e4", "e7e5");
        clock.advance(Duration.ofSeconds(301));
        sweeper.sweep();
        assertThat(game(flagged).path("endReason").asText()).isEqualTo("timeout");
        assertChange(game(flagged), -1);

        Rated drawn = rated();
        play(drawn, "e2e4", "e7e5");
        post(drawn.white(), "/api/v1/games/" + drawn.id() + "/draw", "{\"action\":\"offer\"}");
        post(drawn.black(), "/api/v1/games/" + drawn.id() + "/draw", "{\"action\":\"accept\"}")
                .andExpect(status().isOk());
        assertChange(game(drawn), 0);
        assertThat(ratedGames(drawn.white())).isEqualTo(1);
    }

    @Test
    void abortedAndFriendlyGamesKeepRating() throws Exception {
        Rated g = rated();
        play(g, "e2e4");
        clock.advance(Game.FIRST_MOVE_TIMEOUT);
        sweeper.sweep();
        assertThat(game(g).path("status").asText()).isEqualTo("aborted");
        assertThat(game(g).path("ratingChange").isNull()).isTrue();

        Game friendly = games.save(Game.started(UUID.randomUUID(), g.white().id(), g.white().id(), g.black().id(),
                300, 0, clock.instant()));
        Rated f = new Rated(friendly.getId().toString(), g.white(), g.black());
        play(f, "e2e4", "e7e5");
        post(f.white(), "/api/v1/games/" + f.id() + "/resign", "").andExpect(status().isOk())
                .andExpect(jsonPath("$.rated").value(false))
                .andExpect(jsonPath("$.ratingChange").isEmpty());
        assertThat(rating(g.white())).isEqualTo(1200);
        assertThat(ratedGames(g.white())).isZero();
    }

    @Test
    void takebackIsForbiddenAndRematchIsRated() throws Exception {
        Rated g = rated();
        play(g, "e2e4", "e7e5");
        post(g.white(), "/api/v1/games/" + g.id() + "/takeback", "{\"action\":\"offer\"}")
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.error.code").value("forbidden"));
        post(g.white(), "/api/v1/games/" + g.id() + "/resign", "").andExpect(status().isOk());
        post(g.white(), "/api/v1/games/" + g.id() + "/rematch", "{\"action\":\"offer\"}");
        String next = body(post(g.black(), "/api/v1/games/" + g.id() + "/rematch", "{\"action\":\"accept\"}")
                .andExpect(status().isOk())).path("rematchGameId").asText();
        JsonNode n = body(get(g.white(), "/api/v1/games/" + next)).path("game");
        assertThat(n.path("rated").asBoolean()).isTrue();
        assertThat(n.path("blackId").asText()).isEqualTo(g.white().id().toString());
    }

    @Test
    void provisionalUntilTenGamesAndDeviationGrowsWhileIdle() throws Exception {
        Player w = account();
        Player b = account();
        for (int i = 0; i < 9; i++) {
            finishDrawn(w, b);
        }
        get(w, "/api/v1/me").andExpect(jsonPath("$.ratingProvisional").value(true));
        finishDrawn(w, b);
        get(w, "/api/v1/me").andExpect(jsonPath("$.ratingProvisional").value(false));

        // Одинаковые победы: после года без игры рейтинг двигается сильнее.
        Rated soon = rated(w, b);
        play(soon, "e2e4", "e7e5");
        post(b, "/api/v1/games/" + soon.id() + "/resign", "");
        int step = gain(soon);
        clock.advance(Duration.ofDays(3650));
        // Токены за это время истекли, поэтому партию заканчиваем через сервис.
        UUID late = games.save(Game.rated(w.id(), b.id(), 300, 0, clock.instant())).getId();
        service.resign(late, b.id());
        assertThat(jdbc.queryForObject("select white_rating_after - white_rating_before from games where id = ?",
                Integer.class, late)).isGreaterThan(step);
    }

    /** Два конца партии сразу у одних и тех же игроков: обе посчитаны, ничего не потеряно. */
    @Test
    void simultaneousFinishesOfTheSamePlayersAreBothCounted() throws Exception {
        Player a = account();
        Player b = account();
        for (int i = 0; i < 5; i++) {
            UUID first = games.save(Game.rated(a.id(), b.id(), 300, 0, clock.instant())).getId();
            UUID second = games.save(Game.rated(b.id(), a.id(), 300, 0, clock.instant())).getId();
            CompletableFuture.allOf(
                    CompletableFuture.runAsync(() -> service.resign(first, a.id())),
                    CompletableFuture.runAsync(() -> service.resign(second, a.id()))).get();
            int before = jdbc.queryForObject("select min(white_rating_before + black_rating_before) from games "
                    + "where id in (?, ?)", Integer.class, first, second);
            assertThat(before).isPositive();
        }
        assertThat(ratedGames(a)).isEqualTo(10);
        assertThat(ratedGames(b)).isEqualTo(10);
        // Рейтинг в профиле — итог последней посчитанной партии.
        assertThat(jdbc.queryForObject("select count(*) from games where (white_id = ? and white_rating_after = ?) "
                + "or (black_id = ? and black_rating_after = ?)", Integer.class,
                a.id(), rating(a), a.id(), rating(a))).isPositive();
    }

    @Test
    void deletedAccountLosesItsRatedGameWithItsRealRating() throws Exception {
        Player leaver = account();
        Player rival = account();
        jdbc.update("update users set rating = 1800 where id = ?", leaver.id());
        Rated g = rated(leaver, rival);
        play(g, "e2e4", "e7e5");
        accounts.delete(leaver.id());
        JsonNode over = body(get(rival, "/api/v1/games/" + g.id())).path("game");
        assertThat(over.path("endReason").asText()).isEqualTo("resign");
        assertThat(over.path("ratingChange").path("w").path("before").asInt()).isEqualTo(1800);
        assertThat(rating(rival)).isGreaterThan(1200);
        assertThat(rating(leaver)).isEqualTo(1200);
        assertThat(ratedGames(leaver)).isZero();
    }

    // ── помощники ──

    /** {@code whiteSign}: 1 — белые выиграли, 0 — ничья равных, −1 — проиграли. Начинали с 1200. */
    private void assertChange(JsonNode game, int whiteSign) {
        JsonNode w = game.path("ratingChange").path("w");
        JsonNode b = game.path("ratingChange").path("b");
        assertThat(w.path("before").asInt()).isEqualTo(1200);
        assertThat(b.path("before").asInt()).isEqualTo(1200);
        assertThat(Integer.signum(w.path("after").asInt() - 1200)).isEqualTo(whiteSign);
        assertThat(b.path("after").asInt() - 1200).isEqualTo(1200 - w.path("after").asInt());
    }

    private int gain(Rated g) throws Exception {
        JsonNode w = game(g).path("ratingChange").path("w");
        return w.path("after").asInt() - w.path("before").asInt();
    }

    private void finishDrawn(Player w, Player b) {
        UUID id = games.save(Game.rated(w.id(), b.id(), 300, 0, clock.instant())).getId();
        service.draw(id, w.id(), "offer");
        service.draw(id, b.id(), "accept");
    }

    private int rating(Player p) {
        return jdbc.queryForObject("select rating from users where id = ?", Integer.class, p.id());
    }

    private int ratedGames(Player p) {
        return jdbc.queryForObject("select rated_games from users where id = ?", Integer.class, p.id());
    }

    private Rated rated() throws Exception {
        return rated(account(), account());
    }

    private Rated rated(Player w, Player b) {
        Game g = games.save(Game.rated(w.id(), b.id(), 300, 0, clock.instant()));
        return new Rated(g.getId().toString(), w, b);
    }

    private void play(Rated g, String... ucis) throws Exception {
        for (int i = 0; i < ucis.length; i++) {
            move(i % 2 == 0 ? g.white() : g.black(), g.id(), ucis[i], i + 1).andExpect(status().isOk());
        }
    }

    private JsonNode game(Rated g) throws Exception {
        return body(get(g.white(), "/api/v1/games/" + g.id())).path("game");
    }

    private Player account() throws Exception {
        String name = "r_" + UUID.randomUUID().toString().substring(0, 8);
        JsonNode t = body(mvc.perform(MockMvcRequestBuilders.post("/api/v1/auth/register")
                .header("X-Real-IP", name)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"%s@example.com\",\"password\":\"secret123\",\"username\":\"%s\"}"
                        .formatted(name, name))));
        return new Player(t.path("accessToken").asText(), UUID.fromString(t.path("profile").path("id").asText()));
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
