package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.chesshuess.server.domain.Game;
import com.chesshuess.server.repository.GameRepository;
import com.chesshuess.server.service.ApiException;
import com.chesshuess.server.service.GameService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

/** Режим выключен, как по умолчанию: искать нельзя, начатая партия доигрывается и считается. */
class RatedDisabledTest extends IntegrationTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper json;

    @Autowired
    GameRepository games;

    @Autowired
    GameService service;

    @Test
    void searchIsRefusedAndStartedGameStillCounts() throws Exception {
        mvc.perform(get("/api/v1/config")).andExpect(status().isOk()).andExpect(jsonPath("$.rated").value(false));
        JsonNode a = register();
        JsonNode b = register();
        mvc.perform(post("/api/v1/me/search").header("Authorization", "Bearer " + a.path("accessToken").asText())
                        .contentType(MediaType.APPLICATION_JSON).content(SearchApiTest.BLITZ))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.error.code").value("rated_disabled"));

        UUID white = UUID.fromString(a.path("profile").path("id").asText());
        UUID black = UUID.fromString(b.path("profile").path("id").asText());
        UUID id = games.save(Game.rated(white, black, 300, 0, Instant.now())).getId();
        assertThat(service.resign(id, white).ratingChange().b().after()).isGreaterThan(1200);
        assertThatThrownBy(() -> service.rematch(id, white, "offer"))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.code()).isEqualTo("forbidden"));
    }

    private JsonNode register() throws Exception {
        String name = "d_" + UUID.randomUUID().toString().substring(0, 8);
        return json.readTree(mvc.perform(post("/api/v1/auth/register").header("X-Real-IP", name)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"%s@example.com\",\"password\":\"secret123\",\"username\":\"%s\"}"
                        .formatted(name, name))).andReturn().getResponse().getContentAsString());
    }
}
