package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.chesshuess.server.service.ChallengeService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** contract v0.10 §3: «Друзья», «Вызов друга на партию», «Чужой профиль и приватность». */
class FriendsApiTest extends IntegrationTest {

    private record Player(String token, String id, String username) {
    }

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper json;

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    ChallengeService challenges;

    // ── друзья и заявки ──

    @Test
    void requestIsAcceptedAndFriendIsRemoved() throws Exception {
        Player a = account();
        Player b = account();
        JsonNode mine = ok(act(a, b, "request"));
        assertThat(players(mine, "outgoing")).containsExactly(b.id());
        assertThat(ok(act(a, b, "request"))).isEqualTo(mine); // повтор ничего не меняет
        assertThat(players(state(b), "incoming")).containsExactly(a.id());
        assertThat(relation(a, b)).isEqualTo("outgoing");
        assertThat(relation(b, a)).isEqualTo("incoming");

        expect(act(a, b, "accept"), 409, "no_request"); // свою заявку за другого не принять
        JsonNode accepted = ok(act(b, a, "accept"));
        assertThat(players(accepted, "friends")).containsExactly(a.id());
        assertThat(accepted.path("incoming")).isEmpty();
        assertThat(accepted.path("friends").get(0).path("online").asBoolean()).isFalse();
        assertThat(accepted.path("friends").get(0).path("player").has("email")).isFalse();
        assertThat(players(state(a), "friends")).containsExactly(b.id());
        assertThat(relation(a, b)).isEqualTo("friend");
        assertThat(players(ok(act(a, b, "request")), "outgoing")).isEmpty();

        assertThat(ok(act(a, b, "remove")).path("friends")).isEmpty();
        assertThat(state(b).path("friends")).isEmpty();
        ok(act(a, b, "remove"));
    }

    /** CHE-186: друг видит монстров 4 и 20 под их номерами — в списке друзей, в профиле и в вызове. */
    @Test
    void friendSeesAvatarsAboveThree() throws Exception {
        Player a = account();
        Player b = friendOf(a);
        ok(send(a, MockMvcRequestBuilders.patch("/api/v1/me"), "{\"avatar\":4}"));
        ok(send(b, MockMvcRequestBuilders.patch("/api/v1/me"), "{\"avatar\":20}"));
        assertThat(state(a).path("friends").get(0).path("player").path("avatar").asInt()).isEqualTo(20);
        assertThat(state(b).path("friends").get(0).path("player").path("avatar").asInt()).isEqualTo(4);
        assertThat(ok(get(a, "/api/v1/players/" + b.id())).path("player").path("avatar").asInt()).isEqualTo(20);
        JsonNode challenge = ok(challenge(a, b, "w", "null"));
        assertThat(challenge.path("from").path("avatar").asInt()).isEqualTo(4);
        assertThat(challenge.path("to").path("avatar").asInt()).isEqualTo(20);
    }

    @Test
    void counterRequestMakesFriendsAtOnce() throws Exception {
        Player a = account();
        Player b = account();
        ok(act(a, b, "request"));
        JsonNode s = ok(act(b, a, "request"));
        assertThat(players(s, "friends")).containsExactly(a.id());
        assertThat(s.path("incoming")).isEmpty();
        assertThat(state(a).path("outgoing")).isEmpty();
    }

    @Test
    void simultaneousCounterRequestsMakeOneFriendship() throws Exception {
        try (ExecutorService pool = Executors.newFixedThreadPool(2)) {
            for (int i = 0; i < 5; i++) {
                Player a = account();
                Player b = account();
                List<Callable<Integer>> both = List.of(
                        () -> act(a, b, "request").andReturn().getResponse().getStatus(),
                        () -> act(b, a, "request").andReturn().getResponse().getStatus());
                for (Future<Integer> f : pool.invokeAll(both)) {
                    assertThat(f.get()).isEqualTo(200);
                }
                assertThat(players(state(a), "friends")).containsExactly(b.id());
                assertThat(state(b).path("incoming")).isEmpty();
            }
        }
    }

    @Test
    void requestIsDeclinedOrCancelledAndCanBeSentAgain() throws Exception {
        Player a = account();
        Player b = account();
        ok(act(a, b, "request"));
        assertThat(ok(act(b, a, "decline")).path("incoming")).isEmpty();
        assertThat(state(a).path("outgoing")).isEmpty();
        expect(act(b, a, "decline"), 409, "no_request");

        ok(act(a, b, "request"));
        expect(act(b, a, "cancel"), 409, "no_request");
        assertThat(ok(act(a, b, "cancel")).path("outgoing")).isEmpty();
        assertThat(state(b).path("incoming")).isEmpty();
        expect(act(b, a, "accept"), 409, "no_request");
    }

    @Test
    void onlyAccountsHaveFriends() throws Exception {
        Player a = account();
        Player guest = guest();
        expect(get(guest, "/api/v1/me/friends"), 403, "forbidden");
        expect(act(guest, a, "request"), 403, "forbidden");
        expect(get(guest, "/api/v1/players?q=abc"), 403, "forbidden");
        expect(challenge(guest, a, "w", "null"), 403, "forbidden");
        expect(act(a, guest, "request"), 404, "not_found");
        expect(act(a, a, "request"), 404, "not_found");
        expect(act(a, new Player("", UUID.randomUUID().toString(), ""), "request"), 404, "not_found");
        expect(act(a, account(), "poke"), 400, "invalid_params");
        mvc.perform(MockMvcRequestBuilders.get("/api/v1/me/friends")).andExpect(status().isUnauthorized());

        // Ссылку «добавь меня» гость открыть может, а сам профиля не имеет.
        JsonNode profile = ok(get(guest, "/api/v1/players/" + a.id()));
        assertThat(profile.path("relation").asText()).isEqualTo("none");
        assertThat(profile.path("requestsOpen").asBoolean()).isTrue();
        expect(get(a, "/api/v1/players/" + guest.id()), 404, "not_found");
    }

    @Test
    void closedRequestsAcceptOnlyAnswers() throws Exception {
        Player closed = account();
        Player b = account();
        jdbc.update("update users set friend_requests = 'nobody' where id = ?::uuid", closed.id());
        expect(act(b, closed, "request"), 409, "requests_closed");
        assertThat(ok(get(b, "/api/v1/players/" + closed.id())).path("requestsOpen").asBoolean()).isFalse();
        ok(act(closed, b, "request"));
        assertThat(players(ok(act(b, closed, "request")), "friends")).containsExactly(closed.id());
    }

    @Test
    void limitsStopRequestSpam() throws Exception {
        Player a = account();
        for (int i = 0; i < 50; i++) {
            jdbc.update("""
                    insert into users (id, email, password_hash, username, display_name, avatar, is_guest, created_at, updated_at)
                    values (?::uuid, ?, 'x', ?, 'Игрок', 1, false, now(), now())""",
                    uuid(), uuid() + "@example.com", "l_" + uuid().replace("-", "").substring(0, 14));
        }
        jdbc.update("""
                insert into friend_requests (from_id, to_id, created_at)
                select ?::uuid, id, now() from users where username like 'l\\_%' limit 50""", a.id());
        expect(act(a, account(), "request"), 409, "friend_limit");

        Player b = account();
        for (int i = 0; i < 30; i++) {
            Player target = account();
            ok(act(b, target, "request"));
            ok(act(b, target, "cancel"));
        }
        act(b, a, "request").andExpect(status().isTooManyRequests());
    }

    @Test
    void searchFindsByUsernamePrefix() throws Exception {
        String prefix = "Se_" + uuid().replace("-", "").substring(0, 8);
        Player me = account(prefix + "_me");
        Player exact = account(prefix);
        Player longer = account(prefix + "_z");
        account(prefix.replace('_', 'x') + "_no"); // подчёркивание — не маска
        for (String q : List.of(prefix, prefix.toUpperCase(), "@" + prefix.toLowerCase())) {
            JsonNode r = ok(get(me, "/api/v1/players?q=" + q));
            assertThat(cards(r)).containsExactly(exact.id(), longer.id());
        }
        ok(act(me, longer, "request"));
        JsonNode r = ok(get(me, "/api/v1/players?q=" + prefix));
        assertThat(r.path("items").get(1).path("relation").asText()).isEqualTo("outgoing");
        for (String bad : List.of("ab", "", "привет", "a%25b", "a".repeat(21))) {
            expect(get(me, "/api/v1/players?q=" + bad), 400, "invalid_params");
        }
    }

    // ── блокировка ──

    @Test
    void blockedPlayerCannotFindRequestOrChallenge() throws Exception {
        Player a = account();
        Player b = friendOf(a);
        ok(challenge(b, a, "w", "null"));
        JsonNode s = ok(act(a, b, "block"));
        assertThat(s.path("friends")).isEmpty();
        assertThat(s.path("challenges")).isEmpty();
        assertThat(s.path("blocked").get(0).path("id").asText()).isEqualTo(b.id());
        assertThat(relation(a, b)).isEqualTo("blocked");

        // Для заблокированного игрока просто нет.
        assertThat(state(b).path("friends")).isEmpty();
        assertThat(cards(ok(get(b, "/api/v1/players?q=" + a.username())))).isEmpty();
        expect(get(b, "/api/v1/players/" + a.id()), 404, "not_found");
        expect(get(b, "/api/v1/players/" + a.id() + "/games"), 404, "not_found");
        for (String action : List.of("request", "block", "remove", "accept")) {
            expect(act(b, a, action), 404, "not_found");
        }
        expect(challenge(b, a, "w", "null"), 409, "not_friends");

        expect(act(a, b, "request"), 403, "forbidden");
        assertThat(ok(act(a, b, "unblock")).path("blocked")).isEmpty();
        assertThat(relation(b, a)).isEqualTo("none"); // дружба сама не возвращается
        ok(act(b, a, "request"));
        ok(act(a, b, "block"));
        assertThat(state(a).path("incoming")).isEmpty();
    }

    // ── вызов ──

    @Test
    void acceptedChallengeStartsActiveGame() throws Exception {
        Player a = account();
        Player b = friendOf(a);
        JsonNode c = ok(challenge(a, b, "b", "{\"initialSec\":180,\"incrementSec\":2}"));
        assertThat(c.path("from").path("id").asText()).isEqualTo(a.id());
        assertThat(c.path("color").asText()).isEqualTo("b");
        assertThat(Duration.between(Instant.parse(c.path("createdAt").asText()), Instant.parse(c.path("expiresAt").asText())))
                .isEqualTo(Duration.ofMinutes(5));
        for (Player p : List.of(a, b)) {
            assertThat(state(p).path("challenges").get(0).path("id")).isEqualTo(c.path("id"));
        }
        String id = c.path("id").asText();
        expect(answer(a, id, "accept"), 403, "forbidden");
        expect(answer(a, id, "decline"), 403, "forbidden");
        expect(answer(account(), id, "accept"), 404, "not_found");

        String gameId = ok(answer(b, id, "accept")).path("gameId").asText();
        assertThat(gameId).isEqualTo(id);
        for (Player p : List.of(a, b)) {
            JsonNode g = ok(get(p, "/api/v1/games/" + gameId)).path("game");
            assertThat(g.path("status").asText()).isEqualTo("active");
            assertThat(g.path("blackId").asText()).isEqualTo(a.id());
            assertThat(g.path("whiteId").asText()).isEqualTo(b.id());
            assertThat(g.path("inviteCode").isNull()).isTrue();
            assertThat(g.path("clock").path("w").asLong()).isEqualTo(180_000);
            assertThat(g.path("clockRunningSince").isNull()).isTrue();
            assertThat(state(p).path("challenges")).isEmpty();
        }
        ok(send(b, MockMvcRequestBuilders.post("/api/v1/games/" + gameId + "/moves"), "{\"uci\":\"e2e4\",\"ply\":1}"));
        expect(answer(b, id, "accept"), 404, "not_found");

        // Правило «30 с на первый ход» действует: чёрные не ответили — отмена без поражения.
        jdbc.update("update games set deadline_at = now() - interval '1 second' where id = ?::uuid", gameId);
        send(a, MockMvcRequestBuilders.post("/api/v1/games/" + gameId + "/moves"), "{\"uci\":\"e7e5\",\"ply\":2}");
        assertThat(ok(get(a, "/api/v1/games/" + gameId)).path("game").path("status").asText()).isEqualTo("aborted");
    }

    @Test
    void doubleAcceptStartsOneGame() throws Exception {
        Player a = account();
        Player b = friendOf(a);
        String id = ok(challenge(a, b, "random", "null")).path("id").asText();
        try (ExecutorService pool = Executors.newFixedThreadPool(2)) {
            Callable<Integer> accept = () -> answer(b, id, "accept").andReturn().getResponse().getStatus();
            List<Integer> codes = new ArrayList<>();
            for (Future<Integer> f : pool.invokeAll(List.of(accept, accept))) {
                codes.add(f.get());
            }
            assertThat(codes).containsExactlyInAnyOrder(200, 404);
        }
        assertThat(jdbc.queryForObject("select count(*) from games where created_by = ?::uuid", Integer.class, a.id()))
                .isEqualTo(1);
    }

    @Test
    void challengeIsDeclinedCancelledOrExpires() throws Exception {
        Player a = account();
        Player b = friendOf(a);
        String declined = ok(challenge(a, b, "w", "null")).path("id").asText();
        assertThat(ok(answer(b, declined, "decline")).path("gameId").isNull()).isTrue();

        String cancelled = ok(challenge(a, b, "w", "null")).path("id").asText();
        expect(answer(b, cancelled, "cancel"), 403, "forbidden");
        assertThat(ok(answer(a, cancelled, "cancel")).path("gameId").isNull()).isTrue();
        expect(answer(b, cancelled, "accept"), 404, "not_found");

        String expired = ok(challenge(a, b, "w", "null")).path("id").asText();
        jdbc.update("update challenges set expires_at = now() - interval '1 second' where id = ?::uuid", expired);
        assertThat(state(b).path("challenges")).isEmpty();
        expect(answer(b, expired, "accept"), 404, "not_found");
        ok(challenge(b, a, "w", "null")); // истёкший не мешает новому
        jdbc.update("update challenges set expires_at = now() - interval '1 second' where from_id = ?::uuid", b.id());
        challenges.expireDue();
        Thread.sleep(200); // строку мог закрывать фоновый таймер
        assertThat(jdbc.queryForObject("select count(*) from challenges where from_id = ?::uuid", Integer.class, b.id()))
                .isZero();
    }

    @Test
    void onlyOneChallengePerFriend() throws Exception {
        Player a = account();
        Player b = friendOf(a);
        ok(challenge(a, b, "w", "null"));
        expect(challenge(a, b, "b", "null"), 409, "challenge_exists");
        expect(challenge(b, a, "w", "null"), 409, "challenge_exists"); // встречный: сначала ответь
        expect(challenge(a, account(), "w", "null"), 409, "not_friends");
        expect(challenge(a, friendOf(a), "w", "{\"initialSec\":42,\"incrementSec\":0}"), 400, "invalid_params");
        ok(act(b, a, "remove"));
        assertThat(state(a).path("challenges")).isEmpty();
    }

    @Test
    void startedGameCancelsOtherSentChallenges() throws Exception {
        Player a = account();
        Player b = friendOf(a);
        Player c = friendOf(a);
        String first = ok(challenge(a, b, "w", "null")).path("id").asText();
        ok(challenge(a, c, "w", "null"));
        ok(answer(b, first, "accept"));
        assertThat(state(a).path("challenges")).isEmpty();
        assertThat(state(c).path("challenges")).isEmpty();
    }

    // ── чужой профиль ──

    @Test
    void historyIsShownByPrivacySetting() throws Exception {
        Player a = account();
        Player friend = friendOf(a);
        Player stranger = account();
        String gameId = ok(answer(friend, ok(challenge(a, friend, "w", "null")).path("id").asText(), "accept"))
                .path("gameId").asText();
        ok(send(a, MockMvcRequestBuilders.post("/api/v1/games/" + gameId + "/moves"), "{\"uci\":\"e2e4\",\"ply\":1}"));
        ok(send(friend, MockMvcRequestBuilders.post("/api/v1/games/" + gameId + "/resign"), ""));
        jdbc.update("update games set invite_code = ? where id = ?::uuid", uuid().substring(0, 8), gameId);

        visible(a, friend, true);
        visible(a, stranger, false);
        visible(a, a, true);
        jdbc.update("update users set history_visibility = 'nobody' where id = ?::uuid", a.id());
        visible(a, friend, false);
        visible(a, a, true);
        jdbc.update("update users set history_visibility = 'all' where id = ?::uuid", a.id());
        visible(a, stranger, true);
        visible(a, guest(), true);
        expect(get(stranger, "/api/v1/games/" + gameId), 404, "not_found");
        expect(get(stranger, "/api/v1/players/" + a.id() + "/games?limit=0"), 400, "invalid_params");
    }

    // ── приватность и удаление аккаунта ──

    @Test
    void privacySettingsAreReadChangedAndValidated() throws Exception {
        Player a = account();
        assertThat(ok(get(a, "/api/v1/me/privacy")).toString())
                .isEqualTo("{\"history\":\"friends\",\"friendRequests\":\"all\"}");
        assertThat(ok(privacy(a, "{\"history\":\"nobody\"}")).toString())
                .isEqualTo("{\"history\":\"nobody\",\"friendRequests\":\"all\"}");
        assertThat(ok(privacy(a, "{\"friendRequests\":\"nobody\"}")).toString())
                .isEqualTo("{\"history\":\"nobody\",\"friendRequests\":\"nobody\"}");
        assertThat(ok(get(a, "/api/v1/me/privacy")).path("history").asText()).isEqualTo("nobody");

        for (String bad : List.of("{\"history\":\"foes\"}", "{\"friendRequests\":\"friends\"}",
                "{\"history\":null}", "{\"other\":1}", "[]")) {
            expect(privacy(a, bad), 400, "invalid_params");
        }
        Player guest = guest();
        expect(get(guest, "/api/v1/me/privacy"), 403, "forbidden");
        expect(privacy(guest, "{\"history\":\"all\"}"), 403, "forbidden");
        expect(delete(guest), 403, "forbidden");
    }

    @Test
    void privacySettingsWorkForOthers() throws Exception {
        Player a = account();
        Player friend = friendOf(a);
        Player stranger = account();
        ok(send(friend, MockMvcRequestBuilders.post("/api/v1/games/" + game(a, friend) + "/resign"), ""));
        visible(a, friend, true);
        visible(a, stranger, false);
        ok(privacy(a, "{\"history\":\"all\"}"));
        visible(a, stranger, true);
        ok(privacy(a, "{\"history\":\"nobody\",\"friendRequests\":\"nobody\"}"));
        visible(a, friend, false);
        assertThat(ok(get(stranger, "/api/v1/players/" + a.id())).path("requestsOpen").asBoolean()).isFalse();
        expect(act(stranger, a, "request"), 409, "requests_closed");
    }

    @Test
    void deletedAccountLeavesNothingButOpponentsGames() throws Exception {
        Player a = account();
        Player friend = friendOf(a);
        Player asks = account();
        ok(act(asks, a, "request"));
        String email = jdbc.queryForObject("select email from users where id = ?::uuid", String.class, a.id());

        // Законченная партия с просьбой о реванше, идущая партия, приглашение, партия с ИИ, вызов.
        String finished = game(a, friend);
        ok(send(friend, MockMvcRequestBuilders.post("/api/v1/games/" + finished + "/resign"), ""));
        ok(send(friend, MockMvcRequestBuilders.post("/api/v1/games/" + finished + "/rematch"),
                "{\"action\":\"offer\"}"));
        String active = game(a, friend);
        String waiting = ok(send(a, MockMvcRequestBuilders.post("/api/v1/games"),
                "{\"mode\":\"online\",\"color\":\"w\"}")).path("id").asText();
        String ai = uuid();
        ok(send(a, MockMvcRequestBuilders.put("/api/v1/games/" + ai), """
                {"aiLevel":1,"color":"w","timeControl":null,"moves":["f2f3","e7e5","g2g4","d8h4"],
                 "result":"0-1","endReason":"checkmate","finishedAt":"%s"}""".formatted(java.time.Instant.now())));
        ok(challenge(friend, a, "w", "null"));

        delete(a).andExpect(status().isNoContent());

        // Токен больше не действует, войти нельзя, почта свободна.
        get(a, "/api/v1/me").andExpect(status().isUnauthorized());
        expect(mvc.perform(MockMvcRequestBuilders.post("/api/v1/auth/login").header("X-Real-IP", "del-" + a.id())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"%s\",\"password\":\"secret123\"}".formatted(email))), 401, "invalid_credentials");
        assertThat(account(email.substring(0, email.indexOf('@'))).id()).isNotEqualTo(a.id());
        assertThat(jdbc.queryForObject("""
                select count(*) from users where id = ?::uuid and email is null and password_hash is null
                  and google_sub is null and is_guest and display_name = 'Удалённый игрок'""", Integer.class, a.id()))
                .isOne();
        assertThat(jdbc.queryForObject("select count(*) from refresh_tokens where user_id = ?::uuid", Integer.class,
                a.id())).isZero();

        // Друзья, заявки и вызовы исчезли, страницы нет.
        assertThat(players(state(friend), "friends")).isEmpty();
        assertThat(state(friend).path("challenges")).isEmpty();
        assertThat(players(state(asks), "outgoing")).isEmpty();
        expect(get(friend, "/api/v1/players/" + a.id()), 404, "not_found");
        expect(act(friend, a, "request"), 404, "not_found");
        assertThat(cards(ok(get(friend, "/api/v1/players?q=" + a.username())))).doesNotContain(a.id());

        // Партии остались у соперника без имени, идущая считается сданной, реванш закрыт.
        JsonNode mine = ok(get(friend, "/api/v1/me/games")).path("items");
        assertThat(mine).hasSize(2);
        for (JsonNode g : mine) {
            assertThat(g.path("white").path("displayName").asText()).isEqualTo("Удалённый игрок");
            assertThat(g.path("white").path("isGuest").asBoolean()).isTrue();
            assertThat(g.path("rematchDeclined").asBoolean()).isTrue();
            assertThat(g.path("rematchOfferBy").isNull()).isTrue();
        }
        JsonNode resigned = ok(get(friend, "/api/v1/games/" + active)).path("game");
        assertThat(resigned.path("result").asText()).isEqualTo("0-1");
        assertThat(resigned.path("endReason").asText()).isEqualTo("resign");
        assertThat(jdbc.queryForObject("select status from games where id = ?::uuid", String.class, waiting))
                .isEqualTo("aborted");
        assertThat(jdbc.queryForObject("select count(*) from games where id = ?::uuid", Integer.class, ai)).isZero();
    }

    /** Идущая партия по вызову: a — белые, ход сделан. */
    private String game(Player a, Player b) throws Exception {
        String id = ok(answer(b, ok(challenge(a, b, "w", "null")).path("id").asText(), "accept"))
                .path("gameId").asText();
        ok(send(a, MockMvcRequestBuilders.post("/api/v1/games/" + id + "/moves"), "{\"uci\":\"e2e4\",\"ply\":1}"));
        return id;
    }

    private ResultActions privacy(Player p, String body) throws Exception {
        return send(p, MockMvcRequestBuilders.patch("/api/v1/me/privacy"), body);
    }

    private ResultActions delete(Player p) throws Exception {
        return send(p, MockMvcRequestBuilders.delete("/api/v1/me"), "");
    }

    private void visible(Player owner, Player viewer, boolean yes) throws Exception {
        String url = "/api/v1/players/" + owner.id();
        String raw = get(viewer, url).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(raw).doesNotContain("@example.com");
        JsonNode profile = json.readTree(raw);
        if (!yes) {
            assertThat(profile.path("stats").isNull()).isTrue();
            expect(get(viewer, url + "/games"), 403, "forbidden");
            return;
        }
        assertThat(profile.path("stats").path("online").path("wins").asInt()).isEqualTo(1);
        JsonNode game = ok(get(viewer, url + "/games?result=win")).path("items").get(0);
        assertThat(game.path("inviteCode").isNull()).isTrue();
        assertThat(game.path("pgn").asText()).startsWith("1. e4");
    }

    // ── помощники ──

    private Player friendOf(Player a) throws Exception {
        Player b = account();
        ok(act(a, b, "request"));
        ok(act(b, a, "accept"));
        return b;
    }

    private ResultActions act(Player p, Player other, String action) throws Exception {
        return send(p, MockMvcRequestBuilders.post("/api/v1/me/friends/" + other.id()), "{\"action\":\"" + action + "\"}");
    }

    private ResultActions challenge(Player p, Player other, String color, String tc) throws Exception {
        return send(p, MockMvcRequestBuilders.post("/api/v1/me/challenges"),
                "{\"playerId\":\"%s\",\"color\":\"%s\",\"timeControl\":%s}".formatted(other.id(), color, tc));
    }

    private ResultActions answer(Player p, String id, String action) throws Exception {
        return send(p, MockMvcRequestBuilders.post("/api/v1/me/challenges/" + id), "{\"action\":\"" + action + "\"}");
    }

    private JsonNode state(Player p) throws Exception {
        return ok(get(p, "/api/v1/me/friends"));
    }

    private String relation(Player me, Player other) throws Exception {
        return ok(get(me, "/api/v1/players/" + other.id())).path("relation").asText();
    }

    private static List<String> players(JsonNode state, String list) {
        List<String> out = new ArrayList<>();
        state.path(list).forEach(x -> out.add(x.path("player").path("id").asText()));
        return out;
    }

    private static List<String> cards(JsonNode page) {
        return players(page, "items");
    }

    private JsonNode ok(ResultActions r) throws Exception {
        var result = r.andReturn();
        String body = result.getResponse().getContentAsString();
        assertThat(result.getResponse().getStatus()).as("%s: %s", result.getRequest().getRequestURI(), body)
                .isEqualTo(200);
        return json.readTree(body);
    }

    private static void expect(ResultActions r, int http, String code) throws Exception {
        r.andExpect(status().is(http)).andExpect(jsonPath("$.error.code").value(code));
    }

    private static String uuid() {
        return UUID.randomUUID().toString();
    }

    private Player account() throws Exception {
        return account("f_" + uuid().replace("-", "").substring(0, 12));
    }

    private Player account(String name) throws Exception {
        return player(mvc.perform(MockMvcRequestBuilders.post("/api/v1/auth/register")
                .header("X-Real-IP", "friends-" + name)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"%s@example.com\",\"password\":\"secret123\",\"username\":\"%s\"}"
                        .formatted(name, name))));
    }

    private Player guest() throws Exception {
        return player(mvc.perform(MockMvcRequestBuilders.post("/api/v1/auth/guest")));
    }

    private Player player(ResultActions r) throws Exception {
        JsonNode t = ok(r);
        return new Player(t.path("accessToken").asText(), t.path("profile").path("id").asText(),
                t.path("profile").path("username").asText());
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
}
