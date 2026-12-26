package com.chesshuess.server.repository;

import com.chesshuess.server.domain.AlbumReward;
import com.chesshuess.server.domain.MoveCheck;
import com.chesshuess.server.domain.OwnedMonster;
import com.chesshuess.server.domain.PlayerProgress;
import com.chesshuess.server.domain.ProgressCatalog;
import com.chesshuess.server.domain.SkinRef;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.sql.Types;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Прогресс аккаунта. Читать и менять его можно только под блокировкой: сначала {@link #lockPlayers}, потом
 * {@link #lock}. Порядок один для всех (партия → игроки по id → прогресс по id), поэтому взаимных ожиданий нет.
 */
@Repository
public class ProgressRepository {

    /** {@code account} — живой человек с аккаунтом: не гость и не ИИ-игрок. */
    public record Player(UUID id, boolean account, boolean deleted) {
    }

    /** Законченная партия глазами игрока. {@code today} — закончилась в его текущий день. */
    public record Played(boolean vsAi, Integer aiLevel, boolean rated, boolean won, boolean twoPlies, boolean today) {
    }

    public record Quest(LocalDate day, String id, boolean claimed, boolean carriedToday) {
    }

    public record Puzzle(String difficulty, boolean hintUsed, boolean solved) {
    }

    /** Состоявшийся перенос прогресса гостя; {@code result} — ответ в JSON. */
    public record Import(UUID opId, String result) {
    }

    /** Что ответили на действие в первый раз. */
    public record Operation(String action, int brains, Integer monster) {
    }

    private final JdbcClient db;

    public ProgressRepository(JdbcClient db) {
        this.db = db;
    }

    /** Блокирует строки игроков: пока прогресс меняется, аккаунт не удалят. Ответ — в порядке блокировки. */
    public List<Player> lockPlayers(Collection<UUID> ids) {
        return db.sql("""
                        select id, not is_guest and not is_ai as account, deleted_at is not null as deleted
                        from users where id in (:ids) order by id for no key update
                        """)
                .param("ids", ids)
                .query((rs, row) -> new Player(rs.getObject("id", UUID.class), rs.getBoolean("account"),
                        rs.getBoolean("deleted")))
                .list();
    }

    public Optional<PlayerProgress> lock(UUID userId) {
        return db.sql("select * from player_progress where user_id = :id for update").param("id", userId)
                .query(ProgressRepository::progress).optional();
    }

    /** false — прогресс уже создала другая транзакция. */
    public boolean create(UUID userId, String timeZone, LocalDate today, Instant dayStartedAt, Instant now) {
        return db.sql("""
                        insert into player_progress (user_id, board_skin, piece_skin, background_skin, time_zone,
                                                     time_zone_set_at, today, day_started_at, created_at)
                        values (:id, :board, :pieces, :background, :zone, :zoneAt, :today, :started, :now)
                        on conflict do nothing
                        """)
                .param("id", userId).param("board", ProgressCatalog.FREE_BOARD.id())
                .param("pieces", ProgressCatalog.FREE_PIECES.id())
                .param("background", ProgressCatalog.FREE_BACKGROUND.id())
                .param("zone", timeZone, Types.VARCHAR).param("zoneAt", timeZone == null ? null : at(now), Types.TIMESTAMP)
                .param("today", today).param("started", at(dayStartedAt)).param("now", at(now))
                .update() > 0;
    }

    public void save(PlayerProgress p) {
        db.sql("""
                        update player_progress set revision = :revision, brains = :brains, board_skin = :board,
                               piece_skin = :pieces, background_skin = :background, bonus_day = :bonusDay,
                               last_bonus_date = :bonusDate, time_zone = :zone, time_zone_set_at = :zoneAt,
                               today = :today, day_started_at = :started
                        where user_id = :id
                        """)
                .param("id", p.userId).param("revision", p.revision).param("brains", p.brains)
                .param("board", p.boardSkin).param("pieces", p.pieceSkin).param("background", p.backgroundSkin)
                .param("bonusDay", p.bonusDay).param("bonusDate", p.lastBonusDate, Types.DATE)
                .param("zone", p.timeZone, Types.VARCHAR)
                .param("zoneAt", p.timeZoneSetAt == null ? null : at(p.timeZoneSetAt), Types.TIMESTAMP)
                .param("today", p.today).param("started", at(p.dayStartedAt))
                .update();
    }

    /** Стирает весь прогресс игрока: дочерние таблицы удаляются каскадом. */
    public void delete(UUID userId) {
        db.sql("delete from player_progress where user_id = :id").param("id", userId).update();
        db.sql("delete from account_settings where user_id = :id").param("id", userId).update();
    }

    public void addBrainOperation(UUID userId, int amount, String reason, String ref, Instant now) {
        db.sql("""
                        insert into brain_operations (user_id, amount, reason, ref, created_at)
                        values (:id, :amount, :reason, :ref, :now)
                        """)
                .param("id", userId).param("amount", amount).param("reason", reason).param("ref", ref)
                .param("now", at(now)).update();
    }

    /** true — мозги ещё ни разу не начислялись и не тратились, есть только старт. */
    public boolean hasOnlyStartBrains(UUID userId) {
        return db.sql("select not exists (select 1 from brain_operations where user_id = :id and reason <> 'start')")
                .param("id", userId).query(Boolean.class).single();
    }

    // ── перенос прогресса гостя ──

    public Optional<Import> guestImport(UUID userId) {
        return db.sql("select import_op_id, import_result::text as result from player_progress "
                        + "where user_id = :id and imported_at is not null")
                .param("id", userId)
                .query((rs, row) -> new Import(rs.getObject("import_op_id", UUID.class), rs.getString("result")))
                .optional();
    }

    public void saveGuestImport(UUID userId, Import done, Instant now) {
        db.sql("""
                        update player_progress set imported_at = :now, import_op_id = :op,
                               import_result = cast(:result as jsonb)
                        where user_id = :id and imported_at is null
                        """)
                .param("id", userId).param("op", done.opId()).param("result", done.result()).param("now", at(now))
                .update();
    }

    /** Добавляет задачу дня гостя; забранная гостем считается забранной. */
    public void mergeQuest(UUID userId, LocalDate day, String quest, boolean claimed, Instant now) {
        db.sql("""
                        insert into daily_quests (user_id, day, quest, done_at, claimed_at)
                        values (:id, :day, :quest, :now, :claimedAt)
                        on conflict (user_id, day, quest)
                            do update set claimed_at = coalesce(daily_quests.claimed_at, excluded.claimed_at)
                        """)
                .param("id", userId).param("day", day).param("quest", quest).param("now", at(now))
                .param("claimedAt", claimed ? at(now) : null, Types.TIMESTAMP).update();
    }

    // ── повторы ──

    public Optional<Operation> operation(UUID userId, UUID opId) {
        return db.sql("select action, brains, monster_no from progress_operations where user_id = :id and op_id = :op")
                .param("id", userId).param("op", opId)
                .query((rs, row) -> new Operation(rs.getString("action"), rs.getInt("brains"),
                        rs.getObject("monster_no", Integer.class)))
                .optional();
    }

    public void addOperation(UUID userId, UUID opId, Operation op, Instant now) {
        db.sql("""
                        insert into progress_operations (user_id, op_id, action, brains, monster_no, created_at)
                        values (:id, :op, :action, :brains, :monster, :now)
                        """)
                .param("id", userId).param("op", opId).param("action", op.action()).param("brains", op.brains())
                .param("monster", op.monster(), Types.SMALLINT).param("now", at(now)).update();
    }

    public void forgetOperations(UUID userId, Instant before) {
        db.sql("delete from progress_operations where user_id = :id and created_at < :before")
                .param("id", userId).param("before", at(before)).update();
    }

    // ── альбом и скины ──

    public List<OwnedMonster> monsters(UUID userId) {
        return db.sql("select monster_no, obtained_at, seen from player_monsters where user_id = :id order by monster_no")
                .param("id", userId)
                .query((rs, row) -> new OwnedMonster(rs.getInt("monster_no"), instant(rs, "obtained_at"),
                        rs.getBoolean("seen")))
                .list();
    }

    /** false — такой монстр уже есть. */
    public boolean addMonster(UUID userId, int no, String source, boolean seen, Instant now) {
        return db.sql("""
                        insert into player_monsters (user_id, monster_no, source, obtained_at, seen)
                        values (:id, :no, :source, :now, :seen) on conflict do nothing
                        """)
                .param("id", userId).param("no", no).param("source", source).param("now", at(now))
                .param("seen", seen).update() > 0;
    }

    public List<AlbumReward> albumRewards(UUID userId) {
        return db.sql("select step, claimed_at, seen from album_rewards where user_id = :id order by step")
                .param("id", userId)
                .query((rs, row) -> new AlbumReward(rs.getInt("step"), instant(rs, "claimed_at"), rs.getBoolean("seen")))
                .list();
    }

    /** false — ступень уже получена. */
    public boolean addAlbumReward(UUID userId, int step, boolean seen, Instant now) {
        return db.sql("insert into album_rewards (user_id, step, claimed_at, seen) values (:id, :step, :now, :seen) "
                        + "on conflict do nothing")
                .param("id", userId).param("step", step).param("now", at(now)).param("seen", seen).update() > 0;
    }

    /** true — среди них были непросмотренные. */
    public boolean markMonstersSeen(UUID userId, Collection<Integer> numbers) {
        return !numbers.isEmpty() && db.sql(
                        "update player_monsters set seen = true where user_id = :id and monster_no in (:n) and not seen")
                .param("id", userId).param("n", numbers).update() > 0;
    }

    public boolean markRewardsSeen(UUID userId, Collection<Integer> steps) {
        return !steps.isEmpty() && db.sql(
                        "update album_rewards set seen = true where user_id = :id and step in (:n) and not seen")
                .param("id", userId).param("n", steps).update() > 0;
    }

    /** Купленные скины и награды; бесплатных здесь нет. */
    public List<SkinRef> skins(UUID userId) {
        return db.sql("select category, skin_id from player_skins where user_id = :id order by obtained_at, category")
                .param("id", userId)
                .query((rs, row) -> new SkinRef(rs.getString("category"), rs.getString("skin_id"))).list();
    }

    public void addSkin(UUID userId, SkinRef skin, String source, Instant now) {
        db.sql("""
                        insert into player_skins (user_id, category, skin_id, source, obtained_at)
                        values (:id, :category, :skin, :source, :now) on conflict do nothing
                        """)
                .param("id", userId).param("category", skin.category()).param("skin", skin.id())
                .param("source", source).param("now", at(now)).update();
    }

    // ── ежедневное ──

    /** Задачи дня {@code today}, сначала {@code win}, и прошлые, награду за которые начислили сегодня. */
    public List<Quest> quests(UUID userId, LocalDate today) {
        return db.sql("""
                        select day, quest, claimed_at is not null as claimed,
                               carried_on is not distinct from cast(:today as date) as carried
                        from daily_quests where user_id = :id and (day = :today or carried_on = :today)
                        order by quest desc
                        """)
                .param("id", userId).param("today", today).query(ProgressRepository::quest).list();
    }

    /** false — задача в этот день уже выполнена. */
    public boolean completeQuest(UUID userId, LocalDate day, String quest, Instant now) {
        return db.sql("insert into daily_quests (user_id, day, quest, done_at) values (:id, :day, :quest, :now) "
                        + "on conflict do nothing")
                .param("id", userId).param("day", day).param("quest", quest).param("now", at(now)).update() > 0;
    }

    /** false — забирать нечего. */
    public boolean claimQuest(UUID userId, LocalDate day, String quest, Instant now) {
        return db.sql("update daily_quests set claimed_at = :now "
                        + "where user_id = :id and day = :day and quest = :quest and claimed_at is null")
                .param("id", userId).param("day", day).param("quest", quest).param("now", at(now)).update() > 0;
    }

    /** Отмечает забранными награды прошлых дней и возвращает их. */
    public List<Quest> carryQuests(UUID userId, LocalDate today, Instant now) {
        return db.sql("""
                        update daily_quests set claimed_at = :now, carried_on = :today
                        where user_id = :id and day < :today and claimed_at is null
                        returning day, quest, true as claimed, true as carried
                        """)
                .param("id", userId).param("today", today).param("now", at(now))
                .query(ProgressRepository::quest).list();
    }

    public Optional<Puzzle> puzzle(UUID userId, LocalDate day) {
        return db.sql("select difficulty, hint_used, solved_at is not null as solved from daily_puzzles "
                        + "where user_id = :id and day = :day")
                .param("id", userId).param("day", day)
                .query((rs, row) -> new Puzzle(rs.getString("difficulty"), rs.getBoolean("hint_used"),
                        rs.getBoolean("solved")))
                .optional();
    }

    public void choosePuzzle(UUID userId, LocalDate day, String difficulty) {
        db.sql("insert into daily_puzzles (user_id, day, difficulty) values (:id, :day, :difficulty)")
                .param("id", userId).param("day", day).param("difficulty", difficulty).update();
    }

    public void usePuzzleHint(UUID userId, LocalDate day) {
        db.sql("update daily_puzzles set hint_used = true where user_id = :id and day = :day")
                .param("id", userId).param("day", day).update();
    }

    public void solvePuzzle(UUID userId, LocalDate day, Instant now) {
        db.sql("update daily_puzzles set solved_at = :now where user_id = :id and day = :day")
                .param("id", userId).param("day", day).param("now", at(now)).update();
    }

    // ── проверка хода ──

    public List<MoveCheck> checks(UUID userId, UUID gameId) {
        return db.sql("""
                        select game_id, ply, fen_before, uci, classification, price, created_at
                        from move_checks where user_id = :id and game_id = :game order by n
                        """)
                .param("id", userId).param("game", gameId)
                .query((rs, row) -> new MoveCheck(rs.getObject("game_id", UUID.class), rs.getInt("ply"),
                        rs.getString("fen_before"), rs.getString("uci"), rs.getString("classification"),
                        rs.getInt("price"), instant(rs, "created_at")))
                .list();
    }

    public void addCheck(UUID userId, int n, MoveCheck c) {
        db.sql("""
                        insert into move_checks (user_id, game_id, n, ply, fen_before, uci, classification, price, created_at)
                        values (:id, :game, :n, :ply, :fen, :uci, :class, :price, :now)
                        """)
                .param("id", userId).param("game", c.gameId()).param("n", n).param("ply", c.ply())
                .param("fen", c.fenBefore()).param("uci", c.uci()).param("class", c.classification())
                .param("price", c.price()).param("now", at(c.createdAt())).update();
    }

    // ── сохранённые партии ──

    private static final String PLAYED = """
            select distinct g.mode = 'vs_ai' as vs_ai, g.ai_level, g.rated,
                   (g.white_id = :id and g.result = '1-0') or (g.black_id = :id and g.result = '0-1') as won,
                   exists (select 1 from moves m where m.game_id = g.id and m.ply = 2) as two_plies,
                   g.finished_at >= :dayStart as today
            from games g
            where g.status = 'finished' and g.mode in ('online', 'vs_ai') and (g.white_id = :id or g.black_id = :id)
            """;

    /** Все законченные партии игрока; одинаковые для наград — одной строкой. */
    public List<Played> played(UUID userId, Instant dayStart) {
        return db.sql(PLAYED).param("id", userId).param("dayStart", at(dayStart))
                .query(ProgressRepository::played).list();
    }

    /** Законченная партия игрока; пусто — в его аккаунте такой нет. */
    public Optional<Played> played(UUID userId, UUID gameId, Instant dayStart) {
        return db.sql(PLAYED + " and g.id = :game").param("id", userId).param("dayStart", at(dayStart))
                .param("game", gameId).query(ProgressRepository::played).optional();
    }

    // ── настройки ──

    public Optional<String> settings(UUID userId) {
        return db.sql("select settings::text from account_settings where user_id = :id").param("id", userId)
                .query(String.class).optional();
    }

    public void saveSettings(UUID userId, String json, Instant now) {
        db.sql("""
                        insert into account_settings (user_id, settings, updated_at)
                        values (:id, cast(:json as jsonb), :now)
                        on conflict (user_id) do update set settings = excluded.settings, updated_at = excluded.updated_at
                        """)
                .param("id", userId).param("json", json).param("now", at(now)).update();
    }

    private static PlayerProgress progress(ResultSet rs, int row) throws SQLException {
        PlayerProgress p = new PlayerProgress(rs.getObject("user_id", UUID.class));
        p.revision = rs.getLong("revision");
        p.brains = rs.getInt("brains");
        p.boardSkin = rs.getString("board_skin");
        p.pieceSkin = rs.getString("piece_skin");
        p.backgroundSkin = rs.getString("background_skin");
        p.bonusDay = rs.getInt("bonus_day");
        p.lastBonusDate = rs.getObject("last_bonus_date", LocalDate.class);
        p.timeZone = rs.getString("time_zone");
        p.timeZoneSetAt = instant(rs, "time_zone_set_at");
        p.today = rs.getObject("today", LocalDate.class);
        p.dayStartedAt = instant(rs, "day_started_at");
        p.importedAt = instant(rs, "imported_at");
        return p;
    }

    private static Quest quest(ResultSet rs, int row) throws SQLException {
        return new Quest(rs.getObject("day", LocalDate.class), rs.getString("quest"), rs.getBoolean("claimed"),
                rs.getBoolean("carried"));
    }

    private static Played played(ResultSet rs, int row) throws SQLException {
        return new Played(rs.getBoolean("vs_ai"), rs.getObject("ai_level", Integer.class), rs.getBoolean("rated"),
                rs.getBoolean("won"), rs.getBoolean("two_plies"), rs.getBoolean("today"));
    }

    private static Timestamp at(Instant instant) {
        return Timestamp.from(instant);
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        Timestamp t = rs.getTimestamp(column);
        return t == null ? null : t.toInstant();
    }
}
