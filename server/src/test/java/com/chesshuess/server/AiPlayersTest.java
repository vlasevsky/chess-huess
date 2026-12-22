package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.chesshuess.server.ai.StockfishLevel;
import com.jayway.jsonpath.JsonPath;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;

/** 300 ИИ-игроков в базе (CHE-195). */
class AiPlayersTest extends IntegrationTest {

    @Autowired
    MockMvc mvc;
    @Autowired
    JdbcTemplate jdbc;

    @Test
    void poolHasThreeHundredPlayersSpreadByStrength() {
        String count = "select count(*) from ai_players where anchor between ? and ?";
        assertThat(jdbc.queryForObject(count, Integer.class, 600, 2200)).isEqualTo(300);
        assertThat(jdbc.queryForObject(count, Integer.class, 600, 899)).isCloseTo(45, within(5));
        assertThat(jdbc.queryForObject(count, Integer.class, 900, 1199)).isCloseTo(90, within(5));
        assertThat(jdbc.queryForObject(count, Integer.class, 1200, 1499)).isCloseTo(90, within(5));
        assertThat(jdbc.queryForObject(count, Integer.class, 1500, 1799)).isCloseTo(45, within(5));
        assertThat(jdbc.queryForObject(count, Integer.class, 1800, 2200)).isCloseTo(30, within(5));
        assertThat(jdbc.queryForObject("select count(*) from users where is_ai", Integer.class)).isEqualTo(300);
    }

    /** Якорь обещает силу настройки движка: расходиться им нельзя (CHE-201). */
    @Test
    void anchorsFollowTheMeasuredStrength() {
        List<Map<String, Object>> pool = jdbc.queryForList("select anchor, engine_level from ai_players");
        assertThat(pool).allSatisfy(p -> {
            int anchor = ((Number) p.get("anchor")).intValue();
            assertThat(anchor % 10).isNotZero();
            assertThat(anchor).isCloseTo(StockfishLevel.of(((Number) p.get("engine_level")).intValue()).rating(),
                    within(25));
        });
        assertThat(pool).extracting(p -> p.get("engine_level")).contains(1, 20);
    }

    @Test
    void nicksAreUniqueAndInBothAlphabets() {
        List<String> nicks = jdbc.queryForList("select lower(display_name) from users where is_ai", String.class);
        assertThat(nicks).doesNotHaveDuplicates().allMatch(n -> n.strip().equals(n) && !n.isEmpty());
        assertThat(nicks).filteredOn(n -> n.matches(".*[а-яё].*")).hasSizeGreaterThan(100);
        assertThat(nicks).filteredOn(n -> n.matches(".*[a-z].*")).hasSizeGreaterThan(100);
        assertThat(jdbc.queryForList("select username from users where is_ai", String.class))
                .allMatch(n -> n.matches("[a-z0-9_]{3,20}"));
    }

    @Test
    void looksLikeAnyOtherPlayerButIsNotFoundInSearchAndTakesNoRequests() throws Exception {
        Map<String, Object> ai = jdbc.queryForMap("select id, username from users where is_ai order by username limit 1");
        UUID id = (UUID) ai.get("id");
        String me = account();

        mvc.perform(get("/api/v1/players/" + id).header("Authorization", me)).andExpect(status().isOk())
                .andExpect(jsonPath("$.player.isGuest").value(false))
                .andExpect(jsonPath("$.player.ratingProvisional").value(false))
                .andExpect(jsonPath("$.requestsOpen").value(false))
                .andExpect(content().string(Matchers.not(Matchers.containsStringIgnoringCase("ai\":"))));
        mvc.perform(get("/api/v1/players").param("q", (String) ai.get("username")).header("Authorization", me))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items").isEmpty());
        mvc.perform(post("/api/v1/me/friends/" + id).header("Authorization", me)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"action\":\"request\"}"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.error.code").value("requests_closed"));
    }

    @Test
    void databaseKeepsAiPlayersWithoutAnyWayToSignIn() {
        assertThat(jdbc.queryForObject("select count(*) from users where is_ai and "
                + "(email is not null or password_hash is not null or google_sub is not null)", Integer.class)).isZero();
        assertThat(jdbc.queryForObject("select count(*) from refresh_tokens t join users u on u.id = t.user_id "
                + "where u.is_ai", Integer.class)).isZero();
        assertThatThrownBy(() -> jdbc.update(
                        "update users set email = 'bot@example.com', password_hash = 'x' "
                                + "where id = (select user_id from ai_players limit 1)"))
                .hasMessageContaining("users_guest_has_no_credentials");
    }

    /** Имя из пула уже занято человеком: миграция не падает, человек остаётся при своём. */
    @Test
    void takenUsernameDoesNotBreakTheMigration() {
        String schema = "v13_taken_name";
        jdbc.execute("drop schema if exists " + schema + " cascade");
        flyway(schema, "12").migrate();
        UUID human = UUID.randomUUID();
        jdbc.update("insert into " + schema + ".users (id, username, is_guest, email, password_hash, display_name, "
                + "rating, created_at, updated_at) values (?, 'NightOwl', false, 'a@example.com', 'x', 'Я', 1200, "
                + "now(), now())", human);
        flyway(schema, "13").migrate();
        assertThat(jdbc.queryForObject("select count(*) from " + schema + ".users where is_ai", Integer.class))
                .isEqualTo(300);
        assertThat(jdbc.queryForObject("select username from " + schema + ".users where id = ? and not is_ai",
                String.class, human)).isEqualTo("NightOwl");
        jdbc.execute("drop schema " + schema + " cascade");
    }

    private Flyway flyway(String schema, String target) {
        return Flyway.configure().dataSource(jdbc.getDataSource()).schemas(schema).target(target).load();
    }

    private String account() throws Exception {
        String name = "ai_" + UUID.randomUUID().toString().substring(0, 8);
        String json = mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"%s@example.com\",\"password\":\"password1\",\"username\":\"%s\"}"
                                .formatted(name, name)))
                .andReturn().getResponse().getContentAsString();
        return "Bearer " + JsonPath.read(json, "$.accessToken");
    }
}
