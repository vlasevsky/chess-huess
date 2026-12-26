package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

class MigrationTest extends IntegrationTest {

    @Autowired
    JdbcTemplate jdbc;

    @Test
    void migrationsCreateContractTablesOnCleanDatabase() {
        List<String> tables = jdbc.queryForList(
                "select table_name from information_schema.tables where table_schema = 'public'", String.class);
        assertThat(tables).contains("users", "games", "moves", "analyses", "refresh_tokens");

        Integer applied = jdbc.queryForObject(
                "select count(*) from flyway_schema_history where success", Integer.class);
        assertThat(applied).isGreaterThanOrEqualTo(1);
    }

    /** V11 на базе с людьми и партиями: у всех 1200 ± 350, старые партии нерейтинговые. */
    @Test
    void ratingMigrationKeepsExistingData() {
        String schema = "v11_with_data";
        jdbc.execute("drop schema if exists " + schema + " cascade");
        flyway(schema, "10").migrate();
        UUID white = UUID.randomUUID();
        UUID black = UUID.randomUUID();
        for (UUID id : List.of(white, black)) {
            jdbc.update("insert into " + schema + ".users (id, username, is_guest, display_name, rating, created_at, "
                    + "updated_at) values (?, ?, true, 'Игрок', 1200, now(), now())", id, "g_" + id.toString().substring(0, 8));
        }
        jdbc.update("insert into " + schema + ".games (id, created_by, mode, status, white_id, black_id, initial_fen, "
                + "current_fen, result, end_reason, finished_at, created_at, updated_at) "
                + "values (?, ?, 'online', 'finished', ?, ?, 'x', 'x', '1-0', 'resign', now(), now(), now())",
                UUID.randomUUID(), white, white, black);

        flyway(schema, "11").migrate();

        assertThat(jdbc.queryForObject("select count(*) from " + schema + ".users where rating = 1200 "
                + "and rating_deviation = 350 and rating_volatility = 0.06 and rated_games = 0 "
                + "and last_rated_at is null", Integer.class)).isEqualTo(2);
        assertThat(jdbc.queryForObject("select count(*) from " + schema + ".games where not rated "
                + "and white_rating_after is null", Integer.class)).isEqualTo(1);
        jdbc.execute("drop schema " + schema + " cascade");
    }

    /** V18 на базе со старыми профилями: 1–3 не меняются, теперь можно до 20, остальное не пускает и база. */
    @Test
    void avatarMigrationKeepsOldProfilesAndWidensRange() {
        String schema = "v18_with_data";
        jdbc.execute("drop schema if exists " + schema + " cascade");
        flyway(schema, "17").migrate();
        List<UUID> ids = List.of(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID());
        for (int i = 0; i < 3; i++) {
            jdbc.update("insert into " + schema + ".users (id, username, is_guest, display_name, avatar, rating, "
                    + "created_at, updated_at) values (?, ?, true, 'Игрок', ?, 1200, now(), now())",
                    ids.get(i), "g_" + ids.get(i).toString().substring(0, 8), i + 1);
        }
        String setAvatar = "update " + schema + ".users set avatar = ? where id = ?";
        assertThatThrownBy(() -> jdbc.update(setAvatar, 4, ids.get(0))).hasMessageContaining("users_avatar_check");
        String all = "select id || ':' || avatar from " + schema + ".users order by id";
        List<String> before = jdbc.queryForList(all, String.class);

        flyway(schema, "18").migrate();

        assertThat(jdbc.queryForList(all, String.class)).isEqualTo(before)
                .contains(ids.get(0) + ":1", ids.get(1) + ":2", ids.get(2) + ":3");
        assertThat(jdbc.update(setAvatar, 4, ids.get(0))).isEqualTo(1);
        assertThat(jdbc.update(setAvatar, 20, ids.get(0))).isEqualTo(1);
        for (int bad : new int[] {0, 21, -1}) {
            assertThatThrownBy(() -> jdbc.update(setAvatar, bad, ids.get(0))).hasMessageContaining("users_avatar_check");
        }
        jdbc.execute("drop schema " + schema + " cascade");
    }

    /** V21 на базе с прогрессом: он не меняется, перенос гостя ещё доступен, половинчатую запись база не пустит. */
    @Test
    void guestImportMigrationKeepsProgress() {
        String schema = "v21_with_data";
        jdbc.execute("drop schema if exists " + schema + " cascade");
        flyway(schema, "20").migrate();
        UUID id = UUID.randomUUID();
        jdbc.update("insert into " + schema + ".users (id, username, is_guest, display_name, rating, created_at, "
                + "updated_at) values (?, 'old', true, 'Игрок', 1200, now(), now())", id);
        jdbc.update("insert into " + schema + ".player_progress (user_id, brains, board_skin, piece_skin, "
                + "background_skin, today, day_started_at, created_at) "
                + "values (?, 70, 'cyan', 'fluffy', 'light', current_date, now(), now())", id);

        flyway(schema, "21").migrate();

        assertThat(jdbc.queryForObject("select count(*) from " + schema + ".player_progress where brains = 70 "
                + "and num_nulls(imported_at, import_op_id, import_result) = 3", Integer.class)).isEqualTo(1);
        assertThatThrownBy(() -> jdbc.update("update " + schema + ".player_progress set imported_at = now()"))
                .hasMessageContaining("player_progress_import_check");
        jdbc.execute("drop schema " + schema + " cascade");
    }

    private Flyway flyway(String schema, String target) {
        return Flyway.configure().dataSource(jdbc.getDataSource()).schemas(schema).target(target).load();
    }
}
