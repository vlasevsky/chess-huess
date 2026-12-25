package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;


import static org.hamcrest.Matchers.matchesPattern;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Collections;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.RepeatedTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

class GameApiTest extends IntegrationTest {

    static final String SERVER_NOW = "\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z";

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper json;

    record Player(String token, String id) {
    }

    record Online(String id, String code, Player white, Player black) {
    }

    @Test
    void createInviteJoinAndPlayToCheckmate() throws Exception {
        Player creator = guest();
        Player friend = guest();

        JsonNode g = body(post(creator, "/api/v1/games", "{\"mode\":\"online\",\"color\":\"b\"}")
                .andExpect(status().isOk()));
        String id = g.path("id").asText();
        String code = g.path("inviteCode").asText();
        assertThat(g.path("status").asText()).isEqualTo("waiting");
        assertThat(code).matches("[a-z0-9]{8}");
        assertThat(g.path("blackId").asText()).isEqualTo(creator.id());
        assertThat(g.path("whiteId").isNull()).isTrue();
        assertThat(g.path("white").isNull()).isTrue();
        assertThat(g.path("black").path("username").asText()).startsWith("guest_");
        assertThat(g.path("drawOfferBy").isNull()).isTrue();
        assertThat(g.path("currentFen").asText()).startsWith("rnbqkbnr/pppppppp");

        // Чужой не видит партию, но видит превью по коду.
        get(friend, "/api/v1/games/" + id).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("not_found"));
        get(friend, "/api/v1/games/" + id + "/invite?code=wrongcod").andExpect(status().isNotFound());
        get(friend, "/api/v1/games/" + id + "/invite?code=" + code).andExpect(status().isOk())
                .andExpect(jsonPath("$.gameId").value(id))
                .andExpect(jsonPath("$.status").value("waiting"))
                .andExpect(jsonPath("$.creatorColor").value("b"))
                .andExpect(jsonPath("$.creator.id").value(creator.id()))
                .andExpect(jsonPath("$.timeControl").isEmpty());

        // Ход до входа соперника.
        post(creator, "/api/v1/games/" + id + "/moves", move("e7e5", 1))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.error.code").value("not_your_turn"));

        post(friend, "/api/v1/games/" + id + "/join", "{\"inviteCode\":\"wrongcod\"}")
                .andExpect(status().isNotFound());
        post(friend, "/api/v1/games/" + id + "/join", "{\"inviteCode\":\"" + code + "\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("active"))
                .andExpect(jsonPath("$.whiteId").value(friend.id()))
                .andExpect(jsonPath("$.white.isGuest").value(true));
        // Повторный вход участника — без изменений; третий — already_full.
        post(friend, "/api/v1/games/" + id + "/join", "{\"inviteCode\":\"" + code + "\"}")
                .andExpect(status().isOk());
        post(guest(), "/api/v1/games/" + id + "/join", "{\"inviteCode\":\"" + code + "\"}")
                .andExpect(status().isConflict()).andExpect(jsonPath("$.error.code").value("already_full"));

        // Ошибки хода.
        post(creator, "/api/v1/games/" + id + "/moves", move("e7e5", 1))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.error.code").value("not_your_turn"));
        post(friend, "/api/v1/games/" + id + "/moves", move("e2e5", 1))
                .andExpect(status().isUnprocessableEntity()).andExpect(jsonPath("$.error.code").value("illegal_move"));
        post(friend, "/api/v1/games/" + id + "/moves", move("f2f3", 2))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.error.code").value("stale_ply"));

        // Детский мат наоборот: 1. f3 e5 2. g4 Qh4#
        Player white = friend;
        Player black = creator;
        JsonNode r = body(post(white, "/api/v1/games/" + id + "/moves", move("f2f3", 1)).andExpect(status().isOk()));
        assertThat(r.path("move").path("san").asText()).isEqualTo("f3");
        assertThat(r.path("move").path("ply").asInt()).isEqualTo(1);
        assertThat(r.path("move").path("clockMs").isNull()).isTrue();
        post(black, "/api/v1/games/" + id + "/moves", move("e7e5", 2)).andExpect(status().isOk());
        post(white, "/api/v1/games/" + id + "/moves", move("g2g4", 3)).andExpect(status().isOk());
        r = body(post(black, "/api/v1/games/" + id + "/moves", move("d8h4", 4)).andExpect(status().isOk()));
        assertThat(r.path("move").path("san").asText()).isEqualTo("Qh4#");
        assertThat(r.path("game").path("status").asText()).isEqualTo("finished");
        assertThat(r.path("game").path("result").asText()).isEqualTo("0-1");
        assertThat(r.path("game").path("endReason").asText()).isEqualTo("checkmate");
        assertThat(r.path("game").path("pgn").asText()).isEqualTo("1. f3 e5 2. g4 Qh4#");

        post(white, "/api/v1/games/" + id + "/moves", move("a2a3", 5))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.error.code").value("game_over"));
        post(white, "/api/v1/games/" + id + "/resign", "")
                .andExpect(status().isConflict()).andExpect(jsonPath("$.error.code").value("game_over"));

        JsonNode full = body(get(black, "/api/v1/games/" + id).andExpect(status().isOk()));
        assertThat(full.path("moves")).hasSize(4);
        assertThat(full.path("moves").get(3).path("uci").asText()).isEqualTo("d8h4");
        assertThat(full.path("game").path("currentFen").asText())
                .isEqualTo(full.path("moves").get(3).path("fenAfter").asText());
    }

    /** CHE-265: двойное нажатие «Принять вызов», две вкладки, повтор после обрыва и повторный вход. */
    @Test
    void repeatedJoinKeepsOneGame() throws Exception {
        Player creator = guest();
        Player friend = guest();
        JsonNode g = body(post(creator, "/api/v1/games", "{\"mode\":\"online\",\"color\":\"w\"}").andExpect(status().isOk()));
        String id = g.path("id").asText();
        String path = "/api/v1/games/" + id + "/join";
        String join = "{\"inviteCode\":\"" + g.path("inviteCode").asText() + "\"}";
        try (ExecutorService pool = Executors.newFixedThreadPool(4)) {
            Callable<JsonNode> press = () -> body(post(friend, path, join).andExpect(status().isOk()));
            for (Future<JsonNode> f : pool.invokeAll(Collections.nCopies(4, press))) {
                assertThat(f.get().path("id").asText()).isEqualTo(id);
                assertThat(f.get().path("status").asText()).isEqualTo("active");
                assertThat(f.get().path("blackId").asText()).isEqualTo(friend.id());
            }
        }

        // Ответ потерялся, белые уже сходили: повтор отдаёт ту же партию и ход не сбрасывает.
        JsonNode moved = body(post(creator, "/api/v1/games/" + id + "/moves", move("e2e4", 1)).andExpect(status().isOk()));
        assertThat(body(post(friend, path, join).andExpect(status().isOk())).path("currentFen"))
                .isEqualTo(moved.path("game").path("currentFen"));
        assertThat(body(post(creator, path, join).andExpect(status().isOk())).path("whiteId").asText()).isEqualTo(creator.id());
        post(guest(), path, join).andExpect(status().isConflict()).andExpect(jsonPath("$.error.code").value("already_full"));
    }

    /** CHE-288: занятая ссылка чужому не открывает партию и не говорит, идёт она или чем кончилась. */
    @Test
    void takenInviteTellsStrangerNothingAboutTheGame() throws Exception {
        Online g = online();
        Player stranger = guest();
        String invite = "/api/v1/games/" + g.id() + "/invite?code=" + g.code();
        String before = get(stranger, invite).andExpect(jsonPath("$.status").value("active"))
                .andExpect(jsonPath("$.closeReason").isEmpty()).andReturn().getResponse().getContentAsString();
        assertThat(before).doesNotContain(g.black().id());
        get(stranger, "/api/v1/games/" + g.id()).andExpect(status().isNotFound());

        post(g.white(), "/api/v1/games/" + g.id() + "/resign", "").andExpect(status().isOk());
        assertThat(get(stranger, invite).andReturn().getResponse().getContentAsString()).isEqualTo(before);
        // Участник возвращается в ту же партию, его повторный вход ничего не меняет.
        for (Player p : new Player[] {g.white(), g.black()}) {
            get(p, "/api/v1/games/" + g.id()).andExpect(jsonPath("$.game.status").value("finished"));
            post(p, "/api/v1/games/" + g.id() + "/join", "{\"inviteCode\":\"" + g.code() + "\"}")
                    .andExpect(status().isOk()).andExpect(jsonPath("$.id").value(g.id()))
                    .andExpect(jsonPath("$.status").value("finished"));
        }
    }

    /** CHE-288: создатель отменяет, а друг в тот же миг принимает: срабатывает одно, второму — точная причина. */
    @RepeatedTest(10)
    void cancelAndJoinAtOnce() throws Exception {
        Player creator = guest();
        Player friend = guest();
        JsonNode g = body(post(creator, "/api/v1/games", "{\"mode\":\"online\",\"color\":\"w\"}"));
        String url = "/api/v1/games/" + g.path("id").asText();
        String code = g.path("inviteCode").asText();
        String join = "{\"inviteCode\":\"" + code + "\"}";
        CyclicBarrier start = new CyclicBarrier(2);
        int cancelled;
        int joined;
        try (ExecutorService pool = Executors.newFixedThreadPool(2)) {
            Future<Integer> a = pool.submit(() -> {
                start.await();
                return post(creator, url + "/abort", "").andReturn().getResponse().getStatus();
            });
            Future<Integer> b = pool.submit(() -> {
                start.await();
                return post(friend, url + "/join", join).andReturn().getResponse().getStatus();
            });
            cancelled = a.get();
            joined = b.get();
        }
        if (joined == 200) {
            assertThat(cancelled).isEqualTo(403);
            for (Player p : new Player[] {creator, friend}) {
                get(p, url).andExpect(jsonPath("$.game.status").value("active"))
                        .andExpect(jsonPath("$.game.blackId").value(friend.id()));
            }
        } else {
            assertThat(cancelled).isEqualTo(200);
            assertThat(joined).isEqualTo(409);
            get(friend, url).andExpect(status().isNotFound());
            get(friend, url + "/invite?code=" + code).andExpect(jsonPath("$.status").value("aborted"))
                    .andExpect(jsonPath("$.closeReason").value("cancelled"));
        }
    }

    @Test
    void promotionNeedsPiece() throws Exception {
        Online g = online();
        // Белая пешка быстро не дойдёт; проверяем формат: превращение без фигуры на не-превращении нелегально.
        post(g.white(), "/api/v1/games/" + g.id() + "/moves", move("e2e4q", 1))
                .andExpect(status().isUnprocessableEntity());
        post(g.white(), "/api/v1/games/" + g.id() + "/moves", "{\"uci\":\"e2e4\"}")
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error.code").value("invalid_params"));
    }

    @Test
    void resign() throws Exception {
        Online g = online();
        post(g.black(), "/api/v1/games/" + g.id() + "/resign", "").andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("finished"))
                .andExpect(jsonPath("$.result").value("1-0"))
                .andExpect(jsonPath("$.endReason").value("resign"));
    }

    @Test
    void drawOfferDeclineAcceptAndMoveClearsOffer() throws Exception {
        Online g = online();
        String draw = "/api/v1/games/" + g.id() + "/draw";
        post(g.white(), draw, "{\"action\":\"accept\"}")
                .andExpect(status().isConflict()).andExpect(jsonPath("$.error.code").value("no_offer"));
        post(g.white(), draw, "{\"action\":\"offer\"}").andExpect(jsonPath("$.drawOfferBy").value("w"));
        post(g.white(), draw, "{\"action\":\"accept\"}").andExpect(jsonPath("$.error.code").value("no_offer"));
        post(g.black(), draw, "{\"action\":\"decline\"}").andExpect(status().isOk())
                .andExpect(jsonPath("$.drawOfferBy").isEmpty());

        post(g.white(), draw, "{\"action\":\"offer\"}").andExpect(status().isOk());
        post(g.white(), "/api/v1/games/" + g.id() + "/moves", move("e2e4", 1))
                .andExpect(jsonPath("$.game.drawOfferBy").isEmpty());
        post(g.black(), draw, "{\"action\":\"accept\"}").andExpect(jsonPath("$.error.code").value("no_offer"));

        post(g.black(), draw, "{\"action\":\"offer\"}").andExpect(status().isOk());
        post(g.white(), draw, "{\"action\":\"accept\"}").andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("finished"))
                .andExpect(jsonPath("$.result").value("1/2-1/2"))
                .andExpect(jsonPath("$.endReason").value("agreement"));
    }

    @Test
    void abortOnlyByCreatorWhileWaiting() throws Exception {
        Player creator = guest();
        JsonNode g = body(post(creator, "/api/v1/games", "{\"mode\":\"online\"}").andExpect(status().isOk()));
        String id = g.path("id").asText();
        assertThat(g.path("whiteId").asText() + g.path("blackId").asText()).contains(creator.id());
        post(guest(), "/api/v1/games/" + id + "/abort", "").andExpect(status().isNotFound());
        post(creator, "/api/v1/games/" + id + "/abort", "").andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("aborted"));
        post(creator, "/api/v1/games/" + id + "/abort", "").andExpect(status().isForbidden());
        post(guest(), "/api/v1/games/" + id + "/join", "{\"inviteCode\":\"" + g.path("inviteCode").asText() + "\"}")
                .andExpect(jsonPath("$.error.code").value("already_full"));
    }

    @Test
    void createValidation() throws Exception {
        Player p = guest();
        post(p, "/api/v1/games", "{\"mode\":\"online\",\"timeControl\":{\"initialSec\":300,\"incrementSec\":2}}")
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error.code").value("invalid_params"));
        // contract §1: только пресеты 1+1, 3+2, 5+0, 10+0; у vs_ai и local часы идут на клиенте.
        post(p, "/api/v1/games", "{\"mode\":\"online\",\"timeControl\":{\"initialSec\":180,\"incrementSec\":2}}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.timeControl.initialSec").value(180))
                .andExpect(jsonPath("$.timeControl.incrementSec").value(2))
                .andExpect(jsonPath("$.clock").isEmpty())
                .andExpect(jsonPath("$.clockRunningSince").isEmpty());
        post(p, "/api/v1/games", "{\"mode\":\"vs_ai\",\"aiLevel\":2,\"timeControl\":{\"initialSec\":300,\"incrementSec\":0}}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.timeControl.initialSec").value(300))
                .andExpect(jsonPath("$.clock").isEmpty());
        post(p, "/api/v1/games", "{\"mode\":\"local\",\"timeControl\":{\"initialSec\":60,\"incrementSec\":0}}")
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error.code").value("invalid_params"));
        post(p, "/api/v1/games", "{\"mode\":\"local\",\"timeControl\":{\"initialSec\":60,\"incrementSec\":1}}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.timeControl.initialSec").value(60))
                .andExpect(jsonPath("$.clock").isEmpty());
        post(p, "/api/v1/games", "{\"mode\":\"chess960\"}").andExpect(status().isBadRequest());
        post(p, "/api/v1/games", "{\"mode\":\"vs_ai\"}").andExpect(status().isBadRequest());
        post(p, "/api/v1/games", "{\"mode\":\"vs_ai\",\"aiLevel\":3,\"color\":\"w\"}").andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("active"))
                .andExpect(jsonPath("$.aiLevel").value(3))
                .andExpect(jsonPath("$.inviteCode").isEmpty());
        mvc.perform(MockMvcRequestBuilders.post("/api/v1/games")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"mode\":\"online\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string("X-Server-Now", matchesPattern(SERVER_NOW)));
    }

    // ── помощники ──

    private Online online() throws Exception {
        Player w = guest();
        Player b = guest();
        JsonNode g = body(post(w, "/api/v1/games", "{\"mode\":\"online\",\"color\":\"w\"}").andExpect(status().isOk()));
        String id = g.path("id").asText();
        String code = g.path("inviteCode").asText();
        post(b, "/api/v1/games/" + id + "/join", "{\"inviteCode\":\"" + code + "\"}").andExpect(status().isOk());
        return new Online(id, code, w, b);
    }

    private Player guest() throws Exception {
        JsonNode t = body(mvc.perform(
                MockMvcRequestBuilders.post("/api/v1/auth/guest")));
        return new Player(t.path("accessToken").asText(), t.path("profile").path("id").asText());
    }

    private static String move(String uci, int ply) {
        return "{\"uci\":\"%s\",\"ply\":%d}".formatted(uci, ply);
    }

    private ResultActions post(Player p, String url, String body) throws Exception {
        var req = MockMvcRequestBuilders.post(url)
                .header("Authorization", "Bearer " + p.token());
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
