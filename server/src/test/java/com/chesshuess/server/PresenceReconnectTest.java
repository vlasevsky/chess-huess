package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.lang.reflect.Type;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.function.Predicate;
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
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketHttpHeaders;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import org.springframework.web.socket.messaging.WebSocketStompClient;
import org.testcontainers.containers.PostgreSQLContainer;

/**
 * contract §4, «Присутствие и реконнект»: обрыв и возврат по тому же гостевому токену,
 * online → idle → offline и обратно, оба игрока отвалились — партия остаётся active.
 * Порог idle в тесте — 1 с вместо 60 с.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "app.presence.idle-after=1s")
@ActiveProfiles("test")
class PresenceReconnectTest {

    private static final long IDLE_MS = 1000;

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

    record Player(String token, String id) {
    }

    record Duel(Player white, Player black, String id, String topic) {
    }

    @Test
    void statusGoesOnlineIdleOfflineAndBack() throws Exception {
        Duel d = duel();
        StompSession ws = connect(d.white());
        BlockingQueue<JsonNode> whiteEvents = subscribe(ws, d.topic());
        presence(whiteEvents, "online", "offline");

        // Подписка соперника = активность → online; без сигналов через порог → idle.
        long subscribedAt = System.nanoTime();
        StompSession bs = connect(d.black());
        BlockingQueue<JsonNode> blackEvents = subscribe(bs, d.topic());
        JsonNode first = next(blackEvents, e -> "presence".equals(e.path("type").asText()));
        assertThat(first.path("status").path("b").asText()).isEqualTo("online");
        assertThat(first.has("online")).isFalse();
        presence(whiteEvents, null, "online");
        presence(whiteEvents, null, "idle");
        assertThat(TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - subscribedAt)).isGreaterThanOrEqualTo(IDLE_MS - 50);

        // Сигнал активности возвращает online, { active: false } сразу даёт idle.
        bs.send("/app/games/" + d.id() + "/activity", Map.of("active", true));
        presence(whiteEvents, null, "online");
        bs.send("/app/games/" + d.id() + "/activity", Map.of("active", false));
        presence(whiteEvents, null, "idle");

        // Вышел (DISCONNECT) → offline; вернулся → online; обрыв без DISCONNECT → снова offline.
        bs.disconnect();
        presence(whiteEvents, null, "offline");
        WebSocketSession raw = rawSubscribe(d.black(), d.topic());
        presence(whiteEvents, null, "online");
        raw.close(CloseStatus.GOING_AWAY);
        presence(whiteEvents, null, "offline");
    }

    @Test
    void droppedPlayerReturnsToSameGameWithSameToken() throws Exception {
        Duel d = duel();
        StompSession ws = connect(d.white());
        BlockingQueue<JsonNode> whiteEvents = subscribe(ws, d.topic());
        WebSocketSession blackTab = rawSubscribe(d.black(), d.topic());
        presence(whiteEvents, null, "online");

        move(d.white(), d.id(), "e2e4", 1);
        move(d.black(), d.id(), "e7e5", 2);

        // Обрыв связи у чёрных: вкладка закрылась без DISCONNECT.
        blackTab.close(CloseStatus.GOING_AWAY);
        presence(whiteEvents, null, "offline");
        move(d.white(), d.id(), "g1f3", 3);

        // Возврат с тем же токеном: подписка, потом GET — партия та же, ход за время обрыва виден.
        StompSession bs = connect(d.black());
        BlockingQueue<JsonNode> blackEvents = subscribe(bs, d.topic());
        JsonNode p = next(blackEvents, e -> "presence".equals(e.path("type").asText()));
        assertThat(p.path("status").path("b").asText()).isEqualTo("online");
        presence(whiteEvents, null, "online");

        JsonNode state = call(d.black(), HttpMethod.GET, "/api/v1/games/" + d.id(), null);
        assertThat(state.path("game").path("status").asText()).isEqualTo("active");
        assertThat(state.path("game").path("result").asText()).isEqualTo("*");
        assertThat(state.path("moves")).hasSize(3);
        assertThat(state.path("moves").get(2).path("san").asText()).isEqualTo("Nf3");

        move(d.black(), d.id(), "b8c6", 4);
        JsonNode mv = next(whiteEvents, e -> "move".equals(e.path("type").asText()));
        assertThat(mv.path("move").path("ply").asInt()).isEqualTo(4);
    }

    @Test
    void bothPlayersGoneGameStaysActive() throws Exception {
        Duel d = duel();
        WebSocketSession whiteTab = rawSubscribe(d.white(), d.topic());
        WebSocketSession blackTab = rawSubscribe(d.black(), d.topic());
        move(d.white(), d.id(), "d2d4", 1);
        move(d.black(), d.id(), "d7d5", 2);

        whiteTab.close(CloseStatus.GOING_AWAY);
        blackTab.close(CloseStatus.GOING_AWAY);
        Thread.sleep(IDLE_MS * 2);

        JsonNode state = call(d.white(), HttpMethod.GET, "/api/v1/games/" + d.id(), null);
        assertThat(state.path("game").path("status").asText()).isEqualTo("active");
        assertThat(state.path("game").path("result").asText()).isEqualTo("*");
        assertThat(state.path("game").path("endReason").isNull()).isTrue();

        // Оба вернулись и доигрывают.
        StompSession ws = connect(d.white());
        BlockingQueue<JsonNode> whiteEvents = subscribe(ws, d.topic());
        presence(whiteEvents, "online", "offline");
        StompSession bs = connect(d.black());
        subscribe(bs, d.topic());
        presence(whiteEvents, "online", "online");
        move(d.white(), d.id(), "c2c4", 3);
        assertThat(next(whiteEvents, e -> "move".equals(e.path("type").asText()))
                .path("game").path("status").asText()).isEqualTo("active");
    }

    @Test
    void activityFromStrangerIsIgnoredAndClientsCannotPublishToTopic() throws Exception {
        Duel d = duel();
        StompSession ws = connect(d.white());
        BlockingQueue<JsonNode> whiteEvents = subscribe(ws, d.topic());
        presence(whiteEvents, "online", "offline");

        // Чужой гость шлёт активность и пытается вбросить событие в топик: соединение живо, эффекта нет.
        StompSession stranger = connect(guest());
        stranger.send("/app/games/" + d.id() + "/activity", Map.of("active", true));
        stranger.send(d.topic(), Map.of("type", "game_over"));
        // Участник тоже не может публиковать в топик напрямую.
        ws.send(d.topic(), Map.of("type", "game_over"));
        // Мусорное тело активности игнорируется.
        ws.send("/app/games/" + d.id() + "/activity", Map.of("active", "yes"));

        Thread.sleep(300);
        assertThat(stranger.isConnected()).isTrue();
        assertThat(ws.isConnected()).isTrue();
        for (JsonNode e : whiteEvents) {
            assertThat(e.path("type").asText()).isEqualTo("presence");
        }
        // Неучастник не может сделать чёрных online.
        assertThat(whiteEvents).allMatch(e -> "offline".equals(e.path("status").path("b").asText()));
    }

    @Test
    void emotionsReachBothPlayersAndOldCodesAreIgnored() throws Exception {
        Duel d = duel();
        StompSession ws = connect(d.white());
        BlockingQueue<JsonNode> whiteEvents = subscribe(ws, d.topic());
        StompSession bs = connect(d.black());
        BlockingQueue<JsonNode> blackEvents = subscribe(bs, d.topic());
        presence(whiteEvents, "online", "online");

        String address = "/app/games/" + d.id() + "/reaction";
        for (String old : List.of("nice", "sorry", "noob", "gg", "nonsense")) {
            bs.send(address, Map.of("code", old));
        }
        connect(guest()).send(address, Map.of("code", "gl"));
        bs.send(address, Map.of("code", "wow"));
        ws.send(address, Map.of("code", "oops"));
        for (BlockingQueue<JsonNode> events : List.of(whiteEvents, blackEvents)) {
            Map<String, String> got = new HashMap<>();
            for (int i = 0; i < 2; i++) {
                JsonNode e = next(events, x -> "reaction".equals(x.path("type").asText()));
                got.put(e.path("by").asText(), e.path("code").asText());
            }
            assertThat(got).containsExactlyInAnyOrderEntriesOf(Map.of("b", "wow", "w", "oops"));
        }

        // Вторая подряд, раньше паузы, не проходит.
        bs.send(address, Map.of("code", "gl"));
        Thread.sleep(300);
        assertThat(whiteEvents).noneMatch(e -> "reaction".equals(e.path("type").asText()));
    }

    @Test
    void finishedGameTopicKeepsPresenceAndCarriesRematchEvents() throws Exception {
        Duel d = duel();
        call(d.black(), HttpMethod.POST, "/api/v1/games/" + d.id() + "/resign", null);

        // Подписка на законченную партию разрешена, presence в ней ходит как обычно.
        StompSession ws = connect(d.white());
        BlockingQueue<JsonNode> whiteEvents = subscribe(ws, d.topic());
        presence(whiteEvents, "online", "offline");
        StompSession bs = connect(d.black());
        BlockingQueue<JsonNode> blackEvents = subscribe(bs, d.topic());
        presence(whiteEvents, "online", "online");
        presence(whiteEvents, null, "idle");
        bs.send("/app/games/" + d.id() + "/activity", Map.of("active", true));
        presence(whiteEvents, null, "online");

        // События реванша — в топик старой партии, by — цвет в ней.
        call(d.black(), HttpMethod.POST, "/api/v1/games/" + d.id() + "/rematch", "{\"action\":\"offer\"}");
        JsonNode offer = next(whiteEvents, e -> "rematch_offer".equals(e.path("type").asText()));
        assertThat(offer.path("by").asText()).isEqualTo("b");
        assertThat(offer.path("serverNow").asText()).isNotEmpty();
        call(d.black(), HttpMethod.POST, "/api/v1/games/" + d.id() + "/rematch", "{\"action\":\"cancel\"}");
        assertThat(next(whiteEvents, e -> "rematch_cancelled".equals(e.path("type").asText()))
                .path("by").asText()).isEqualTo("b");
        call(d.white(), HttpMethod.POST, "/api/v1/games/" + d.id() + "/rematch", "{\"action\":\"offer\"}");
        JsonNode old = call(d.black(), HttpMethod.POST, "/api/v1/games/" + d.id() + "/rematch",
                "{\"action\":\"accept\"}");
        String nextId = old.path("rematchGameId").asText();
        JsonNode rematch = next(blackEvents, e -> "rematch".equals(e.path("type").asText()));
        assertThat(rematch.path("gameId").asText()).isEqualTo(nextId);
        assertThat(next(whiteEvents, e -> "rematch".equals(e.path("type").asText()))
                .path("gameId").asText()).isEqualTo(nextId);

        // Оба переходят в новую партию: подписка на её топик, потом GET.
        BlockingQueue<JsonNode> nextEvents = subscribe(ws, "/topic/games/" + nextId);
        presence(nextEvents, "offline", "online"); // бывший белый теперь чёрные
        JsonNode state = call(d.white(), HttpMethod.GET, "/api/v1/games/" + nextId, null);
        assertThat(state.path("game").path("status").asText()).isEqualTo("active");

        // Соперник ушёл со старой партии — presence в её топике продолжает ходить.
        bs.disconnect();
        presence(whiteEvents, null, "offline");
    }

    // ── помощники ──

    private Duel duel() throws Exception {
        Player white = guest();
        Player black = guest();
        JsonNode g = call(white, HttpMethod.POST, "/api/v1/games", "{\"mode\":\"online\",\"color\":\"w\"}");
        String id = g.path("id").asText();
        call(black, HttpMethod.POST, "/api/v1/games/" + id + "/join",
                "{\"inviteCode\":\"" + g.path("inviteCode").asText() + "\"}");
        return new Duel(white, black, id, "/topic/games/" + id);
    }

    private void move(Player p, String gameId, String uci, int ply) throws Exception {
        call(p, HttpMethod.POST, "/api/v1/games/" + gameId + "/moves",
                "{\"uci\":\"" + uci + "\",\"ply\":" + ply + "}");
    }

    /** Ждёт presence с нужными статусами; {@code null} — цвет не проверяется. */
    private static JsonNode presence(BlockingQueue<JsonNode> q, String w, String b) throws InterruptedException {
        return next(q, e -> "presence".equals(e.path("type").asText())
                && (w == null || w.equals(e.path("status").path("w").asText()))
                && (b == null || b.equals(e.path("status").path("b").asText())));
    }

    private static JsonNode next(BlockingQueue<JsonNode> q, Predicate<JsonNode> match) throws InterruptedException {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
        while (System.nanoTime() < deadline) {
            JsonNode e = q.poll(50, TimeUnit.MILLISECONDS);
            if (e != null && match.test(e)) {
                return e;
            }
        }
        throw new AssertionError("Нет нужного события");
    }

    private StompSession connect(Player p) throws Exception {
        MappingJackson2MessageConverter converter = new MappingJackson2MessageConverter();
        converter.setObjectMapper(json);
        stomp.setMessageConverter(converter);
        StompHeaders connect = new StompHeaders();
        connect.add("Authorization", "Bearer " + p.token());
        return stomp.connectAsync("ws://localhost:" + port + "/ws", new WebSocketHttpHeaders(), connect,
                new StompSessionHandlerAdapter() {
                }).get(5, TimeUnit.SECONDS);
    }

    private BlockingQueue<JsonNode> subscribe(StompSession s, String topic) {
        BlockingQueue<JsonNode> q = new LinkedBlockingQueue<>();
        s.subscribe(topic, new StompFrameHandler() {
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

    /**
     * «Сырая» вкладка: STOMP CONNECT и SUBSCRIBE поверх голого WebSocket, чтобы потом оборвать
     * соединение без STOMP DISCONNECT, как при закрытии вкладки или потере сети.
     */
    private WebSocketSession rawSubscribe(Player p, String topic) throws Exception {
        CompletableFuture<Void> connected = new CompletableFuture<>();
        CompletableFuture<Void> subscribed = new CompletableFuture<>();
        WebSocketSession s = new StandardWebSocketClient().execute(new TextWebSocketHandler() {
            @Override
            protected void handleTextMessage(WebSocketSession session, TextMessage message) {
                String frame = message.getPayload();
                if (frame.startsWith("CONNECTED")) {
                    connected.complete(null);
                } else if (frame.startsWith("MESSAGE")) {
                    subscribed.complete(null); // первое событие после подписки — presence
                }
            }
        }, "ws://localhost:" + port + "/ws").get(5, TimeUnit.SECONDS);
        s.sendMessage(new TextMessage("CONNECT\naccept-version:1.2\nhost:localhost\nAuthorization:Bearer "
                + p.token() + "\n\n\u0000"));
        connected.get(5, TimeUnit.SECONDS);
        s.sendMessage(new TextMessage("SUBSCRIBE\nid:sub-0\ndestination:" + topic + "\n\n\u0000"));
        subscribed.get(5, TimeUnit.SECONDS);
        return s;
    }

    private Player guest() throws Exception {
        JsonNode t = json.readTree(rest.postForObject("/api/v1/auth/guest", null, String.class));
        return new Player(t.path("accessToken").asText(), t.path("profile").path("id").asText());
    }

    private JsonNode call(Player p, HttpMethod method, String url, String body) throws Exception {
        HttpHeaders h = new HttpHeaders();
        h.setBearerAuth(p.token());
        h.setContentType(MediaType.APPLICATION_JSON);
        var res = rest.exchange(url, method, new HttpEntity<>(body, h), String.class);
        assertThat(res.getStatusCode().is2xxSuccessful()).as(res.getBody()).isTrue();
        return json.readTree(res.getBody());
    }
}
