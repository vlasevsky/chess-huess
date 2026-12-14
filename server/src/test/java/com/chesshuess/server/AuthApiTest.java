package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

class AuthApiTest extends IntegrationTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper json;

    @Test
    void guestGetsTokensAndProfile() throws Exception {
        JsonNode tokens = body(mvc.perform(post("/api/v1/auth/guest")).andExpect(status().isOk()));
        assertThat(tokens.path("accessToken").asText()).isNotBlank();
        assertThat(tokens.path("refreshToken").asText()).isNotBlank();
        JsonNode profile = tokens.path("profile");
        assertThat(profile.path("isGuest").asBoolean()).isTrue();
        assertThat(profile.path("rating").asInt()).isEqualTo(1200);
        assertThat(profile.has("avatarUrl")).isTrue();
        assertThat(profile.path("avatarUrl").isNull()).isTrue();
        assertThat(profile.path("username").asText()).startsWith("guest_");

        mvc.perform(get("/api/v1/me").header("Authorization", bearer(tokens)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(profile.path("id").asText()))
                .andExpect(jsonPath("$.isGuest").value(true))
                .andExpect(jsonPath("$.createdAt").isString());
    }

    @Test
    void meRequiresToken() throws Exception {
        mvc.perform(get("/api/v1/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("unauthorized"));
        mvc.perform(get("/api/v1/me").header("Authorization", "Bearer not-a-jwt"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("unauthorized"));
    }

    @Test
    void registerLoginRefresh() throws Exception {
        String email = unique() + "@example.com";
        JsonNode reg = body(mvc.perform(postJson("/api/v1/auth/register",
                        "{\"email\":\"%s\",\"password\":\"secret123\",\"username\":\"%s\"}".formatted(email, unique())))
                .andExpect(status().isOk()));
        assertThat(reg.path("profile").path("isGuest").asBoolean()).isFalse();

        mvc.perform(postJson("/api/v1/auth/register",
                        "{\"email\":\"%s\",\"password\":\"secret123\",\"username\":\"%s\"}".formatted(email.toUpperCase(), unique())))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("email_taken"));

        mvc.perform(postJson("/api/v1/auth/login", "{\"email\":\"%s\",\"password\":\"wrong-pass\"}".formatted(email)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("invalid_credentials"));

        JsonNode login = body(mvc.perform(postJson("/api/v1/auth/login",
                        "{\"email\":\"%s\",\"password\":\"secret123\"}".formatted(email)))
                .andExpect(status().isOk()));
        assertThat(login.path("profile").path("id").asText()).isEqualTo(reg.path("profile").path("id").asText());

        String refresh = login.path("refreshToken").asText();
        JsonNode refreshed = body(mvc.perform(postJson("/api/v1/auth/refresh",
                        "{\"refreshToken\":\"%s\"}".formatted(refresh)))
                .andExpect(status().isOk()));
        assertThat(refreshed.path("refreshToken").asText()).isNotEqualTo(refresh);

        // Старый refresh-токен после ротации больше не работает.
        mvc.perform(postJson("/api/v1/auth/refresh", "{\"refreshToken\":\"%s\"}".formatted(refresh)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("invalid_token"));
    }

    @Test
    void registerValidatesInput() throws Exception {
        mvc.perform(postJson("/api/v1/auth/register",
                        "{\"email\":\"not-an-email\",\"password\":\"short\",\"username\":\"a\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("invalid_params"));
        mvc.perform(postJson("/api/v1/auth/register", "{broken"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("invalid_params"));
    }

    @Test
    void usernameMustBeUnique() throws Exception {
        String name = unique();
        mvc.perform(postJson("/api/v1/auth/register",
                        "{\"email\":\"%s@example.com\",\"password\":\"secret123\",\"username\":\"%s\"}".formatted(unique(), name)))
                .andExpect(status().isOk());
        mvc.perform(postJson("/api/v1/auth/register",
                        "{\"email\":\"%s@example.com\",\"password\":\"secret123\",\"username\":\"%s\"}".formatted(unique(), name.toUpperCase())))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("username_taken"));
    }

    @Test
    void guestUpgradesToAccountKeepingId() throws Exception {
        JsonNode guest = body(mvc.perform(post("/api/v1/auth/guest")).andExpect(status().isOk()));
        String guestId = guest.path("profile").path("id").asText();
        String email = unique() + "@example.com";

        JsonNode reg = body(mvc.perform(postJson("/api/v1/auth/register",
                        "{\"email\":\"%s\",\"password\":\"secret123\",\"username\":\"%s\"}".formatted(email, unique()))
                        .header("Authorization", bearer(guest)))
                .andExpect(status().isOk()));
        assertThat(reg.path("profile").path("id").asText()).isEqualTo(guestId);
        assertThat(reg.path("profile").path("isGuest").asBoolean()).isFalse();

        // Гостевой refresh-токен отозван после превращения в аккаунт.
        mvc.perform(postJson("/api/v1/auth/refresh",
                        "{\"refreshToken\":\"%s\"}".formatted(guest.path("refreshToken").asText())))
                .andExpect(status().isUnauthorized());

        mvc.perform(postJson("/api/v1/auth/login", "{\"email\":\"%s\",\"password\":\"secret123\"}".formatted(email)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.profile.id").value(guestId));
    }

    @Test
    void refreshRejectsUnknownToken() throws Exception {
        mvc.perform(postJson("/api/v1/auth/refresh", "{\"refreshToken\":\"nope\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("invalid_token"));
    }

    @Test
    void openApiIsPublished() throws Exception {
        JsonNode doc = body(mvc.perform(get("/v3/api-docs")).andExpect(status().isOk()));
        JsonNode paths = doc.path("paths");
        assertThat(paths.has("/api/v1/auth/guest")).isTrue();
        assertThat(paths.has("/api/v1/auth/register")).isTrue();
        assertThat(paths.has("/api/v1/auth/login")).isTrue();
        assertThat(paths.has("/api/v1/auth/refresh")).isTrue();
        assertThat(paths.has("/api/v1/me")).isTrue();
        JsonNode profile = doc.path("components").path("schemas").path("ProfileDto").path("properties");
        assertThat(profile.has("isGuest")).isTrue();
    }

    private MockHttpServletRequestBuilder postJson(String url, String body) {
        return post(url).contentType(MediaType.APPLICATION_JSON).content(body);
    }

    private JsonNode body(ResultActions result) throws Exception {
        return json.readTree(result.andReturn().getResponse().getContentAsString());
    }

    private static String bearer(JsonNode tokens) {
        return "Bearer " + tokens.path("accessToken").asText();
    }

    private static String unique() {
        return "u" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
    }
}
