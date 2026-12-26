package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

class ReviewShareApiTest extends IntegrationTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper json;

    record Player(String token, String id) {
    }

    @Test
    void privateByDefaultOwnerEnableGuestReadRevokeAndRotate() throws Exception {
        Player white = guest();
        Player black = guest();
        Player stranger = guest();

        // Создаём и запускаем онлайн-партию.
        JsonNode created = body(post(white, "/api/v1/games", "{\"mode\":\"online\",\"color\":\"w\"}")
                .andExpect(status().isOk()));
        String id = created.path("id").asText();
        String code = created.path("inviteCode").asText();
        post(black, "/api/v1/games/" + id + "/join", "{\"inviteCode\":\"" + code + "\"}")
                .andExpect(status().isOk());

        // Незавершённую партию публиковать нельзя.
        post(white, "/api/v1/games/" + id + "/share", "")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("game_not_finished"));

        // Детский мат наоборот: 1. f3 e5 2. g4 Qh4#
        post(white, "/api/v1/games/" + id + "/moves", "{\"uci\":\"f2f3\",\"ply\":1}").andExpect(status().isOk());
        post(black, "/api/v1/games/" + id + "/moves", "{\"uci\":\"e7e5\",\"ply\":2}").andExpect(status().isOk());
        post(white, "/api/v1/games/" + id + "/moves", "{\"uci\":\"g2g4\",\"ply\":3}").andExpect(status().isOk());
        post(black, "/api/v1/games/" + id + "/moves", "{\"uci\":\"d8h4\",\"ply\":4}").andExpect(status().isOk());

        // По умолчанию публичной ссылки нет.
        get(white, "/api/v1/games/" + id + "/share")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isEmpty())
                .andExpect(jsonPath("$.enabledAt").isEmpty());

        // Чужой не может читать, включать или отзывать ссылку.
        get(stranger, "/api/v1/games/" + id + "/share").andExpect(status().isNotFound());
        post(stranger, "/api/v1/games/" + id + "/share", "").andExpect(status().isNotFound());
        delete(stranger, "/api/v1/games/" + id + "/share").andExpect(status().isNotFound());

        // Владелец включает ссылку: повторный вызов идемпотентен.
        JsonNode enabled = body(post(white, "/api/v1/games/" + id + "/share", "").andExpect(status().isOk()));
        String token1 = enabled.path("token").asText();
        assertThat(token1).matches("[A-Za-z0-9]{16}");
        assertThat(enabled.path("enabledAt").asText()).isNotBlank();

        JsonNode again = body(post(black, "/api/v1/games/" + id + "/share", "").andExpect(status().isOk()));
        assertThat(again.path("token").asText()).isEqualTo(token1);

        // Любой гость без токена авторизации открывает публичный разбор и получает минимум данных.
        JsonNode pub = body(mvc.perform(MockMvcRequestBuilders.get("/api/v1/review/" + token1))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mode").value("online"))
                .andExpect(jsonPath("$.result").value("0-1"))
                .andExpect(jsonPath("$.endReason").value("checkmate"))
                .andExpect(jsonPath("$.moves.length()").value(4))
                .andExpect(jsonPath("$.moves[3]").value("d8h4"))
                .andExpect(jsonPath("$.white.rating").isEmpty())
                .andExpect(jsonPath("$.black.rating").isEmpty()));
        assertThat(pub.has("whiteId")).isFalse();
        assertThat(pub.has("blackId")).isFalse();
        assertThat(pub.has("inviteCode")).isFalse();
        assertThat(pub.path("white").has("username")).isFalse();
        assertThat(pub.path("white").has("email")).isFalse();

        // Несуществующий токен -> 404.
        mvc.perform(MockMvcRequestBuilders.get("/api/v1/review/unknownToken1234"))
                .andExpect(status().isNotFound());

        // Отзыв ссылки немедленно закрывает доступ по старому токену.
        delete(white, "/api/v1/games/" + id + "/share")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isEmpty());
        mvc.perform(MockMvcRequestBuilders.get("/api/v1/review/" + token1))
                .andExpect(status().isNotFound());

        // Повторное включение даёт новый токен, старый по-прежнему 404.
        String token2 = body(post(white, "/api/v1/games/" + id + "/share", "").andExpect(status().isOk()))
                .path("token").asText();
        assertThat(token2).isNotEqualTo(token1);
        mvc.perform(MockMvcRequestBuilders.get("/api/v1/review/" + token1)).andExpect(status().isNotFound());
        mvc.perform(MockMvcRequestBuilders.get("/api/v1/review/" + token2)).andExpect(status().isOk());
    }

    private Player guest() throws Exception {
        JsonNode t = body(mvc.perform(MockMvcRequestBuilders.post("/api/v1/auth/guest")));
        return new Player(t.path("accessToken").asText(), t.path("profile").path("id").asText());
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

    private ResultActions delete(Player p, String url) throws Exception {
        return mvc.perform(MockMvcRequestBuilders.delete(url).header("Authorization", "Bearer " + p.token()));
    }

    private JsonNode body(ResultActions r) throws Exception {
        return json.readTree(r.andReturn().getResponse().getContentAsString());
    }
}
