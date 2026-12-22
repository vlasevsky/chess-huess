package com.chesshuess.server.repository;

import com.chesshuess.server.domain.Challenge;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Друзья, заявки, блокировки и вызовы. Это связи между игроками без собственной логики, поэтому обычный
 * SQL, а не JPA. Менять связи пары можно только после {@link #lockPair}.
 */
@Repository
public class FriendRepository {

    /** Второй игрок связи и когда она появилась. */
    public record Link(UUID playerId, Instant createdAt) {
    }

    private static final String PAIR = "least(from_id, to_id) = least(:a, :b) and greatest(from_id, to_id) = greatest(:a, :b)";

    private final JdbcClient db;

    public FriendRepository(JdbcClient db) {
        this.db = db;
    }

    /** Блокирует обоих игроков в одном порядке: пара меняется по очереди, пределы считаются без гонок. */
    public void lockPair(UUID a, UUID b) {
        db.sql("select id from users where id in (:a, :b) order by id for no key update")
                .param("a", a).param("b", b).query(UUID.class).list();
    }

    // ── друзья ──

    public List<Link> friends(UUID userId) {
        return db.sql("""
                        select user_high as player_id, created_at from friendships where user_low = :id
                        union all
                        select user_low, created_at from friendships where user_high = :id
                        """)
                .param("id", userId).query(FriendRepository::link).list();
    }

    public boolean areFriends(UUID a, UUID b) {
        return exists("""
                select 1 from friendships
                where user_low = least(:a, :b) and user_high = greatest(:a, :b)""", a, b);
    }

    public void addFriends(UUID a, UUID b, Instant now) {
        db.sql("""
                        insert into friendships (user_low, user_high, created_at)
                        values (least(:a, :b), greatest(:a, :b), :now) on conflict do nothing
                        """)
                .param("a", a).param("b", b).param("now", Timestamp.from(now)).update();
    }

    public boolean removeFriends(UUID a, UUID b) {
        return db.sql("delete from friendships where user_low = least(:a, :b) and user_high = greatest(:a, :b)")
                .param("a", a).param("b", b).update() > 0;
    }

    // ── заявки ──

    /** Новые сверху. Входящих показываем не больше сотни: их число от игрока не зависит. */
    public List<Link> incoming(UUID userId) {
        return db.sql("""
                        select from_id as player_id, created_at from friend_requests where to_id = :id
                        order by created_at desc limit 100
                        """)
                .param("id", userId).query(FriendRepository::link).list();
    }

    public List<Link> outgoing(UUID userId) {
        return db.sql("""
                        select to_id as player_id, created_at from friend_requests where from_id = :id
                        order by created_at desc
                        """)
                .param("id", userId).query(FriendRepository::link).list();
    }

    public boolean hasRequest(UUID from, UUID to) {
        return exists("select 1 from friend_requests where from_id = :a and to_id = :b", from, to);
    }

    public void addRequest(UUID from, UUID to, Instant now) {
        db.sql("insert into friend_requests (from_id, to_id, created_at) values (:a, :b, :now) on conflict do nothing")
                .param("a", from).param("b", to).param("now", Timestamp.from(now)).update();
    }

    public boolean removeRequest(UUID from, UUID to) {
        return db.sql("delete from friend_requests where from_id = :a and to_id = :b")
                .param("a", from).param("b", to).update() > 0;
    }

    // ── блокировки ──

    public List<Link> blocked(UUID userId) {
        return db.sql("""
                        select blocked_id as player_id, created_at from blocks where blocker_id = :id
                        order by created_at desc
                        """)
                .param("id", userId).query(FriendRepository::link).list();
    }

    public boolean hasBlocked(UUID blocker, UUID blocked) {
        return exists("select 1 from blocks where blocker_id = :a and blocked_id = :b", blocker, blocked);
    }

    public void block(UUID blocker, UUID blocked, Instant now) {
        db.sql("insert into blocks (blocker_id, blocked_id, created_at) values (:a, :b, :now) on conflict do nothing")
                .param("a", blocker).param("b", blocked).param("now", Timestamp.from(now)).update();
    }

    public boolean unblock(UUID blocker, UUID blocked) {
        return db.sql("delete from blocks where blocker_id = :a and blocked_id = :b")
                .param("a", blocker).param("b", blocked).update() > 0;
    }

    // ── удаление аккаунта ──

    /** Все, у кого я в друзьях или заявках. О блокировках другие не знают. */
    public List<UUID> linked(UUID userId) {
        return db.sql("""
                        select user_high from friendships where user_low = :id
                        union select user_low from friendships where user_high = :id
                        union select to_id from friend_requests where from_id = :id
                        union select from_id from friend_requests where to_id = :id
                        """)
                .param("id", userId).query(UUID.class).list();
    }

    public void removeAllLinks(UUID userId) {
        db.sql("delete from friendships where user_low = :id or user_high = :id").param("id", userId).update();
        db.sql("delete from friend_requests where from_id = :id or to_id = :id").param("id", userId).update();
        db.sql("delete from blocks where blocker_id = :id or blocked_id = :id").param("id", userId).update();
    }

    public List<Challenge> removeChallengesOf(UUID userId) {
        return db.sql("delete from challenges where from_id = :id or to_id = :id returning *")
                .param("id", userId).query(FriendRepository::challenge).list();
    }

    // ── поиск и отношение ──

    /** Аккаунты, чей username начинается с {@code prefix}; без меня, ИИ-игроков и тех, кто меня заблокировал. */
    public List<UUID> search(UUID me, String prefix, int limit) {
        return db.sql("""
                        select u.id from users u
                        where not u.is_guest and not u.is_ai and lower(u.username) like :like and u.id <> :me
                          and not exists (select 1 from blocks b where b.blocker_id = u.id and b.blocked_id = :me)
                        order by lower(u.username) = :prefix desc, lower(u.username)
                        limit :limit
                        """)
                .param("like", prefix.replace("_", "\\_") + "%").param("prefix", prefix).param("me", me)
                .param("limit", limit).query(UUID.class).list();
    }

    /** contract §3 FriendRelation: кто мне каждый из игроков. */
    public Map<UUID, String> relations(UUID me, Collection<UUID> others) {
        if (others.isEmpty()) {
            return Map.of();
        }
        Map<UUID, String> out = new HashMap<>();
        db.sql("""
                        select u.id, case
                            when u.id = :me then 'self'
                            when exists (select 1 from blocks where blocker_id = :me and blocked_id = u.id) then 'blocked'
                            when exists (select 1 from friendships
                                where user_low = least(:me, u.id) and user_high = greatest(:me, u.id)) then 'friend'
                            when exists (select 1 from friend_requests where from_id = u.id and to_id = :me) then 'incoming'
                            when exists (select 1 from friend_requests where from_id = :me and to_id = u.id) then 'outgoing'
                            else 'none' end as relation
                        from users u where u.id in (:others)
                        """)
                .param("me", me).param("others", others)
                .query(rs -> {
                    out.put(rs.getObject("id", UUID.class), rs.getString("relation"));
                });
        return out;
    }

    // ── вызовы ──

    public List<Challenge> challenges(UUID userId, Instant now) {
        return db.sql("""
                        select * from challenges where (from_id = :id or to_id = :id) and expires_at > :now
                        order by created_at desc
                        """)
                .param("id", userId).param("now", Timestamp.from(now)).query(FriendRepository::challenge).list();
    }

    public Optional<Challenge> challenge(UUID id) {
        return db.sql("select * from challenges where id = :id").param("id", id)
                .query(FriendRepository::challenge).optional();
    }

    public boolean hasChallenge(UUID a, UUID b) {
        return exists("select 1 from challenges where " + PAIR, a, b);
    }

    public void addChallenge(Challenge c) {
        db.sql("""
                        insert into challenges (id, from_id, to_id, color, time_initial_sec, time_increment_sec,
                                                created_at, expires_at)
                        values (:id, :from, :to, :color, :initial, :increment, :created, :expires)
                        """)
                .param("id", c.id()).param("from", c.fromId()).param("to", c.toId()).param("color", c.color())
                .param("initial", c.timeInitialSec()).param("increment", c.timeIncrementSec())
                .param("created", Timestamp.from(c.createdAt())).param("expires", Timestamp.from(c.expiresAt()))
                .update();
    }

    /** true — вызов удалил именно этот запрос: ответить на него дважды нельзя. */
    public boolean removeChallenge(UUID id) {
        return db.sql("delete from challenges where id = :id").param("id", id).update() > 0;
    }

    public List<Challenge> removeChallengesBetween(UUID a, UUID b) {
        return db.sql("delete from challenges where " + PAIR + " returning *")
                .param("a", a).param("b", b).query(FriendRepository::challenge).list();
    }

    public List<Challenge> removeChallengesSentBy(UUID a, UUID b) {
        return db.sql("delete from challenges where from_id in (:a, :b) returning *")
                .param("a", a).param("b", b).query(FriendRepository::challenge).list();
    }

    public List<Challenge> removeExpiredBetween(UUID a, UUID b, Instant now) {
        return db.sql("delete from challenges where " + PAIR + " and expires_at <= :now returning *")
                .param("a", a).param("b", b).param("now", Timestamp.from(now))
                .query(FriendRepository::challenge).list();
    }

    public List<Challenge> removeExpiredChallenges(Instant now) {
        // Занятые строки пропускаем: их прямо сейчас закрывает чей-то ответ.
        return db.sql("""
                        delete from challenges where id in (
                            select id from challenges where expires_at <= :now for update skip locked)
                        returning *
                        """)
                .param("now", Timestamp.from(now)).query(FriendRepository::challenge).list();
    }

    private boolean exists(String sql, UUID a, UUID b) {
        return db.sql(sql).param("a", a).param("b", b).query(Integer.class).optional().isPresent();
    }

    private static Link link(ResultSet rs, int row) throws SQLException {
        return new Link(rs.getObject("player_id", UUID.class), rs.getTimestamp("created_at").toInstant());
    }

    private static Challenge challenge(ResultSet rs, int row) throws SQLException {
        return new Challenge(rs.getObject("id", UUID.class), rs.getObject("from_id", UUID.class),
                rs.getObject("to_id", UUID.class), rs.getString("color"),
                rs.getObject("time_initial_sec", Integer.class), rs.getObject("time_increment_sec", Integer.class),
                rs.getTimestamp("created_at").toInstant(), rs.getTimestamp("expires_at").toInstant());
    }
}
