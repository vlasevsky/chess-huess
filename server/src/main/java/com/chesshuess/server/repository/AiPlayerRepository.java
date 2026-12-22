package com.chesshuess.server.repository;

import com.chesshuess.server.domain.AiPlayer;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** ИИ-игроки клуба: настройки, выбор свободного и отказы от реванша. */
@Repository
public class AiPlayerRepository {

    /** Кого брать первым из подходящих. */
    public enum Order {
        RANDOM("random()"), WEAKEST("a.anchor"), STRONGEST("a.anchor desc");

        private final String sql;

        Order(String sql) {
            this.sql = sql;
        }
    }

    private final JdbcClient db;

    public AiPlayerRepository(JdbcClient db) {
        this.db = db;
    }

    public Optional<AiPlayer> find(UUID id) {
        return db.sql("""
                        select user_id, anchor, engine_level, tempo, resign_factor, draw_factor, rematch_factor
                        from ai_players where user_id = :id
                        """)
                .param("id", id)
                .query((rs, row) -> new AiPlayer(rs.getObject("user_id", UUID.class), rs.getInt("anchor"),
                        rs.getInt("engine_level"), rs.getDouble("tempo"), rs.getDouble("resign_factor"),
                        rs.getDouble("draw_factor"), rs.getDouble("rematch_factor")))
                .optional();
    }

    /**
     * Свободный ИИ-игрок для {@code playerId} с рейтингом от {@code from} до {@code to}. Не подходят те, кто
     * играет или доиграл позже {@code restedSince}, кто отказал игроку в реванше, кто с ним в блокировке
     * и кто был среди {@code recent} его последних ИИ-соперников. Строка ИИ-игрока блокируется до конца
     * транзакции; занятые другой транзакцией пропускаются.
     */
    public Optional<UUID> lockFree(UUID playerId, int from, int to, int recent, Order order, Instant restedSince) {
        return db.sql("""
                        select u.id from ai_players a join users u on u.id = a.user_id
                        where u.rating between :from and :to
                          and not exists (select 1 from games g where g.rated and g.white_id = u.id
                              and (g.status = 'active' or g.finished_at > :rested))
                          and not exists (select 1 from games g where g.rated and g.black_id = u.id
                              and (g.status = 'active' or g.finished_at > :rested))
                          and not exists (select 1 from ai_refusals r where r.player_id = :me and r.ai_id = u.id)
                          and not exists (select 1 from blocks b where b.blocker_id = :me and b.blocked_id = u.id)
                          and u.id not in (
                              select o.id from games g
                              join users o on o.id = case when g.white_id = :me then g.black_id else g.white_id end
                              where g.rated and (g.white_id = :me or g.black_id = :me) and o.is_ai
                              group by o.id order by max(g.created_at) desc limit :recent)
                        order by %s limit 1
                        for no key update of u skip locked
                        """.formatted(order.sql))
                .param("me", playerId).param("from", from).param("to", to).param("recent", recent)
                .param("rested", Timestamp.from(restedSince)).query(UUID.class).optional();
    }

    public void addRefusal(UUID playerId, UUID aiId, Instant now) {
        db.sql("insert into ai_refusals (player_id, ai_id, created_at) values (:me, :ai, :now) on conflict do nothing")
                .param("me", playerId).param("ai", aiId).param("now", Timestamp.from(now)).update();
    }
}
