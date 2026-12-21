package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.sun.net.httpserver.HttpServer;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.UUID;
import java.util.function.Consumer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/** contract v0.8 §3 «Вход через Google». Ключи Google подменяет локальный JWKS-сервер. */
class GoogleAuthTest extends IntegrationTest {

    private static final String CLIENT_ID = "test-client.apps.googleusercontent.com";
    private static final RSAKey KEY = rsa("google-key");
    private static final HttpServer JWKS = jwksServer();

    @DynamicPropertySource
    static void google(DynamicPropertyRegistry r) {
        r.add("app.google.client-id", () -> CLIENT_ID);
        r.add("app.google.jwks-uri", () -> "http://localhost:" + JWKS.getAddress().getPort() + "/certs");
        r.add("app.rate-limit.login-per-ip.max", () -> 100_000);
    }

    @AfterAll
    static void stop() {
        JWKS.stop(0);
    }

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper json;

    @Test
    void firstSignInCreatesAccountAndSecondReturnsIt() throws Exception {
        String sub = unique();
        JsonNode first = body(google(token(sub, sub + "@gmail.com"), null).andExpect(status().isOk()));
        assertThat(first.path("created").asBoolean()).isTrue();
        JsonNode p = first.path("profile");
        assertThat(p.path("isGuest").asBoolean()).isFalse();
        assertThat(p.path("username").asText()).matches("player_[0-9a-f]{8}");
        assertThat(p.path("email").asText()).isEqualTo(sub + "@gmail.com");
        assertThat(p.path("hasGoogle").asBoolean()).isTrue();
        assertThat(p.path("hasPassword").asBoolean()).isFalse();

        // Почта Google сменилась — аккаунт тот же: ищем по sub.
        JsonNode second = body(google(token(sub, "new-" + sub + "@gmail.com"), null).andExpect(status().isOk()));
        assertThat(second.path("created").asBoolean()).isFalse();
        assertThat(second.path("profile").path("id")).isEqualTo(p.path("id"));

        // У аккаунта без пароля вход по паролю невозможен.
        login(sub + "@gmail.com", "secret123").andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("invalid_credentials"));
    }

    @Test
    void guestBecomesAccountKeepingIdNameAndGames() throws Exception {
        JsonNode guest = guest();
        String access = guest.path("accessToken").asText();
        mvc.perform(patch("/api/v1/me").header("Authorization", "Bearer " + access)
                .contentType(MediaType.APPLICATION_JSON).content("{\"displayName\":\"Сова\",\"avatar\":2}"));
        JsonNode game = body(mvc.perform(post("/api/v1/games").header("Authorization", "Bearer " + access)
                .contentType(MediaType.APPLICATION_JSON).content("{\"mode\":\"online\"}")).andExpect(status().isOk()));

        String sub = unique();
        JsonNode r = body(google(token(sub, sub + "@gmail.com"), access).andExpect(status().isOk()));
        assertThat(r.path("created").asBoolean()).isTrue();
        assertThat(r.path("profile").path("id")).isEqualTo(guest.path("profile").path("id"));
        assertThat(r.path("profile").path("displayName").asText()).isEqualTo("Сова");
        assertThat(r.path("profile").path("avatar").asInt()).isEqualTo(2);
        mvc.perform(get("/api/v1/games/" + game.path("id").asText())
                .header("Authorization", "Bearer " + r.path("accessToken").asText())).andExpect(status().isOk());

        // Старая сессия гостя отозвана.
        postJson("/api/v1/auth/refresh", "{\"refreshToken\":\"" + guest.path("refreshToken").asText() + "\"}", null)
                .andExpect(status().isUnauthorized());
    }

    @Test
    void guestSigningInToExistingAccountStaysSeparate() throws Exception {
        String sub = unique();
        JsonNode account = body(google(token(sub, sub + "@gmail.com"), null).andExpect(status().isOk()));
        JsonNode guest = guest();
        JsonNode r = body(google(token(sub, sub + "@gmail.com"), guest.path("accessToken").asText())
                .andExpect(status().isOk()));
        assertThat(r.path("created").asBoolean()).isFalse();
        assertThat(r.path("profile").path("id")).isEqualTo(account.path("profile").path("id"));
        mvc.perform(get("/api/v1/me").header("Authorization", "Bearer " + guest.path("accessToken").asText()))
                .andExpect(jsonPath("$.isGuest").value(true));
    }

    @Test
    void emailOfPasswordAccountIsNotLinkedAutomatically() throws Exception {
        String name = unique();
        JsonNode account = register(name);
        String token = token("sub-" + name, name.toUpperCase() + "@example.com");
        google(token, null).andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("email_taken"));

        // Из профиля после входа — можно, повтор безвреден, потом вход через Google ведёт в этот же аккаунт.
        for (int i = 0; i < 2; i++) {
            link(token, account).andExpect(status().isOk())
                    .andExpect(jsonPath("$.hasGoogle").value(true))
                    .andExpect(jsonPath("$.hasPassword").value(true))
                    .andExpect(jsonPath("$.email").value(name + "@example.com"));
        }
        google(token, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.created").value(false))
                .andExpect(jsonPath("$.profile.id").value(account.path("profile").path("id").asText()));
        login(name + "@example.com", "secret123").andExpect(status().isOk());

        link(token(unique(), "x@gmail.com"), account).andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("google_already_linked"));
        link(token, register(unique())).andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("google_taken"));
    }

    @Test
    void guestCannotLinkAndLinkRequiresToken() throws Exception {
        link(token(unique(), "x@gmail.com"), guest()).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("forbidden"));
        postJson("/api/v1/me/google", "{\"idToken\":\"x\"}", null).andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("unauthorized"));
    }

    @Test
    void rejectsForgedOrForeignTokens() throws Exception {
        Instant now = Instant.now();
        rejected(sign(rsa("google-key"), c -> { }));
        rejected(sign(rsa("other-key"), c -> { }));
        rejected(sign(KEY, c -> c.audience("someone-else.apps.googleusercontent.com")));
        rejected(sign(KEY, c -> c.issuer("https://evil.example.com")));
        rejected(sign(KEY, c -> c.expirationTime(Date.from(now.minusSeconds(600)))));
        rejected(sign(KEY, c -> c.expirationTime(null)));
        rejected(sign(KEY, c -> c.claim("email_verified", false)));
        rejected(sign(KEY, c -> c.claim("email", null)));
        rejected("not-a-jwt");
        // Наш собственный access-токен (HS256) — не токен Google.
        rejected(guest().path("accessToken").asText());
        postJson("/api/v1/auth/google", "{}", null).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("invalid_params"));
    }

    private void rejected(String token) throws Exception {
        google(token, null).andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("invalid_google_token"));
    }

    private ResultActions google(String idToken, String access) throws Exception {
        return postJson("/api/v1/auth/google", "{\"idToken\":\"" + idToken + "\"}", access);
    }

    private ResultActions link(String idToken, JsonNode auth) throws Exception {
        return postJson("/api/v1/me/google", "{\"idToken\":\"" + idToken + "\"}", auth.path("accessToken").asText());
    }

    private ResultActions login(String email, String password) throws Exception {
        return postJson("/api/v1/auth/login",
                "{\"email\":\"%s\",\"password\":\"%s\"}".formatted(email, password), null);
    }

    private JsonNode register(String name) throws Exception {
        return body(postJson("/api/v1/auth/register",
                "{\"email\":\"%s@example.com\",\"password\":\"secret123\",\"username\":\"%s\"}".formatted(name, name), null)
                .andExpect(status().isOk()));
    }

    private JsonNode guest() throws Exception {
        return body(mvc.perform(post("/api/v1/auth/guest")).andExpect(status().isOk()));
    }

    private ResultActions postJson(String url, String body, String access) throws Exception {
        var req = post(url).contentType(MediaType.APPLICATION_JSON).content(body);
        if (access != null) {
            req.header("Authorization", "Bearer " + access);
        }
        return mvc.perform(req);
    }

    private JsonNode body(ResultActions result) throws Exception {
        return json.readTree(result.andReturn().getResponse().getContentAsString());
    }

    private static String token(String sub, String email) {
        return sign(KEY, c -> c.subject(sub).claim("email", email));
    }

    private static String sign(RSAKey key, Consumer<JWTClaimsSet.Builder> change) {
        try {
            Instant now = Instant.now();
            JWTClaimsSet.Builder claims = new JWTClaimsSet.Builder()
                    .issuer("https://accounts.google.com").audience(CLIENT_ID).subject(unique())
                    .claim("email", unique() + "@gmail.com").claim("email_verified", true)
                    .issueTime(Date.from(now)).expirationTime(Date.from(now.plusSeconds(3600)));
            change.accept(claims);
            SignedJWT jwt = new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.RS256).keyID(key.getKeyID()).build(),
                    claims.build());
            jwt.sign(new RSASSASigner(key));
            return jwt.serialize();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static RSAKey rsa(String kid) {
        try {
            return new RSAKeyGenerator(2048).keyID(kid).generate();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static HttpServer jwksServer() {
        try {
            byte[] keys = new JWKSet(KEY.toPublicJWK()).toString().getBytes(StandardCharsets.UTF_8);
            HttpServer server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
            server.createContext("/certs", ex -> {
                ex.getResponseHeaders().add("Content-Type", "application/json");
                ex.sendResponseHeaders(200, keys.length);
                ex.getResponseBody().write(keys);
                ex.close();
            });
            server.start();
            return server;
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static String unique() {
        return "u" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
    }
}
