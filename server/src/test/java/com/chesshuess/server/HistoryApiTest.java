package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** contract v0.9 §3 «История и статистика». */
class HistoryApiTest extends IntegrationTest {

    /** Мат в два хода: выиграли чёрные. */
    private static final List<String> FOOLS_MATE = List.of("f2f3", "e7e5", "g2g4", "d8h4");
    private static final List<String> OPENING = List.of("e2e4", "e7e5", "g1f3");

    private static final String AT = "2026-12-01T10:00:00Z";

    private record Player(String token, String id) {
    }

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper json;

    @Autowired
    JdbcTemplate db;

    @Test
    void savesFinishedAiGameOnce() throws Exception {
        Player me = account();
        String id = UUID.randomUUID().toString();
        String body = game("b", FOOLS_MATE, "0-1", "checkmate", "2026-12-01T10:00:00Z", "{\"initialSec\":180,\"incrementSec\":2}");
        put(me, id, body).andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(id))
                .andExpect(jsonPath("$.mode").value("vs_ai"))
                .andExpect(jsonPath("$.status").value("finished"))
                .andExpect(jsonPath("$.aiLevel").value(3))
                .andExpect(jsonPath("$.whiteId").isEmpty())
                .andExpect(jsonPath("$.blackId").value(me.id()))
                .andExpect(jsonPath("$.timeControl.initialSec").value(180))
                .andExpect(jsonPath("$.clock").isEmpty())
                .andExpect(jsonPath("$.pgn").value("1. f3 e5 2. g4 Qh4#"))
                .andExpect(jsonPath("$.finishedAt").value("2026-12-01T10:00:00Z"));

        // Повтор — та же партия, даже если тело другое; дубля нет.
        put(me, id, game("w", OPENING, "0-1", "resign", "2026-12-02T10:00:00Z", "null")).andExpect(status().isOk())
                .andExpect(jsonPath("$.pgn").value("1. f3 e5 2. g4 Qh4#"));
        assertThat(ids(list(me, ""))).containsExactly(id);

        JsonNode full = body(get(me, "/api/v1/games/" + id).andExpect(status().isOk()));
        assertThat(full.path("moves")).hasSize(4);
        assertThat(full.path("moves").get(3).path("san").asText()).isEqualTo("Qh4#");
        assertThat(full.path("game").path("currentFen").asText())
                .isEqualTo(full.path("moves").get(3).path("fenAfter").asText());
    }

    @Test
    void rejectsIllegalMovesAndWrongResults() throws Exception {
        Player me = account();
        String at = "2026-12-01T10:00:00Z";
        expect(me, game("w", List.of("e2e5"), "1-0", "agreement", at, "null"), 422, "illegal_move");
        List<String> afterMate = new ArrayList<>(FOOLS_MATE);
        afterMate.add("a2a3");
        expect(me, game("w", afterMate, "0-1", "resign", at, "null"), 422, "illegal_move");
        // Мат на доске, а прислали победу белых или другую причину.
        expect(me, game("w", FOOLS_MATE, "1-0", "checkmate", at, "null"), 400, "invalid_params");
        expect(me, game("w", FOOLS_MATE, "0-1", "resign", at, "null"), 400, "invalid_params");
        // Мата нет, а прислали мат; ИИ не сдаётся; просрочить без часов нельзя; ничья — не победа.
        expect(me, game("w", OPENING, "1-0", "checkmate", at, "null"), 400, "invalid_params");
        expect(me, game("w", OPENING, "1-0", "resign", at, "null"), 400, "invalid_params");
        expect(me, game("w", OPENING, "1-0", "timeout", at, "null"), 400, "invalid_params");
        expect(me, game("w", OPENING, "1-0", "agreement", at, "null"), 400, "invalid_params");
        String fiveMin = "{\"initialSec\":300,\"incrementSec\":0}";
        // После Кf3 ход чёрных: просрочить могли только они.
        expect(me, game("w", OPENING, "0-1", "timeout", at, fiveMin), 400, "invalid_params");
        expect(me, game("w", OPENING, "0-1", "resign", at, "{\"initialSec\":300,\"incrementSec\":7}"), 400, "invalid_params");
        expect(me, game("w", List.of(), "0-1", "resign", at, "null"), 400, "invalid_params");
        assertThat(list(me, "").path("items")).isEmpty();

        put(me, uuid(), game("w", OPENING, "1-0", "timeout", at, fiveMin)).andExpect(status().isOk());
    }

    @Test
    void savesMoveTimesAndTakebacks() throws Exception {
        Player me = account();
        String id = uuid();
        put(me, id, withStats("[0,1234,86400000]", "2")).andExpect(status().isOk())
                .andExpect(jsonPath("$.takebacks").value(2));
        JsonNode full = body(get(me, "/api/v1/games/" + id).andExpect(status().isOk()));
        assertThat(full.path("game").path("takebacks").asInt(-1)).isEqualTo(2);
        assertThat(full.path("moves").findValuesAsText("timeMs")).containsExactly("0", "1234", "86400000");
        assertThat(full.path("moves").findValuesAsText("clockMs")).containsOnly("null");
        assertThat(list(me, "").path("items").get(0).path("takebacks").asInt(-1)).isEqualTo(2);
        assertThat(db.queryForList("select time_ms from moves where game_id = ?::uuid order by ply", Integer.class, id))
                .containsExactly(0, 1234, 86_400_000);
        assertThat(db.queryForObject("select takebacks from games where id = ?::uuid", Integer.class, id)).isEqualTo(2);

        // Повтор без новых полей (вкладка со старым вебом) сохранённого не стирает.
        put(me, id, game("w", OPENING, "0-1", "resign", AT, "null")).andExpect(status().isOk())
                .andExpect(jsonPath("$.takebacks").value(2));
        assertThat(db.queryForObject("select count(time_ms) from moves where game_id = ?::uuid", Integer.class, id))
                .isEqualTo(3);
    }

    @Test
    void oldFormatIsSavedWithUnknownTimes() throws Exception {
        Player me = account();
        for (String body : List.of(game("w", OPENING, "0-1", "resign", AT, "null"), withStats("null", "null"))) {
            String id = uuid();
            put(me, id, body).andExpect(status().isOk()).andExpect(jsonPath("$.takebacks").isEmpty());
            JsonNode moves = body(get(me, "/api/v1/games/" + id).andExpect(status().isOk())).path("moves");
            assertThat(moves).hasSize(3).allMatch(m -> m.has("timeMs") && m.path("timeMs").isNull());
        }
    }

    @Test
    void rejectsBrokenMoveTimesAndTakebacks() throws Exception {
        Player me = account();
        for (String times : List.of("[1,2]", "[1,2,3,4]", "[]", "[1,-1,3]", "[1,86400001,3]", "[1,2.5,3]",
                "[1,null,3]", "[1,\"2\",3]", "[1,99999999999,3]", "5")) {
            expect(me, withStats(times, "0"), 400, "invalid_params");
        }
        for (String takebacks : List.of("-1", "1001", "1.5", "\"1\"")) {
            expect(me, withStats("[1,2,3]", takebacks), 400, "invalid_params");
        }
        assertThat(list(me, "").path("items")).isEmpty();
        put(me, uuid(), withStats("[1,2,3]", "1000")).andExpect(status().isOk());
    }

    @Test
    void savesGameOfOnePly() throws Exception {
        Player me = account();
        String id = uuid();
        put(me, id, game("b", List.of("e2e4"), "1-0", "resign", AT, "null")).andExpect(status().isOk())
                .andExpect(jsonPath("$.pgn").value("1. e4"));
        assertThat(ids(list(me, "?mode=vs_ai&result=loss"))).containsExactly(id);
    }

    @Test
    void brokenDeviceClockIsReplacedWithServerTime() throws Exception {
        Player me = account();
        for (String at : List.of("2999-01-01T00:00:00Z", "1970-01-01T00:00:00Z")) {
            JsonNode g = body(put(me, uuid(), game("w", OPENING, "0-1", "resign", at, "null")).andExpect(status().isOk()));
            assertThat(Instant.parse(g.path("finishedAt").asText()))
                    .isBetween(Instant.now().minusSeconds(60), Instant.now().plusSeconds(1));
        }
    }

    @Test
    void guestsAndForeignIdsAreForbidden() throws Exception {
        String body = game("w", OPENING, "0-1", "resign", "2026-12-01T10:00:00Z", "null");
        expect(guest(), body, 403, "forbidden");

        Player me = account();
        Player other = account();
        String id = uuid();
        put(me, id, body).andExpect(status().isOk());
        put(other, id, body).andExpect(status().isForbidden());
        get(other, "/api/v1/games/" + id).andExpect(status().isNotFound());
        assertThat(list(other, "").path("items")).isEmpty();

        // Своей онлайн-партии так итог не подменить.
        String online = body(post(me, "/api/v1/games", "{\"mode\":\"online\"}")).path("id").asText();
        put(me, online, body).andExpect(status().isForbidden());
        mvc.perform(MockMvcRequestBuilders.get("/api/v1/me/games")).andExpect(status().isUnauthorized());
    }

    @Test
    void historyIsPagedNewestFirst() throws Exception {
        Player me = account();
        List<String> saved = new ArrayList<>();
        for (int i = 0; i < 5; i++) {
            String id = uuid();
            // Две партии с одинаковым временем: страница не должна их потерять или повторить.
            put(me, id, game("w", OPENING, "0-1", "resign", "2026-12-0" + (i / 2 + 1) + "T10:00:00Z", "null"))
                    .andExpect(status().isOk());
            saved.add(id);
        }
        List<String> seen = new ArrayList<>();
        String cursor = "";
        for (int page = 0; page < 3; page++) {
            JsonNode p = list(me, "?limit=2" + cursor);
            seen.addAll(ids(p));
            assertThat(p.path("nextCursor").isNull()).isEqualTo(page == 2);
            cursor = "&cursor=" + p.path("nextCursor").asText();
            if (page == 0) { // новая партия сверху не сдвигает следующие страницы
                put(me, uuid(), game("w", OPENING, "0-1", "resign", "2026-12-20T10:00:00Z", "null"))
                        .andExpect(status().isOk());
            }
        }
        assertThat(seen).containsExactlyInAnyOrderElementsOf(saved);
        assertThat(seen.getFirst()).isEqualTo(saved.get(4));

        for (String bad : List.of("limit=0", "limit=51", "limit=x", "cursor=%21%21", "mode=local", "result=won",
                "opponent=42")) {
            get(me, "/api/v1/me/games?" + bad).andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error.code").value("invalid_params"));
        }
    }

    @Test
    void filtersAndStatsSeparateOnlineFromAi() throws Exception {
        Player me = account();
        Player rival = guest();
        Player friend = guest();
        String won = online(me, rival, rival);
        String lost = online(me, friend, me);
        aborted(me);
        String aiWon = uuid();
        String aiDraw = uuid();
        put(me, aiWon, game("b", FOOLS_MATE, "0-1", "checkmate", "2026-12-01T10:00:00Z", "null"))
                .andExpect(status().isOk());
        put(me, aiDraw, game("w", OPENING, "1/2-1/2", "agreement", "2026-12-02T10:00:00Z", "null"))
                .andExpect(status().isOk());

        assertThat(ids(list(me, ""))).containsExactly(lost, won, aiDraw, aiWon);
        assertThat(ids(list(me, "?mode=online"))).containsExactly(lost, won);
        assertThat(ids(list(me, "?mode=vs_ai"))).containsExactly(aiDraw, aiWon);
        assertThat(ids(list(me, "?result=win"))).containsExactly(won, aiWon);
        assertThat(ids(list(me, "?result=loss"))).containsExactly(lost);
        assertThat(ids(list(me, "?result=draw&mode=vs_ai"))).containsExactly(aiDraw);
        assertThat(ids(list(me, "?opponent=" + rival.id()))).containsExactly(won);
        assertThat(ids(list(rival, "?result=loss"))).containsExactly(won);

        JsonNode stats = body(get(me, "/api/v1/me/stats").andExpect(status().isOk()));
        assertThat(stats).isEqualTo(json.readTree("""
                {"online":{"wins":1,"draws":0,"losses":1},"vsAi":{"wins":1,"draws":1,"losses":0}}"""));
        assertThat(body(get(account(), "/api/v1/me/stats"))).isEqualTo(json.readTree("""
                {"online":{"wins":0,"draws":0,"losses":0},"vsAi":{"wins":0,"draws":0,"losses":0}}"""));
    }

    @Test
    void rematchOfferDoesNotMoveGameInHistory() throws Exception {
        Player me = account();
        Player rival = guest();
        String first = online(me, rival, rival);
        String second = online(me, rival, rival);
        post(me, "/api/v1/games/" + first + "/rematch", "{\"action\":\"offer\"}").andExpect(status().isOk());
        assertThat(ids(list(me, ""))).containsExactly(second, first);
    }

    // ── помощники ──

    /** Онлайн-партия, в которой {@code loser} сдался. Белыми играет {@code a}. */
    private String online(Player a, Player b, Player loser) throws Exception {
        JsonNode g = body(post(a, "/api/v1/games", "{\"mode\":\"online\",\"color\":\"w\"}"));
        String url = "/api/v1/games/" + g.path("id").asText();
        post(b, url + "/join", "{\"inviteCode\":\"" + g.path("inviteCode").asText() + "\"}").andExpect(status().isOk());
        post(a, url + "/moves", "{\"uci\":\"e2e4\",\"ply\":1}").andExpect(status().isOk());
        post(loser, url + "/resign", "").andExpect(status().isOk());
        return g.path("id").asText();
    }

    private void aborted(Player p) throws Exception {
        String id = body(post(p, "/api/v1/games", "{\"mode\":\"online\"}")).path("id").asText();
        post(p, "/api/v1/games/" + id + "/abort", "").andExpect(status().isOk());
    }

    private String game(String color, List<String> moves, String result, String reason, String at, String tc)
            throws Exception {
        return """
                {"aiLevel":3,"color":"%s","timeControl":%s,"moves":%s,"result":"%s","endReason":"%s","finishedAt":"%s"}"""
                .formatted(color, tc, json.writeValueAsString(moves), result, reason, at);
    }

    /** Партия {@link #OPENING} со временем ходов и отменами (contract §3 «Время ходов и отмены»). */
    private String withStats(String times, String takebacks) throws Exception {
        String body = game("w", OPENING, "0-1", "resign", AT, "null");
        return body.substring(0, body.length() - 1) + ",\"moveTimesMs\":" + times + ",\"takebacks\":" + takebacks + "}";
    }

    private void expect(Player p, String body, int http, String code) throws Exception {
        put(p, uuid(), body).andExpect(status().is(http)).andExpect(jsonPath("$.error.code").value(code));
    }

    private JsonNode list(Player p, String query) throws Exception {
        return body(get(p, "/api/v1/me/games" + query).andExpect(status().isOk()));
    }

    private static List<String> ids(JsonNode page) {
        List<String> out = new ArrayList<>();
        page.path("items").forEach(g -> out.add(g.path("id").asText()));
        return out;
    }

    private static String uuid() {
        return UUID.randomUUID().toString();
    }

    private Player account() throws Exception {
        String name = "h_" + uuid().replace("-", "").substring(0, 12);
        return player(mvc.perform(MockMvcRequestBuilders.post("/api/v1/auth/register")
                .with(r -> {
                    r.setRemoteAddr("history-" + name);
                    return r;
                })
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"%s@example.com\",\"password\":\"secret123\",\"username\":\"%s\"}"
                        .formatted(name, name))));
    }

    private Player guest() throws Exception {
        return player(mvc.perform(MockMvcRequestBuilders.post("/api/v1/auth/guest")));
    }

    private Player player(ResultActions r) throws Exception {
        JsonNode t = body(r.andExpect(status().isOk()));
        return new Player(t.path("accessToken").asText(), t.path("profile").path("id").asText());
    }

    private ResultActions put(Player p, String id, String body) throws Exception {
        return send(p, MockMvcRequestBuilders.put("/api/v1/games/" + id), body);
    }

    private ResultActions post(Player p, String url, String body) throws Exception {
        return send(p, MockMvcRequestBuilders.post(url), body);
    }

    private ResultActions get(Player p, String url) throws Exception {
        return send(p, MockMvcRequestBuilders.get(url), "");
    }

    private ResultActions send(Player p, MockHttpServletRequestBuilder req, String body) throws Exception {
        req.header("Authorization", "Bearer " + p.token());
        if (!body.isEmpty()) {
            req.contentType(MediaType.APPLICATION_JSON).content(body);
        }
        return mvc.perform(req);
    }

    private JsonNode body(ResultActions r) throws Exception {
        return json.readTree(r.andReturn().getResponse().getContentAsString());
    }
}
