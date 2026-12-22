package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doReturn;

import com.chesshuess.server.ai.ChessEngine;
import com.chesshuess.server.api.dto.TimeControlDto;
import com.chesshuess.server.domain.Game;
import com.chesshuess.server.domain.MatchSearch;
import com.chesshuess.server.repository.GameRepository;
import com.chesshuess.server.service.GameService;
import com.chesshuess.server.service.Matchmaker;
import com.chesshuess.server.service.OnlinePlayers;
import com.chesshuess.server.service.SearchService;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

/** Подстановка ИИ-игрока, когда живого соперника нет (CHE-196). Время и подбор двигает тест. */
@Import(ClockApiTest.FakeClockConfig.class)
@TestPropertySource(properties = {"app.clock.timer-enabled=false", "app.rated.enabled=true",
        ClockApiTest.NO_CHALLENGE_TIMER})
@ExtendWith(OutputCaptureExtension.class)
class AiMatchingTest extends IntegrationTest {

    static final TimeControlDto BLITZ = new TimeControlDto(300, 0);

    @Autowired
    ClockApiTest.MutableClock clock;
    @Autowired
    Matchmaker matchmaker;
    @Autowired
    SearchService searches;
    @Autowired
    GameService service;
    @Autowired
    GameRepository games;
    @Autowired
    JdbcTemplate jdbc;
    @MockitoSpyBean
    OnlinePlayers online;
    @MockitoSpyBean
    ChessEngine engine;

    @BeforeEach
    void freshPool() {
        jdbc.update("delete from match_searches");
        jdbc.update("delete from games where white_id in (select user_id from ai_players) "
                + "or black_id in (select user_id from ai_players)");
        jdbc.update("update users u set rating = a.anchor, rating_deviation = 60, last_rated_at = null "
                + "from ai_players a where a.user_id = u.id");
        doReturn(true).when(online).isSubscribed(any());
    }

    @Test
    void searchTimeIsRandomAndLongerForStrongPlayers() {
        List<Double> usual = searchTimes(1200);
        assertThat(usual).allMatch(s -> s >= 4 && s <= 30);
        assertThat(average(usual)).isCloseTo(13.5, within(1.0));
        assertThat(new HashSet<>(usual)).hasSizeGreaterThan(200);
        assertThat(average(searchTimes(1599))).isCloseTo(13.5, within(1.0));
        assertThat(average(searchTimes(1600))).isCloseTo(16.9, within(1.2));
        assertThat(average(searchTimes(2200))).isCloseTo(20.2, within(1.4));
        assertThat(searchTimes(2201)).allMatch(s -> s == 60);
    }

    @Test
    void aiComesOnlyWhenTheSearchTimeIsOverAndHumanIsAlwaysFirst() {
        UUID me = search(1300);
        clock.advance(Duration.ofMillis(3_999));
        matchmaker.run();
        assertThat(opponent(me)).isEmpty();

        // У обоих время вышло, но они подходят друг другу.
        UUID human = search(1350);
        clock.advance(Duration.ofSeconds(30));
        matchmaker.run();
        assertThat(opponent(me)).contains(human);

        UUID alone = search(1300);
        clock.advance(Duration.ofSeconds(30));
        matchmaker.run();
        UUID ai = opponent(alone).orElseThrow();
        assertThat(rating(ai)).isBetween(1250, 1350);
        assertThat(isAi(ai)).isTrue();
        assertThat(searches.state(alone).search()).isNull();
        Game g = games.findById(searches.state(alone).gameId()).orElseThrow();
        assertThat(g.isRated()).isTrue();
        assertThat(g.getTimeInitialSec()).isEqualTo(300);
    }

    @Test
    void windowGoesFiftyThenHundredThenHundredFifty(CapturedOutput log) {
        jdbc.update("update users set rating = 100 where is_ai");
        List<UUID> pool = jdbc.queryForList("select user_id from ai_players order by anchor limit 3", UUID.class);
        setRating(pool.get(0), 1449);
        setRating(pool.get(1), 1351);
        setRating(pool.get(2), 1301);
        UUID me = search(1300);
        for (UUID expected : List.of(pool.get(2), pool.get(1), pool.get(0))) {
            clock.advance(Duration.ofSeconds(61));
            matchmaker.run();
            assertThat(opponent(me)).contains(expected);
            // Соперник остаётся занят своей партией, игрок ищет снова.
            jdbc.update("update games set white_id = ?, black_id = ? where id = ?", account(1300), expected,
                    searches.state(me).gameId());
            searches.start(me, BLITZ);
        }
        // Свободных рядом нет: поиск продолжается, в логе предупреждение.
        clock.advance(Duration.ofSeconds(61));
        matchmaker.run();
        assertThat(opponent(me)).isEmpty();
        assertThat(searches.state(me).search()).isNotNull();
        assertThat(log).contains("ai-pool-empty");
    }

    @Test
    void skipsRecentOpponentsAndThoseWhoRefusedRematch() {
        jdbc.update("update users set rating = 100 where is_ai");
        List<UUID> pool = jdbc.queryForList("select user_id from ai_players order by anchor limit 7", UUID.class);
        pool.forEach(id -> setRating(id, 1300));
        UUID me = account(1300);
        List<UUID> met = new ArrayList<>();
        for (int i = 0; i < 7; i++) {
            met.add(playAi(me));
        }
        assertThat(new HashSet<>(met)).as("семь разных подряд").hasSize(7);
        // Все семь недавние: правило слабеет до последних пяти.
        assertThat(met.subList(0, 2)).contains(playAi(me));

        // Отказ в реванше навсегда, даже когда это единственный подходящий соперник.
        pool.subList(1, 7).forEach(id -> setRating(id, 100));
        jdbc.update("delete from games where white_id = ? or black_id = ?", me, me);
        UUID ai = playAi(me);
        assertThat(ai).isEqualTo(pool.getFirst());
        UUID last = jdbc.queryForObject("select id from games where white_id = ? or black_id = ?", UUID.class, me, me);
        service.rematch(last, me, "offer");
        assertThat(service.rematch(last, ai, "decline").rematchDeclined()).isTrue();
        jdbc.update("delete from games where white_id = ? or black_id = ?", me, me);
        searches.start(me, BLITZ);
        clock.advance(Duration.ofSeconds(61));
        matchmaker.run();
        assertThat(opponent(me)).isEmpty();
        searches.cancel(me);
        // Другому игроку он по-прежнему достаётся.
        assertThat(playAi(account(1300))).isEqualTo(ai);
    }

    @Test
    void ratingsOutsideThePoolStillGetAnOpponent() {
        assertThat(anchor(playAi(account(300)))).isLessThan(620);
        assertThat(rating(playAi(account(2300)))).isBetween(2100, 2200);
        UUID champion = account(2900);
        assertThat(anchor(playAi(champion))).isEqualTo(
                jdbc.queryForObject("select max(anchor) from ai_players", Integer.class));
    }

    /** Пул мал, игроков много, подбор идёт с двух сторон сразу: ни один ИИ-игрок не в двух партиях. */
    @Test
    void oneAiNeverPlaysTwoGames() throws Exception {
        jdbc.update("update users set rating = 100 where is_ai");
        jdbc.queryForList("select user_id from ai_players order by anchor limit 4", UUID.class)
                .forEach(id -> setRating(id, 1300));
        List<UUID> players = new ArrayList<>();
        for (int i = 0; i < 8; i++) {
            players.add(search(1300));
        }
        List<MatchSearch> waiting = players.stream()
                .map(id -> new MatchSearch(id, 300, 0, clock.instant(), clock.instant(), 1300)).toList();
        List<CompletableFuture<Void>> work = new ArrayList<>();
        for (int round = 0; round < 2; round++) {
            waiting.forEach(s -> work.add(CompletableFuture.runAsync(() -> searches.matchAi(s))));
        }
        CompletableFuture.allOf(work.toArray(CompletableFuture[]::new)).get();
        List<UUID> opponents = players.stream().map(this::opponent).flatMap(Optional::stream).toList();
        assertThat(opponents).hasSize(4).doesNotHaveDuplicates();
    }

    @Test
    void aiRatingIsPulledToItsAnchor() {
        UUID me = account(1300);
        UUID ai = jdbc.queryForObject("select user_id from ai_players where anchor > 1290 order by anchor limit 1",
                UUID.class);
        int anchor = anchor(ai);
        int before = rating(ai);
        lose(ai, me);
        int once = rating(ai);
        assertThat(once).isLessThan(before);
        jdbc.update("update users set rating = ?, rating_deviation = 60 where id = ?", anchor + 60, ai);
        jdbc.update("update users set rating = 1300, rating_deviation = 350 where id = ?", me);
        draw(ai, me);
        // Ничья почти равных: рейтинг отдал около 15% расстояния до якоря.
        assertThat(rating(ai)).isBetween(anchor + 43, anchor + 52);
        for (int i = 0; i < 40; i++) {
            lose(ai, me);
        }
        assertThat(rating(ai)).isBetween(anchor - 80, anchor);
        assertThat(jdbc.queryForObject("select rating_deviation from users where id = ?", Double.class, ai))
                .isGreaterThanOrEqualTo(60);
        jdbc.update("update users set rating = ? where id = ?", anchor + 500, ai);
        lose(ai, me);
        assertThat(rating(ai)).isEqualTo(anchor + 80);
        // Человек считается как обычно и растёт.
        assertThat(rating(me)).isGreaterThan(1400);
    }

    /** Пока реванш ждал ответа, игрок ушёл в новую партию: второй партии не будет. */
    @Test
    void rematchDoesNotStartASecondGame() {
        UUID a = account(1300);
        UUID b = account(1300);
        UUID first = games.save(Game.rated(a, b, 300, 0, clock.instant())).getId();
        service.resign(first, a);
        service.rematch(first, a, "offer");
        UUID current = games.save(Game.rated(a, account(1300), 300, 0, clock.instant())).getId();
        assertThat(service.rematch(first, b, "accept").rematchDeclined()).isTrue();
        assertThat(games.findActiveRatedIds(a)).containsExactly(current);
        assertThat(games.findActiveRatedIds(b)).isEmpty();
    }

    // ── помощники ──

    /** Партия с ИИ-игроком от поиска до сдачи человека; возвращает соперника, уже отдохнувшего. */
    private UUID playAi(UUID me) {
        int rating = rating(me);
        searches.start(me, BLITZ);
        clock.advance(Duration.ofSeconds(61));
        matchmaker.run();
        UUID ai = opponent(me).orElseThrow();
        assertThat(isAi(ai)).isTrue();
        int aiRating = rating(ai);
        service.resign(searches.state(me).gameId(), me);
        setRating(me, rating);
        setRating(ai, aiRating);
        clock.advance(Duration.ofSeconds(61));
        return ai;
    }

    private void lose(UUID loser, UUID winner) {
        service.resign(games.save(Game.rated(loser, winner, 300, 0, clock.instant())).getId(), loser);
    }

    private void draw(UUID a, UUID b) {
        UUID id = games.save(Game.rated(a, b, 300, 0, clock.instant())).getId();
        service.draw(id, a, "offer");
        service.draw(id, b, "accept");
    }

    private List<Double> searchTimes(int rating) {
        UUID me = account(rating);
        List<Double> out = new ArrayList<>();
        for (int i = 0; i < 300; i++) {
            searches.start(me, BLITZ);
            out.add(jdbc.queryForObject("select extract(epoch from ai_after - started_at)::float8 from match_searches "
                    + "where player_id = ?", Double.class, me));
            searches.cancel(me);
        }
        return out;
    }

    @Test
    void noAiPlayersWhileTheEngineIsDown() {
        UUID me = search(1200);
        clock.advance(Duration.ofSeconds(31));
        doReturn(false).when(engine).available();
        matchmaker.run();
        assertThat(opponent(me)).isEmpty();
        assertThat(searches.state(me).search()).isNotNull();
        doReturn(true).when(engine).available();
        matchmaker.run();
        assertThat(opponent(me)).hasValueSatisfying(o -> assertThat(isAi(o)).isTrue());
    }

    private static double average(List<Double> v) {
        return v.stream().mapToDouble(x -> x).average().orElseThrow();
    }

    private UUID search(int rating) {
        UUID id = account(rating);
        searches.start(id, BLITZ);
        return id;
    }

    private Optional<UUID> opponent(UUID me) {
        return Optional.ofNullable(searches.state(me).gameId()).map(id -> games.findById(id).orElseThrow())
                .map(g -> g.getWhiteId().equals(me) ? g.getBlackId() : g.getWhiteId());
    }

    private UUID account(int rating) {
        String name = "m_" + UUID.randomUUID().toString().substring(0, 8);
        UUID id = UUID.randomUUID();
        jdbc.update("insert into users (id, username, is_guest, email, password_hash, display_name, rating, "
                + "created_at, updated_at) values (?, ?, false, ?, 'x', 'Игрок', ?, now(), now())", id, name,
                name + "@example.com", rating);
        return id;
    }

    private void setRating(UUID id, int rating) {
        jdbc.update("update users set rating = ? where id = ?", rating, id);
    }

    private int rating(UUID id) {
        return jdbc.queryForObject("select rating from users where id = ?", Integer.class, id);
    }

    private int anchor(UUID ai) {
        return jdbc.queryForObject("select anchor from ai_players where user_id = ?", Integer.class, ai);
    }

    private boolean isAi(UUID id) {
        return Boolean.TRUE.equals(jdbc.queryForObject("select is_ai from users where id = ?", Boolean.class, id));
    }
}
