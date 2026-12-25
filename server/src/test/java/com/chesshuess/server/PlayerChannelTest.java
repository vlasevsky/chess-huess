package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.lang.reflect.Type;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.messaging.converter.MappingJackson2MessageConverter;
import org.springframework.messaging.simp.stomp.StompFrameHandler;
import org.springframework.messaging.simp.stomp.StompHeaders;
import org.springframework.messaging.simp.stomp.StompSession;
import org.springframework.messaging.simp.stomp.StompSessionHandlerAdapter;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.socket.WebSocketHttpHeaders;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.messaging.WebSocketStompClient;
import org.testcontainers.containers.PostgreSQLContainer;

/** contract v0.10 §4 «Личный канал» и статус «в сети» (§3 «Друзья»). Отсрочка «не в сети» — 1 с вместо 5 с. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "app.presence.offline-grace=1s")
@ActiveProfiles("test")
class PlayerChannelTest {

    @ServiceConnection
    static final PostgreSQLContainer<?> POSTGRES = IntegrationTest.POSTGRES;

    @LocalServerPort
    int port;

    @Autowired
    TestRestTemplate rest;

    @Autowired
    ObjectMapper json;

    private final WebSocketStompClient stomp = new WebSocketStompClient(new StandardWebSocketClient());

    @AfterEach
    void stop() {
        stomp.stop();
    }

    private record Player(String token, String id) {
    }

    @Test
    void channelIsOnlyForItsOwner() throws Exception {
        Player a = account();
        Player b = account();
        BlockingQueue<JsonNode> own = channel(a);
        // Чужой канал и канал гостя закрываются ошибкой STOMP.
        assertThat(rejected(b, a.id())).isTrue();
        Player guest = guest();
        assertThat(rejected(guest, guest.id())).isTrue();

        // Послать событие в чужой канал с клиента нельзя.
        connect(b, new CompletableFuture<>()).send("/topic/players/" + a.id(), Map.of("type", "friends_changed"));
        assertThat(own.poll(300, TimeUnit.MILLISECONDS)).isNull();

        act(b, a, "request");
        JsonNode e = next(own, "friends_changed");
        assertThat(e.path("serverNow").asText()).isNotEmpty();
        act(a, b, "accept");
        next(own, "friends_changed");
    }

    @Test
    void onlyFriendsSeeOnlineStatus() throws Exception {
        Player a = account();
        Player friend = account();
        Player stranger = account();
        act(a, friend, "request");
        act(friend, a, "accept");
        BlockingQueue<JsonNode> seen = channel(friend);
        BlockingQueue<JsonNode> strangerSeen = channel(stranger);

        StompSession tab = connect(a, new CompletableFuture<>());
        listen(tab, a);
        JsonNode came = next(seen, "friend_online");
        assertThat(came.path("playerId").asText()).isEqualTo(a.id());
        assertThat(came.path("online").asBoolean()).isTrue();
        assertThat(onlineOf(friend)).isTrue();

        // Обновил страницу: вернулся раньше отсрочки — друзья ничего не заметили.
        tab.disconnect();
        tab = connect(a, new CompletableFuture<>());
        listen(tab, a);
        assertThat(seen.poll(1500, TimeUnit.MILLISECONDS)).isNull();
        assertThat(onlineOf(friend)).isTrue();

        // Закрыл одну вкладку из двух — всё ещё в сети; закрыл обе — ушёл.
        StompSession second = connect(a, new CompletableFuture<>());
        listen(second, a);
        tab.disconnect();
        assertThat(seen.poll(1500, TimeUnit.MILLISECONDS)).isNull();
        second.disconnect();
        assertThat(next(seen, "friend_online").path("online").asBoolean()).isFalse();
        assertThat(onlineOf(friend)).isFalse();
        assertThat(strangerSeen).isEmpty();
    }

    @Test
    void challengeEventsReachBothPlayers() throws Exception {
        Player a = account();
        Player b = account();
        act(a, b, "request");
        act(b, a, "accept");
        BlockingQueue<JsonNode> as = channel(a);
        BlockingQueue<JsonNode> bs = channel(b);
        BlockingQueue<JsonNode> secondTab = channel(b);

        String id = challenge(a, b);
        next(bs, "friends_changed");
        String gameId = answer(b, id, "accept").path("gameId").asText();
        for (BlockingQueue<JsonNode> q : java.util.List.of(as, bs, secondTab)) {
            JsonNode e = next(q, "challenge_closed");
            assertThat(e.path("challengeId").asText()).isEqualTo(id);
            assertThat(e.path("reason").asText()).isEqualTo("accepted");
            assertThat(e.path("gameId").asText()).isEqualTo(gameId);
            assertThat(e.path("playerId").asText()).isEqualTo(q == as ? b.id() : a.id());
        }

        answer(b, challenge(a, b), "decline");
        assertThat(next(as, "challenge_closed").path("reason").asText()).isEqualTo("declined");
        next(bs, "challenge_closed");
        challenge(b, a);
        act(a, b, "remove");
        assertThat(next(bs, "challenge_closed").path("reason").asText()).isEqualTo("cancelled");
    }

    @Test
    void progressAndSettingsChangesReachAllTabs() throws Exception {
        Player me = account();
        call(me, HttpMethod.GET, "/api/v1/me/progress", null);
        BlockingQueue<JsonNode> tab = channel(me);
        String bonus = "{\"opId\":\"" + UUID.randomUUID() + "\",\"action\":{\"type\":\"claim_bonus\"}}";
        call(me, HttpMethod.POST, "/api/v1/me/progress/actions", bonus);
        next(tab, "progress_changed");
        // Повтор и чтение ничего не меняют: событий нет.
        call(me, HttpMethod.POST, "/api/v1/me/progress/actions", bonus);
        call(me, HttpMethod.GET, "/api/v1/me/progress", null);
        assertThat(tab.poll(300, TimeUnit.MILLISECONDS)).isNull();
        for (int i = 0; i < 2; i++) {
            call(me, HttpMethod.PATCH, "/api/v1/me/settings", "{\"premoves\":false}");
        }
        next(tab, "settings_changed");
        assertThat(tab.poll(300, TimeUnit.MILLISECONDS)).isNull();
    }

    // ── помощники ──

    private boolean onlineOf(Player me) throws Exception {
        return call(me, HttpMethod.GET, "/api/v1/me/friends", null).path("friends").get(0).path("online").asBoolean();
    }

    private void act(Player p, Player other, String action) throws Exception {
        call(p, HttpMethod.POST, "/api/v1/me/friends/" + other.id(), "{\"action\":\"" + action + "\"}");
    }

    private String challenge(Player p, Player other) throws Exception {
        return call(p, HttpMethod.POST, "/api/v1/me/challenges",
                "{\"playerId\":\"" + other.id() + "\",\"color\":\"w\",\"timeControl\":null}").path("id").asText();
    }

    private JsonNode answer(Player p, String id, String action) throws Exception {
        return call(p, HttpMethod.POST, "/api/v1/me/challenges/" + id, "{\"action\":\"" + action + "\"}");
    }

    private BlockingQueue<JsonNode> channel(Player p) throws Exception {
        return listen(connect(p, new CompletableFuture<>()), p);
    }

    /** Подписка на личный канал; возвращается, когда сервер её уже обработал. */
    private BlockingQueue<JsonNode> listen(StompSession s, Player p) throws Exception {
        BlockingQueue<JsonNode> q = subscribe(s, p.id());
        Thread.sleep(200);
        return q;
    }

    private boolean rejected(Player p, String channelOf) throws Exception {
        CompletableFuture<Void> closed = new CompletableFuture<>();
        StompSession s = connect(p, closed);
        subscribe(s, channelOf);
        closed.get(5, TimeUnit.SECONDS);
        return !s.isConnected();
    }

    private static JsonNode next(BlockingQueue<JsonNode> q, String type) throws InterruptedException {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
        while (System.nanoTime() < deadline) {
            JsonNode e = q.poll(50, TimeUnit.MILLISECONDS);
            if (e != null && type.equals(e.path("type").asText())) {
                return e;
            }
        }
        throw new AssertionError("Нет события " + type);
    }

    private StompSession connect(Player p, CompletableFuture<Void> closed) throws Exception {
        MappingJackson2MessageConverter converter = new MappingJackson2MessageConverter();
        converter.setObjectMapper(json);
        stomp.setMessageConverter(converter);
        StompHeaders connect = new StompHeaders();
        connect.add("Authorization", "Bearer " + p.token());
        return stomp.connectAsync("ws://localhost:" + port + "/ws", new WebSocketHttpHeaders(), connect,
                new StompSessionHandlerAdapter() {
                    @Override
                    public void handleTransportError(StompSession session, Throwable e) {
                        closed.complete(null);
                    }
                }).get(5, TimeUnit.SECONDS);
    }

    private static BlockingQueue<JsonNode> subscribe(StompSession s, String playerId) {
        BlockingQueue<JsonNode> q = new LinkedBlockingQueue<>();
        s.subscribe("/topic/players/" + playerId, new StompFrameHandler() {
            @Override
            public Type getPayloadType(StompHeaders headers) {
                return JsonNode.class;
            }

            @Override
            public void handleFrame(StompHeaders headers, Object payload) {
                q.add((JsonNode) payload);
            }
        });
        return q;
    }

    private Player account() throws Exception {
        String name = "c_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        return player(call(null, HttpMethod.POST, "/api/v1/auth/register",
                "{\"email\":\"%s@example.com\",\"password\":\"secret123\",\"username\":\"%s\"}".formatted(name, name)));
    }

    private Player guest() throws Exception {
        return player(call(null, HttpMethod.POST, "/api/v1/auth/guest", null));
    }

    private static Player player(JsonNode tokens) {
        return new Player(tokens.path("accessToken").asText(), tokens.path("profile").path("id").asText());
    }

    private JsonNode call(Player p, HttpMethod method, String url, String body) throws Exception {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.add("X-Real-IP", "channel-" + UUID.randomUUID());
        if (p != null) {
            headers.setBearerAuth(p.token());
        }
        var res = rest.exchange(url, method, new HttpEntity<>(body, headers), String.class);
        assertThat(res.getStatusCode().is2xxSuccessful()).as(res.getBody()).isTrue();
        return json.readTree(res.getBody());
    }
}
