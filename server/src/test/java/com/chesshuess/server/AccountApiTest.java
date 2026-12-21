package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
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

/** contract v0.8 §3: выход, ограничение попыток, смена username, Google без настройки. */
class AccountApiTest extends IntegrationTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper json;

    @Test
    void logoutRevokesOnlyThisDevice() throws Exception {
        String name = unique();
        JsonNode phone = register(name, ip()).path("refreshToken");
        JsonNode laptop = body(login(name, "secret123", ip()).andExpect(status().isOk())).path("refreshToken");

        for (int i = 0; i < 2; i++) {
            send("/api/v1/auth/logout", "{\"refreshToken\":\"" + phone.asText() + "\"}", ip())
                    .andExpect(status().isNoContent());
        }
        send("/api/v1/auth/refresh", "{\"refreshToken\":\"" + phone.asText() + "\"}", ip())
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("invalid_token"));
        send("/api/v1/auth/refresh", "{\"refreshToken\":\"" + laptop.asText() + "\"}", ip())
                .andExpect(status().isOk());
    }

    @Test
    void passwordGuessingIsLimitedPerEmailAndAddress() throws Exception {
        String name = unique();
        register(name, ip());
        String attacker = ip();
        for (int i = 0; i < 10; i++) {
            login(name, "wrong-pass", attacker).andExpect(status().isUnauthorized());
        }
        // Дальше не пускаем даже с верным паролем: иначе лимит ничего не защищает.
        login(name, "secret123", attacker).andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.error.code").value("too_many_requests"))
                .andExpect(header().exists("Retry-After"));
        // Владелец со своего адреса входит.
        login(name, "secret123", ip()).andExpect(status().isOk());
    }

    @Test
    void successfulLoginResetsFailures() throws Exception {
        String name = unique();
        String ip = ip();
        register(name, ip);
        for (int round = 0; round < 2; round++) {
            for (int i = 0; i < 9; i++) {
                login(name, "wrong-pass", ip).andExpect(status().isUnauthorized());
            }
            login(name, "secret123", ip).andExpect(status().isOk());
        }
    }

    @Test
    void manyEmailsFromOneAddressAreLimited() throws Exception {
        String ip = ip();
        for (int i = 0; i < 50; i++) {
            login(unique(), "wrong-pass", ip).andExpect(status().isUnauthorized());
        }
        login(unique(), "wrong-pass", ip).andExpect(status().isTooManyRequests());
    }

    @Test
    void registrationIsLimitedPerAddress() throws Exception {
        String ip = ip();
        for (int i = 0; i < 20; i++) {
            register(unique(), ip);
        }
        String name = unique();
        send("/api/v1/auth/register",
                "{\"email\":\"%s@example.com\",\"password\":\"secret123\",\"username\":\"%s\"}".formatted(name, name), ip)
                .andExpect(status().isTooManyRequests());
    }

    @Test
    void passwordLongerThanBcryptLimitIsRejected() throws Exception {
        String name = unique();
        send("/api/v1/auth/register", "{\"email\":\"%s@example.com\",\"password\":\"%s\",\"username\":\"%s\"}"
                .formatted(name, "я".repeat(40), name), ip())
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("invalid_params"));
    }

    @Test
    void accountChangesUsername() throws Exception {
        String name = unique();
        JsonNode me = register(name, ip());
        String other = unique();
        register(other, ip());

        String renamed = unique();
        patchMe(me, "{\"username\":\"" + renamed + "\"}").andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value(renamed));
        // Смена регистра своего имени — не «занято».
        patchMe(me, "{\"username\":\"" + renamed.toUpperCase() + "\"}").andExpect(status().isOk());
        patchMe(me, "{\"username\":\"" + other.toUpperCase() + "\"}").andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("username_taken"));
        for (String bad : new String[] {"\"ab\"", "\"имя\"", "\"a b c\"", "null", "42"}) {
            patchMe(me, "{\"username\":" + bad + "}").andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error.code").value("invalid_params"));
        }
    }

    @Test
    void guestCannotChangeUsernameAndHasNoCredentials() throws Exception {
        JsonNode guest = body(send("/api/v1/auth/guest", "", ip()).andExpect(status().isOk()));
        assertThat(guest.path("profile").path("email").isNull()).isTrue();
        assertThat(guest.path("profile").path("hasPassword").asBoolean()).isFalse();
        assertThat(guest.path("profile").path("hasGoogle").asBoolean()).isFalse();
        patchMe(guest, "{\"username\":\"" + unique() + "\"}").andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("forbidden"));
    }

    @Test
    void googleWithoutClientIdIsUnavailable() throws Exception {
        send("/api/v1/auth/google", "{\"idToken\":\"x\"}", ip()).andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error.code").value("google_unavailable"));
    }

    private JsonNode register(String name, String ip) throws Exception {
        return body(send("/api/v1/auth/register",
                "{\"email\":\"%s@example.com\",\"password\":\"secret123\",\"username\":\"%s\"}".formatted(name, name), ip)
                .andExpect(status().isOk()));
    }

    private ResultActions login(String name, String password, String ip) throws Exception {
        return send("/api/v1/auth/login",
                "{\"email\":\"%s@example.com\",\"password\":\"%s\"}".formatted(name, password), ip);
    }

    private ResultActions send(String url, String body, String ip) throws Exception {
        return mvc.perform(post(url).header("X-Real-IP", ip).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private ResultActions patchMe(JsonNode auth, String body) throws Exception {
        return mvc.perform(patch("/api/v1/me").header("Authorization", "Bearer " + auth.path("accessToken").asText())
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private JsonNode body(ResultActions result) throws Exception {
        return json.readTree(result.andReturn().getResponse().getContentAsString());
    }

    /** Свой адрес на каждый сценарий: счётчики общие на весь контекст. */
    private static String ip() {
        return "test-" + UUID.randomUUID();
    }

    private static String unique() {
        return "u" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
    }
}
