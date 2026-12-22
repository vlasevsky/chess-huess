package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;
import org.assertj.core.groups.Tuple;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

/** Запросы из {@code server/metrics} на своей схеме с известными партиями и поисками. */
class MetricsTest extends IntegrationTest {

    private static final String SCHEMA = "metrics_test";

    @Autowired
    JdbcTemplate shared;

    private SingleConnectionDataSource connection;
    private JdbcTemplate jdbc;
    private UUID ann;
    private UUID bob;
    private UUID ai;

    @BeforeEach
    void data() throws Exception {
        shared.execute("drop schema if exists " + SCHEMA + " cascade");
        Flyway.configure().dataSource(shared.getDataSource()).schemas(SCHEMA).load().migrate();
        connection = new SingleConnectionDataSource(shared.getDataSource().getConnection(), true);
        jdbc = new JdbcTemplate(connection);
        jdbc.execute("set search_path to " + SCHEMA);
        ann = human("ann");
        bob = human("bob");
        ai = jdbc.queryForObject("select user_id from ai_players where anchor between 1200 and 1499 limit 1", UUID.class);

        // 10 дней назад: Анна сыграла три партии подряд, одну с Бобом; Боб потом вернулся на день 1 и день 7.
        String day = "date_trunc('day', now() at time zone 'UTC') at time zone 'UTC' - interval '10 days' + ";
        game(ann, ai, day + "interval '10 hours'", "finished", 1210);
        game(ann, ai, day + "interval '10 hours 10 minutes'", "finished", 1220);
        UUID live = game(ann, bob, day + "interval '10 hours 20 minutes'", "finished", 1230);
        game(ann, ai, day + "interval '15 hours'", "aborted", 1230);
        game(bob, ai, day + "interval '1 day 20 hours'", "finished", 1450);
        game(bob, ai, day + "interval '7 days 20 hours'", "finished", 1450);

        jdbc.update("insert into moves (game_id, ply, san, uci, fen_after, created_at) select id, 1, 'e4', 'e2e4', 'x', "
                + "created_at + interval '4 seconds' from games where id = ?", live);
        search(ann, day, 6, "human", live);
        search(bob, day, 8, "human", live);
        search(ann, day, 14, "ai", null);
        search(ann, day, 20, "cancelled", null);
    }

    @AfterEach
    void drop() throws Exception {
        jdbc.execute("reset search_path");
        connection.getConnection().close();
        connection.destroy();
        shared.execute("drop schema " + SCHEMA + " cascade");
    }

    @Test
    void liveShare() throws Exception {
        List<Map<String, Object>> days = run("live_share_by_day");
        assertThat(days).hasSize(3);
        assertThat(days.getFirst()).containsEntry("games", 3L).containsEntry("live_games", 1L);
        assertThat(days.getFirst().get("live_percent")).hasToString("33.3");
        assertThat(run("live_share_by_hour")).extracting(r -> r.get("hour"), r -> r.get("games"), r -> r.get("live_games"))
                .containsExactly(row(10, 3L, 1L), row(20, 2L, 0L));
        // Партия двух людей есть у каждого, рейтинги ИИ-игрока не участвуют.
        assertThat(run("live_share_by_rating"))
                .extracting(r -> r.get("rating_from"), r -> r.get("games"), r -> r.get("live_games"))
                .containsExactly(row(1200, 4L, 2L), row(1400, 2L, 0L));
    }

    @Test
    void searches() throws Exception {
        assertThat(run("time_to_game")).extracting(r -> r.get("opponent"), r -> r.get("searches"),
                        r -> String.valueOf(r.get("median_to_game")))
                .containsExactly(row("ai", 1L, "14.0"), row("human", 2L, "7.0"));
        assertThat(run("time_to_game").getLast().get("median_to_first_move")).isNotNull();
        Map<String, Object> day = run("searches").getFirst();
        assertThat(day).containsEntry("searches", 4L).containsEntry("found_human", 2L).containsEntry("found_ai", 1L)
                .containsEntry("cancelled", 1L);
        assertThat(day.get("cancelled_percent")).hasToString("25.0");
        assertThat(day.get("median_cancel_second")).hasToString("20.0");
    }

    @Test
    void sessionsAndRetentionCountOnlyPeople() throws Exception {
        Map<String, Object> s = run("games_per_session").getFirst();
        // Анна: одна сессия из трёх партий; Боб: три по одной.
        assertThat(s).containsEntry("sessions", 4L).containsEntry("players", 2L).containsEntry("longest", 3L);
        assertThat(s.get("games_per_session")).hasToString("1.50");
        List<Map<String, Object>> r = run("retention");
        assertThat(r).hasSize(1);
        assertThat(r.getFirst()).containsEntry("players", 2L);
        assertThat(r.getFirst().get("day1_percent")).hasToString("50.0");
        assertThat(r.getFirst().get("day7_percent")).hasToString("50.0");
    }

    @Test
    void aiLoad() throws Exception {
        game(ann, ai, "now()", "active", 1230);
        List<Map<String, Object>> load = run("ai_load");
        assertThat(load.stream().mapToLong(r -> (Long) r.get("ai_players")).sum()).isEqualTo(300);
        assertThat(load.stream().mapToLong(r -> (Long) r.get("playing")).sum()).isEqualTo(1);
        assertThat(load.stream().mapToLong(r -> (Long) r.get("free")).sum()).isEqualTo(299);
    }

    @Test
    void aiStrength() throws Exception {
        // Анна и Боб выиграли у него по две партии: он слабее их рейтинга.
        Map<String, Object> level = run("ai_strength").getFirst();
        assertThat(level).containsEntry("games", 4L);
        assertThat(((Number) level.get("strength")).intValue()).isBetween(980, 1000); // 1332,5 − 338
        assertThat(((Number) level.get("diff")).intValue()).isNegative();
    }

    /** У каждого запроса есть описание и строка в README, и он выполняется. */
    @Test
    void everyQueryIsDescribed() throws Exception {
        String readme = Files.readString(Path.of("metrics/README.md"));
        List<Path> files = new ArrayList<>();
        try (Stream<Path> all = Files.list(Path.of("metrics"))) {
            all.filter(f -> f.toString().endsWith(".sql")).forEach(files::add);
        }
        assertThat(files).hasSize(9);
        for (Path f : files) {
            assertThat(Files.readString(f)).startsWith("-- ");
            assertThat(readme).contains("`" + f.getFileName() + "`");
            assertThat(run(f.getFileName().toString().replace(".sql", ""))).isNotEmpty();
        }
    }

    private List<Map<String, Object>> run(String name) throws Exception {
        return jdbc.queryForList(Files.readString(Path.of("metrics", name + ".sql")).replaceAll(";\\s*$", ""));
    }

    private static Tuple row(Object... values) {
        return new Tuple(Arrays.copyOf(values, values.length));
    }

    private UUID human(String name) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into users (id, username, is_guest, email, password_hash, display_name, rating, created_at, "
                + "updated_at) values (?, ?, false, ?, 'x', ?, 1200, now(), now())", id, name, name + "@example.com", name);
        return id;
    }

    private UUID game(UUID white, UUID black, String at, String status, int whiteRating) {
        UUID id = UUID.randomUUID();
        Integer rating = "finished".equals(status) ? whiteRating : null;
        jdbc.update("insert into games (id, created_by, mode, status, white_id, black_id, time_initial_sec, "
                + "time_increment_sec, initial_fen, current_fen, result, rated, created_at, updated_at, finished_at, "
                + "white_rating_before, white_rating_after, black_rating_before, black_rating_after) "
                + "select ?, ?, 'online', ?, ?, ?, 300, 0, 'x', 'x', case when ? then '1-0' else '*' end, true, t.at, t.at, "
                + "case when ? then t.at + interval '5 minutes' end, ?, ?, ?, ? from (select " + at + " as at) t",
                id, white, status, white, black, rating != null, rating != null, rating, rating,
                rating == null ? null : 1300, rating == null ? null : 1300);
        return id;
    }

    private void search(UUID player, String day, int seconds, String outcome, UUID game) {
        jdbc.update("insert into search_log (player_id, rating, time_initial_sec, time_increment_sec, started_at, ended_at, "
                + "outcome, game_id) select ?, 1200, 300, 0, t.at, t.at + ? * interval '1 second', ?, ? from (select " + day
                + "interval '10 hours' as at) t", player, seconds, outcome, game);
    }
}
