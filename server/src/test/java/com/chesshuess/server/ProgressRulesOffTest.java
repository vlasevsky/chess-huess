package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Оба спорных правила выключены настройкой: партия с ИИ и задача дня наград не дают, остальное работает. */
@TestPropertySource(properties = {"app.progress.ai-wins=false", "app.progress.puzzles-from-browser=false"})
class ProgressRulesOffTest extends IntegrationTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper json;

    @Test
    void aiWinsAndPuzzlesGiveNothing() throws Exception {
        String name = "r_" + UUID.randomUUID().toString().substring(0, 8);
        String token = send(null, HttpMethod.POST, "/api/v1/auth/register",
                "{\"email\":\"%s@example.com\",\"password\":\"secret123\",\"username\":\"%s\"}".formatted(name, name))
                .path("accessToken").asText();
        UUID game = UUID.randomUUID();
        assertThat(send(token, HttpMethod.PUT, "/api/v1/games/" + game, """
                {"aiLevel":1,"color":"b","timeControl":null,"moves":["f2f3","e7e5","g2g4","d8h4"],"result":"0-1",
                 "endReason":"checkmate","finishedAt":"%s"}""".formatted(Instant.now())).path("status").asText())
                .isEqualTo("finished");
        assertThat(act(token, "{\"type\":\"brilliant_move\",\"gameId\":\"" + game + "\"}")).isEqualTo("not_available");
        assertThat(act(token, "{\"type\":\"choose_puzzle\",\"difficulty\":\"hard\"}")).isEmpty();
        assertThat(act(token, "{\"type\":\"solve_puzzle\"}")).isEqualTo("not_available");
        JsonNode p = send(token, HttpMethod.GET, "/api/v1/me/progress", null);
        assertThat(p.path("monsters")).hasSize(1);
        assertThat(p.path("quests").path("done")).isEmpty();
        assertThat(p.path("brains").asInt()).isEqualTo(50);
        assertThat(act(token, "{\"type\":\"claim_bonus\"}")).isEmpty();
    }

    private String act(String token, String action) throws Exception {
        return send(token, HttpMethod.POST, "/api/v1/me/progress/actions",
                "{\"opId\":\"" + UUID.randomUUID() + "\",\"action\":" + action + "}").path("error").path("code").asText();
    }

    private JsonNode send(String token, HttpMethod method, String url, String body) throws Exception {
        var req = MockMvcRequestBuilders.request(method, url).header("X-Real-IP", "rules-off");
        if (token != null) {
            req.header("Authorization", "Bearer " + token);
        }
        if (body != null) {
            req.contentType(MediaType.APPLICATION_JSON).content(body);
        }
        return json.readTree(mvc.perform(req).andReturn().getResponse().getContentAsString());
    }
}
