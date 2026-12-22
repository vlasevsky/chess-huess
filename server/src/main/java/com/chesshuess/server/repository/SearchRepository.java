package com.chesshuess.server.repository;

import com.chesshuess.server.domain.MatchSearch;
import com.chesshuess.server.domain.SearchOutcome;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.sql.Types;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Очередь поиска соперника. Начинать поиск и сводить пару можно только под блокировкой строк игроков. */
@Repository
public class SearchRepository {

    private static final String SELECT = """
            select s.player_id, s.time_initial_sec, s.time_increment_sec, s.started_at, s.ai_after, u.rating
            from match_searches s join users u on u.id = s.player_id
            """;

    private final JdbcClient db;

    public SearchRepository(JdbcClient db) {
        this.db = db;
    }

    /** Все поиски, кто раньше начал, тот первый. */
    public List<MatchSearch> all() {
        return db.sql(SELECT + " order by s.started_at, s.player_id").query(SearchRepository::search).list();
    }

    public Optional<MatchSearch> of(UUID playerId) {
        return db.sql(SELECT + " where s.player_id = :id").param("id", playerId)
                .query(SearchRepository::search).optional();
    }

    /** false — поиск уже идёт, он не изменился. */
    public boolean add(MatchSearch s) {
        return db.sql("""
                        insert into match_searches (player_id, time_initial_sec, time_increment_sec, started_at, ai_after)
                        values (:id, :initial, :increment, :started, :ai) on conflict do nothing
                        """)
                .param("id", s.playerId()).param("initial", s.timeInitialSec())
                .param("increment", s.timeIncrementSec()).param("started", Timestamp.from(s.startedAt()))
                .param("ai", Timestamp.from(s.aiAfter()))
                .update() > 0;
    }

    /** Снимает поиски и возвращает снятые. Строки берём по порядку, чтобы запросы не ждали друг друга по кругу. */
    public List<MatchSearch> remove(Collection<UUID> playerIds) {
        return db.sql("""
                        delete from match_searches s using users u
                        where u.id = s.player_id and s.player_id in (
                            select player_id from match_searches where player_id in (:ids)
                            order by player_id for update)
                        returning s.player_id, s.time_initial_sec, s.time_increment_sec, s.started_at, s.ai_after,
                                  u.rating
                        """)
                .param("ids", playerIds).query(SearchRepository::search).list();
    }

    /** Запоминает, чем кончился поиск: по этому считают метрики. {@code gameId} — найденная партия или null. */
    public void log(MatchSearch s, SearchOutcome outcome, UUID gameId, Instant now) {
        db.sql("""
                        insert into search_log (player_id, rating, time_initial_sec, time_increment_sec, started_at,
                                                ended_at, outcome, game_id)
                        values (:id, :rating, :initial, :increment, :started, :ended, :outcome, :game)
                        """)
                .param("id", s.playerId()).param("rating", s.rating()).param("initial", s.timeInitialSec())
                .param("increment", s.timeIncrementSec()).param("started", Timestamp.from(s.startedAt()))
                .param("ended", Timestamp.from(now)).param("outcome", outcome.name().toLowerCase(Locale.ROOT))
                .param("game", gameId, Types.OTHER).update();
    }

    public void forget(UUID playerId) {
        db.sql("delete from search_log where player_id = :id").param("id", playerId).update();
    }

    private static MatchSearch search(ResultSet rs, int row) throws SQLException {
        return new MatchSearch(rs.getObject("player_id", UUID.class), rs.getInt("time_initial_sec"),
                rs.getInt("time_increment_sec"), rs.getTimestamp("started_at").toInstant(),
                rs.getTimestamp("ai_after").toInstant(), rs.getInt("rating"));
    }
}
