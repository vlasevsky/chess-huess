package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/** contract v0.5 §3 «Профиль гостя»: ник и аватар, PATCH /me, PlayerInfo у соперника. */
class ProfileApiTest extends IntegrationTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper json;

    record Player(String token, String id, JsonNode profile) {
    }

    @Test
    void guestGetsDefaultNameAndAvatar() throws Exception {
        JsonNode profile = guest().profile();
        assertThat(profile.path("displayName").asText()).matches("Игрок #[1-9][0-9]{2}");
        assertThat(profile.path("avatar").asInt()).isEqualTo(1);
    }

    @Test
    void patchChangesOnlyGivenFields() throws Exception {
        Player p = guest();
        String defaultName = p.profile().path("displayName").asText();

        patchMe(p, "{\"avatar\":3}").andExpect(status().isOk())
                .andExpect(jsonPath("$.displayName").value(defaultName))
                .andExpect(jsonPath("$.avatar").value(3));

        patchMe(p, "{\"displayName\":\"  Лунный странник \"}").andExpect(status().isOk())
                .andExpect(jsonPath("$.displayName").value("Лунный странник"))
                .andExpect(jsonPath("$.avatar").value(3));

        patchMe(p, "{}").andExpect(status().isOk())
                .andExpect(jsonPath("$.displayName").value("Лунный странник"));

        mvc.perform(get("/api/v1/me").header("Authorization", "Bearer " + p.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.displayName").value("Лунный странник"))
                .andExpect(jsonPath("$.avatar").value(3))
                .andExpect(jsonPath("$.isGuest").value(true));
    }

    @Test
    void acceptsWhatTheWebClientSends() throws Exception {
        Player p = guest();
        patchMe(p, "{\"displayName\":\"Игрок #777\",\"avatar\":2}").andExpect(status().isOk())
                .andExpect(jsonPath("$.displayName").value("Игрок #777"))
                .andExpect(jsonPath("$.avatar").value(2));
    }

    @Test
    void lengthCountsUnicodeCharactersNotUtf16() throws Exception {
        Player p = guest();
        String sixteenEmoji = "\uD83D\uDE00".repeat(16); // 16 символов, 32 UTF-16
        patchMe(p, "{\"displayName\":\"" + sixteenEmoji + "\"}").andExpect(status().isOk())
                .andExpect(jsonPath("$.displayName").value(sixteenEmoji));
        patchMe(p, "{\"displayName\":\"" + "\uD83D\uDE00".repeat(17) + "\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("invalid_params"));
        patchMe(p, "{\"displayName\":\"abcdefghijklmnop\"}").andExpect(status().isOk());
    }

    @Test
    void controlCharactersAreStripped() throws Exception {
        patchMe(guest(), "{\"displayName\":\"Ник\\u0007\\tX\"}").andExpect(status().isOk())
                .andExpect(jsonPath("$.displayName").value("НикX"));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{\"displayName\":\"\"}",
            "{\"displayName\":\"   \"}",
            "{\"displayName\":\"\\u0000\\u001f\"}",
            "{\"displayName\":\"abcdefghijklmnopq\"}",
            "{\"displayName\":null}",
            "{\"displayName\":42}",
            "{\"avatar\":0}",
            "{\"avatar\":21}",
            "{\"avatar\":-1}",
            "{\"avatar\":65537}",
            "{\"avatar\":99999999999}",
            "{\"avatar\":\"4\"}",
            "{\"avatar\":4.5}",
            "{\"avatar\":null}",
            "{\"avatarUrl\":\"https://example.com/a.png\"}",
            "{\"displayName\":\"Ок\",\"avatar\":21}",
            "{\"displayName\":\"Ок\",\"rating\":3000}",
            "[]",
            "not json"
    })
    void rejectsInvalidParams(String body) throws Exception {
        Player p = guest();
        patchMe(p, body).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("invalid_params"));
        // Ничего не поменялось.
        mvc.perform(get("/api/v1/me").header("Authorization", "Bearer " + p.token()))
                .andExpect(jsonPath("$.displayName").value(p.profile().path("displayName").asText()))
                .andExpect(jsonPath("$.avatar").value(1));
    }

    @Test
    void patchRequiresToken() throws Exception {
        mvc.perform(patch("/api/v1/me").contentType(MediaType.APPLICATION_JSON).content("{\"avatar\":2}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("unauthorized"));
    }

    @Test
    void registrationKeepsNameAndAvatar() throws Exception {
        Player p = guest();
        patchMe(p, "{\"displayName\":\"Сова\",\"avatar\":2}").andExpect(status().isOk());
        String suffix = UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        mvc.perform(post("/api/v1/auth/register").header("Authorization", "Bearer " + p.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"u%s@example.com\",\"password\":\"secret123\",\"username\":\"u%s\"}"
                                .formatted(suffix, suffix)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.profile.isGuest").value(false))
                .andExpect(jsonPath("$.profile.displayName").value("Сова"))
                .andExpect(jsonPath("$.profile.avatar").value(2));
    }

    /** CHE-186: номер не подменяется ни при сохранении, ни при повторном входе. */
    @ParameterizedTest
    @ValueSource(ints = {1, 2, 3, 4, 20})
    void avatarSurvivesNewLogin(int avatar) throws Exception {
        Player p = guest();
        patchMe(p, "{\"avatar\":" + avatar + "}").andExpect(status().isOk())
                .andExpect(jsonPath("$.avatar").value(avatar));

        String name = "u" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        String credentials = "\"email\":\"%s@example.com\",\"password\":\"secret123\"".formatted(name);
        mvc.perform(post("/api/v1/auth/register").header("Authorization", "Bearer " + p.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{" + credentials + ",\"username\":\"" + name + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.profile.avatar").value(avatar));

        JsonNode login = body(mvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{" + credentials + "}")).andExpect(status().isOk()));
        assertThat(login.path("profile").path("avatar").asInt()).isEqualTo(avatar);
        mvc.perform(get("/api/v1/me").header("Authorization", "Bearer " + login.path("accessToken").asText()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.avatar").value(avatar));
        mvc.perform(post("/api/v1/auth/refresh").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"refreshToken\":\"" + login.path("refreshToken").asText() + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.profile.avatar").value(avatar));
    }

    @Test
    void opponentSeesNameAndAvatarInInviteAndGame() throws Exception {
        Player creator = guest();
        Player friend = guest();
        patchMe(creator, "{\"displayName\":\"Создатель\",\"avatar\":4}").andExpect(status().isOk());
        patchMe(friend, "{\"displayName\":\"Гость\",\"avatar\":20}").andExpect(status().isOk());

        JsonNode g = body(mvc.perform(post("/api/v1/games").header("Authorization", "Bearer " + creator.token())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"mode\":\"online\",\"color\":\"w\"}"))
                .andExpect(status().isOk()));
        String id = g.path("id").asText();
        String code = g.path("inviteCode").asText();
        assertThat(g.path("white").path("displayName").asText()).isEqualTo("Создатель");

        mvc.perform(get("/api/v1/games/" + id + "/invite?code=" + code)
                        .header("Authorization", "Bearer " + friend.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.creator.displayName").value("Создатель"))
                .andExpect(jsonPath("$.creator.avatar").value(4));

        mvc.perform(post("/api/v1/games/" + id + "/join").header("Authorization", "Bearer " + friend.token())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"inviteCode\":\"" + code + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.white.displayName").value("Создатель"))
                .andExpect(jsonPath("$.white.avatar").value(4))
                .andExpect(jsonPath("$.black.displayName").value("Гость"))
                .andExpect(jsonPath("$.black.avatar").value(20));

        // Плашки берут текущий профиль: смена ника видна в уже идущей партии.
        patchMe(friend, "{\"displayName\":\"Новый ник\"}").andExpect(status().isOk());
        mvc.perform(get("/api/v1/games/" + id).header("Authorization", "Bearer " + creator.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.game.black.displayName").value("Новый ник"))
                .andExpect(jsonPath("$.game.black.avatar").value(20))
                .andExpect(jsonPath("$.game.black.username").value(friend.profile().path("username").asText()));
    }

    @Test
    void openApiDescribesProfileFields() throws Exception {
        JsonNode doc = body(mvc.perform(get("/v3/api-docs")).andExpect(status().isOk()));
        assertThat(doc.path("paths").path("/api/v1/me").has("patch")).isTrue();
        JsonNode schemas = doc.path("components").path("schemas");
        assertThat(schemas.path("ProfileDto").path("properties").has("displayName")).isTrue();
        assertThat(schemas.path("ProfileDto").path("properties").has("avatar")).isTrue();
        assertThat(schemas.path("PlayerInfoDto").path("properties").has("displayName")).isTrue();
        assertThat(schemas.path("PlayerInfoDto").path("properties").has("avatar")).isTrue();
        assertThat(schemas.path("UpdateProfileRequest").path("properties").has("displayName")).isTrue();
        for (String dto : new String[] {"ProfileDto", "PlayerInfoDto", "UpdateProfileRequest"}) {
            JsonNode avatar = schemas.path(dto).path("properties").path("avatar");
            assertThat(avatar.path("minimum").asInt()).as(dto).isEqualTo(1);
            assertThat(avatar.path("maximum").asInt()).as(dto).isEqualTo(20);
        }
    }

    private ResultActions patchMe(Player p, String body) throws Exception {
        return mvc.perform(patch("/api/v1/me").header("Authorization", "Bearer " + p.token())
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private Player guest() throws Exception {
        JsonNode t = body(mvc.perform(post("/api/v1/auth/guest")).andExpect(status().isOk()));
        return new Player(t.path("accessToken").asText(), t.path("profile").path("id").asText(), t.path("profile"));
    }

    private JsonNode body(ResultActions result) throws Exception {
        return json.readTree(result.andReturn().getResponse().getContentAsString());
    }
}
