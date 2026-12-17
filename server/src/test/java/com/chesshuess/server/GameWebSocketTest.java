package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.lang.reflect.Type;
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
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompFrameHandler;
import org.springframework.messaging.simp.stomp.StompHeaders;
import org.springframework.messaging.simp.stomp.StompSession;
import org.springframework.messaging.simp.stomp.StompSessionHandlerAdapter;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.socket.WebSocketHttpHeaders;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.messaging.WebSocketStompClient;
import org.testcontainers.containers.PostgreSQLContainer;

/** contract §4: события партии по STOMP, доступ только участникам, presence. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
class GameWebSocketTest {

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

    @Test
    void playersReceiveJoinMovePresenceAndGameOver() throws Exception {
        Player white = guest();
        Player black = guest();
        JsonNode g = call(white, HttpMethod.POST, "/api/v1/games", "{\"mode\":\"online\",\"color\":\"w\"}");
        String id = g.path("id").asText();
        String topic = "/topic/games/" + id;

        StompSession ws = connect(white);
        BlockingQueue<JsonNode> whiteEvents = subscribe(ws, topic);
        JsonNode presence = next(whiteEvents, "presence");
        assertThat(presence.path("status").path("w").asText()).isEqualTo("online");
        assertThat(presence.path("status").path("b").asText()).isEqualTo("offline");

        call(black, HttpMethod.POST, "/api/v1/games/" + id + "/join",
                "{\"inviteCode\":\"" + g.path("inviteCode").asText() + "\"}");
        JsonNode joined = next(whiteEvents, "joined");
        assertThat(joined.path("game").path("status").asText()).isEqualTo("active");
        assertThat(joined.path("game").path("blackId").asText()).isEqualTo(black.id());

        StompSession bs = connect(black);
        BlockingQueue<JsonNode> blackEvents = subscribe(bs, topic);
        presence = next(blackEvents, "presence");
        assertThat(presence.path("status").path("b").asText()).isEqualTo("online");
        assertThat(presence.path("status").path("w").asText()).isEqualTo("online");
        assertThat(next(whiteEvents, "presence").path("status").path("b").asText()).isEqualTo("online");

        call(white, HttpMethod.POST, "/api/v1/games/" + id + "/moves", "{\"uci\":\"e2e4\",\"ply\":1}");
        JsonNode move = next(blackEvents, "move");
        assertThat(move.path("move").path("san").asText()).isEqualTo("e4");
        assertThat(move.path("move").path("createdAt").asText()).contains("T");
        assertThat(move.path("game").path("status").asText()).isEqualTo("active");
        assertThat(move.path("game").has("endReason")).isTrue();
        // contract §4: часы в событии хода и serverNow в каждом событии.
        assertThat(move.path("game").has("clock")).isTrue();
        assertThat(move.path("game").has("clockRunningSince")).isTrue();
        assertThat(move.path("serverNow").asText()).matches(GameApiTest.SERVER_NOW);
        assertThat(joined.path("serverNow").asText()).matches(GameApiTest.SERVER_NOW);
        assertThat(presence.path("serverNow").asText()).matches(GameApiTest.SERVER_NOW);

        call(black, HttpMethod.POST, "/api/v1/games/" + id + "/draw", "{\"action\":\"offer\"}");
        assertThat(next(whiteEvents, "draw_offer").path("by").asText()).isEqualTo("b");
        call(white, HttpMethod.POST, "/api/v1/games/" + id + "/draw", "{\"action\":\"decline\"}");
        assertThat(next(blackEvents, "draw_declined").path("by").asText()).isEqualTo("w");

        call(black, HttpMethod.POST, "/api/v1/games/" + id + "/resign", null);
        JsonNode over = next(whiteEvents, "game_over");
        assertThat(over.path("game").path("result").asText()).isEqualTo("1-0");

        bs.disconnect();
        presence = next(whiteEvents, "presence");
        assertThat(presence.path("status").path("b").asText()).isEqualTo("offline");
    }

    @Test
    void strangerCannotSubscribeAndTokenIsRequired() throws Exception {
        Player owner = guest();
        JsonNode g = call(owner, HttpMethod.POST, "/api/v1/games", "{\"mode\":\"online\"}");

        CompletableFuture<String> error = new CompletableFuture<>();
        StompSession s = connect(guest(), error);
        s.subscribe("/topic/games/" + g.path("id").asText(), new StompSessionHandlerAdapter() {
        });
        assertThat(error.get(5, TimeUnit.SECONDS)).contains("not_found");

        CompletableFuture<Throwable> failed = new CompletableFuture<>();
        stomp.connectAsync("ws://localhost:" + port + "/ws", new WebSocketHttpHeaders(), new StompHeaders(),
                new StompSessionHandlerAdapter() {
                    @Override
                    public void handleTransportError(StompSession session, Throwable exception) {
                        failed.complete(exception);
                    }
                }).exceptionally(t -> {
                    failed.complete(t);
                    return null;
                });
        assertThat(failed.get(5, TimeUnit.SECONDS)).isNotNull();
    }

    // ── помощники ──

    private StompSession connect(Player p) throws Exception {
        return connect(p, new CompletableFuture<>());
    }

    private StompSession connect(Player p, CompletableFuture<String> errors) throws Exception {
        MappingJackson2MessageConverter converter = new MappingJackson2MessageConverter();
        converter.setObjectMapper(json);
        stomp.setMessageConverter(converter);
        StompHeaders connect = new StompHeaders();
        connect.add("Authorization", "Bearer " + p.token());
        return stomp.connectAsync("ws://localhost:" + port + "/ws", new WebSocketHttpHeaders(), connect,
                new StompSessionHandlerAdapter() {
                    @Override
                    public void handleFrame(StompHeaders headers, Object payload) {
                        errors.complete(String.valueOf(headers.getFirst("message")));
                    }

                    @Override
                    public void handleTransportError(StompSession session, Throwable exception) {
                        errors.complete("transport: " + exception.getMessage());
                    }

                    @Override
                    public void handleException(StompSession session, StompCommand command, StompHeaders headers,
                                                byte[] payload, Throwable exception) {
                        errors.complete("exception: " + exception.getMessage());
                    }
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

    /** Следующее событие нужного типа (прочие, например повторные presence, пропускаем). */
    private static JsonNode next(BlockingQueue<JsonNode> q, String type) throws InterruptedException {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
        while (System.nanoTime() < deadline) {
            JsonNode e = q.poll(100, TimeUnit.MILLISECONDS);
            if (e != null && type.equals(e.path("type").asText())) {
                return e;
            }
        }
        throw new AssertionError("Нет события " + type);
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
