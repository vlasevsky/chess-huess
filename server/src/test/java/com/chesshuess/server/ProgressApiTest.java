package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;

import com.chesshuess.server.domain.Game;
import com.chesshuess.server.repository.GameRepository;
import com.chesshuess.server.service.GameService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.IntStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** contract v0.17 §3 «Прогресс игрока»: мозги, альбом, скины, награды, день и настройки. Время двигает тест. */
@Import(ClockApiTest.FakeClockConfig.class)
@TestPropertySource(properties = {"app.clock.timer-enabled=false", ClockApiTest.NO_CHALLENGE_TIMER})
class ProgressApiTest extends IntegrationTest {

    private static final String PROGRESS = "/api/v1/me/progress";
    private static final String CHECKS = "/api/v1/me/checks?gameId=";
    private static final String SETTINGS = "/api/v1/me/settings";
    private static final String FEN = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
    /** Мат в два хода: выиграли чёрные. */
    private static final List<String> FOOLS_MATE = List.of("f2f3", "e7e5", "g2g4", "d8h4");
    private static final List<Integer> SECRETS = List.of(2, 3, 9, 11, 12, 13, 14, 15, 16, 17, 19, 20);
    private static final List<String> TABLES = List.of("player_progress", "brain_operations", "player_monsters",
            "player_skins", "album_rewards", "daily_quests", "daily_puzzles", "move_checks", "progress_operations",
            "account_settings");

    private record Player(String token, UUID id) {
    }

    private record Reply(int status, JsonNode body) {
        String code() {
            return status == 200 ? "ok" : body.path("error").path("code").asText();
        }
    }

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper json;

    @Autowired
    ClockApiTest.MutableClock clock;

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    GameRepository games;

    @Autowired
    GameService service;

    /** Что бы ни делал тест, баланс каждого игрока равен сумме его журнала. */
    @AfterEach
    void balanceEqualsJournal() {
        assertThat(jdbc.queryForList("""
                select p.user_id from player_progress p
                where p.brains <> (select coalesce(sum(amount), 0) from brain_operations o where o.user_id = p.user_id)
                """)).isEmpty();
    }

    // ── состояние ──

    @Test
    void firstAccessCreatesProgress() throws Exception {
        LocalDate day = morning();
        Player me = account();
        JsonNode p = progress(me, "?timeZone=Europe/Minsk");
        assertThat(p).isEqualTo(json.readTree("""
                {"revision":2,"brains":50,
                 "monsters":[{"no":1,"obtainedAt":"%s","seen":true}],
                 "albumRewards":[],
                 "skins":{"owned":[{"category":"board","id":"cyan"},{"category":"pieces","id":"fluffy"},
                                   {"category":"background","id":"light"}],
                          "equipped":{"board":"cyan","pieces":"fluffy","background":"light"}},
                 "dailyBonus":{"day":1,"claimedToday":false},
                 "quests":{"done":[],"claimed":[],"carried":0},
                 "dailyPuzzle":{"difficulty":null,"hintUsed":false,"solved":false},
                 "today":"%s","nextDayAt":"%sT21:00:00Z","timeZone":"Europe/Minsk","importAvailable":true}
                """.formatted(clock.instant(), day, day)));
        // Чтение ничего не меняет, аватар монстра не открывает.
        call(me, HttpMethod.PATCH, "/api/v1/me", "{\"avatar\":7}");
        assertThat(progress(me)).isEqualTo(p);
    }

    @Test
    void guestsNeedAccount() throws Exception {
        Player guest = player(mvc.perform(MockMvcRequestBuilders.post("/api/v1/auth/guest"))
                .andReturn().getResponse().getContentAsString());
        assertThat(List.of(
                call(guest, HttpMethod.GET, PROGRESS, null),
                act(guest, "{\"type\":\"claim_bonus\"}"),
                act(guest, "{\"type\":\"buy_monster\",\"price\":100}"),
                call(guest, HttpMethod.GET, CHECKS + UUID.randomUUID(), null),
                call(guest, HttpMethod.GET, SETTINGS, null),
                call(guest, HttpMethod.PATCH, SETTINGS, "{\"premoves\":false}")))
                .allSatisfy(r -> {
                    assertThat(r.status()).isEqualTo(403);
                    assertThat(r.code()).isEqualTo("account_required");
                });
        assertThat(rows(guest)).isZero();
        assertThat(mvc.perform(MockMvcRequestBuilders.get(PROGRESS)).andReturn().getResponse().getStatus()).isEqualTo(401);
    }

    @Test
    void malformedActionsAreRejected() throws Exception {
        Player me = account();
        for (String bad : List.of("{\"type\":\"free_brains\"}", "{}", "null",
                "{\"type\":\"claim_quest\",\"quest\":\"draw\"}", "{\"type\":\"claim_quest\"}",
                "{\"type\":\"claim_album_reward\",\"step\":6}", "{\"type\":\"choose_puzzle\",\"difficulty\":\"insane\"}",
                "{\"type\":\"buy_monster\"}", buy("board", "wood", 0), buy("pieces", "slimes", 200), buy("sound", "cyan", 0),
                "{\"type\":\"equip_skin\",\"skin\":{\"category\":\"pieces\",\"id\":\"dino\"}}",
                "{\"type\":\"equip_skin\",\"skin\":{\"category\":\"board\"}}",
                "{\"type\":\"mark_seen\",\"monsters\":[21],\"albumRewards\":[]}",
                "{\"type\":\"mark_seen\",\"monsters\":[],\"albumRewards\":[7]}",
                check(UUID.randomUUID(), 0, FEN, "e7e5", 0), check(UUID.randomUUID(), 1, FEN, "e7", 0),
                check(UUID.randomUUID(), 1, FEN, "e7e5", 0).replace("best", "genius"))) {
            Reply r = act(me, bad);
            assertThat(r.status()).as(bad).isEqualTo(400);
            assertThat(r.code()).as(bad).isEqualTo("invalid_params");
        }
        assertThat(call(me, HttpMethod.POST, PROGRESS + "/actions",
                "{\"opId\":\"x\",\"action\":{\"type\":\"claim_bonus\"}}").code()).isEqualTo("invalid_params");
        assertThat(call(me, HttpMethod.GET, "/api/v1/me/checks", null).code()).isEqualTo("invalid_params");
        assertThat(progress(me).path("brains").asInt()).isEqualTo(50);
    }

    // ── магазин ──

    @Test
    void skinPricesMatchContract() throws Exception {
        List<Object[]> prices = List.of(
                new Object[] {"board", "classic", 50}, new Object[] {"board", "magic", 100},
                new Object[] {"board", "factory", 200}, new Object[] {"pieces", "workers", 100},
                new Object[] {"pieces", "aliens", 200}, new Object[] {"pieces", "dragons", 300},
                new Object[] {"background", "lab", 75}, new Object[] {"background", "space", 150},
                new Object[] {"background", "castle", 350});
        Player me = account();
        give(me, 1475);
        for (Object[] s : prices) {
            int price = (int) s[2];
            assertThat(act(me, buy((String) s[0], (String) s[1], price + 1)).code()).isEqualTo("price_changed");
            Reply r = act(me, buy((String) s[0], (String) s[1], price));
            assertThat(r.body().path("brains").asInt()).as(s[1].toString()).isEqualTo(-price);
            assertThat(r.body().path("progress").path("skins").path("equipped").path((String) s[0]).asText()).isEqualTo(s[1]);
        }
        JsonNode p = progress(me);
        assertThat(p.path("brains").asInt()).isZero();
        assertThat(p.path("skins").path("owned")).hasSize(12);
    }

    @Test
    void skinPurchaseErrorsChangeNothing() throws Exception {
        Player me = account();
        JsonNode before = progress(me);
        assertThat(act(me, buy("board", "magic", 100)).code()).isEqualTo("not_enough_brains");
        assertThat(act(me, buy("board", "stickers", 0)).code()).isEqualTo("not_available");
        assertThat(act(me, buy("board", "cyan", 0)).code()).isEqualTo("already_claimed");
        assertThat(act(me, equip("board", "classic")).code()).isEqualTo("not_available");
        assertThat(act(me, "{\"type\":\"buy_monster\",\"price\":100}").code()).isEqualTo("not_enough_brains");
        assertThat(act(me, "{\"type\":\"buy_monster\",\"price\":10}").code()).isEqualTo("price_changed");
        assertThat(progress(me)).isEqualTo(before);

        assertThat(act(me, buy("board", "classic", 50)).status()).isEqualTo(200);
        assertThat(act(me, buy("board", "classic", 50)).code()).isEqualTo("already_claimed");
        assertThat(act(me, equip("board", "cyan")).body().path("progress").path("skins").path("equipped").path("board")
                .asText()).isEqualTo("cyan");
    }

    @Test
    void monstersAreSecretAndNeverRepeat() throws Exception {
        Player me = account();
        give(me, 1200);
        List<Integer> bought = new ArrayList<>();
        for (int i = 0; i < SECRETS.size(); i++) {
            Reply r = act(me, "{\"type\":\"buy_monster\",\"price\":100}");
            assertThat(r.body().path("brains").asInt()).isEqualTo(-100);
            bought.add(r.body().path("monster").asInt());
        }
        assertThat(bought).containsExactlyInAnyOrderElementsOf(SECRETS);
        assertThat(act(me, "{\"type\":\"buy_monster\",\"price\":100}").code()).isEqualTo("not_available");
        assertThat(progress(me).path("brains").asInt()).isEqualTo(50);
    }

    // ── повторы и гонки ──

    @Test
    void repeatedRequestReturnsFirstAnswer() throws Exception {
        Player me = account();
        give(me, 200);
        String buy = "{\"type\":\"buy_monster\",\"price\":100}";
        UUID op = UUID.randomUUID();
        Reply first = act(me, op, buy);
        Reply again = act(me, op, buy);
        assertThat(again).isEqualTo(first);
        // Тот же ответ с прогрессом на сейчас, даже если с тех пор всё изменилось.
        act(me, "{\"type\":\"claim_bonus\"}");
        clock.advance(Duration.ofDays(29));
        Reply later = act(me, op, buy);
        assertThat(later.body().path("monster")).isEqualTo(first.body().path("monster"));
        assertThat(later.body().path("brains").asInt()).isEqualTo(-100);
        assertThat(later.body().path("progress").path("brains").asInt()).isEqualTo(155);
        assertThat(act(me, op, "{\"type\":\"claim_bonus\"}").code()).isEqualTo("invalid_params");
        // Свой opId у каждого игрока; неудачу не запоминаем.
        Player other = account();
        assertThat(act(other, op, buy).code()).isEqualTo("not_enough_brains");
        give(other, 100);
        assertThat(act(other, op, buy).status()).isEqualTo(200);
    }

    @Test
    void sameRequestSentTogetherRunsOnce() throws Exception {
        Player me = account();
        give(me, 450);
        UUID op = UUID.randomUUID();
        List<Reply> replies = together(6, i -> act(me, op, "{\"type\":\"buy_monster\",\"price\":100}"));
        assertThat(replies).allSatisfy(r -> {
            assertThat(r.status()).isEqualTo(200);
            assertThat(r.body().path("monster")).isEqualTo(replies.getFirst().body().path("monster"));
        });
        assertThat(progress(me).path("brains").asInt()).isEqualTo(400);
    }

    @Test
    void twoTabsGetOneRewardAndCannotOverspend() throws Exception {
        morning();
        Player me = account();
        // Первое обращение из нескольких вкладок разом: старт один.
        assertThat(together(6, i -> call(me, HttpMethod.GET, PROGRESS, null)))
                .allSatisfy(r -> assertThat(r.body().path("brains").asInt()).isEqualTo(50));

        assertThat(codes(together(6, i -> act(me, "{\"type\":\"claim_bonus\"}"))))
                .containsExactly("already_claimed", "already_claimed", "already_claimed", "already_claimed",
                        "already_claimed", "ok");
        act(me, "{\"type\":\"choose_puzzle\",\"difficulty\":\"hard\"}");
        assertThat(codes(together(4, i -> act(me, "{\"type\":\"solve_puzzle\"}"))))
                .containsExactly("already_claimed", "already_claimed", "already_claimed", "ok");
        assertThat(progress(me).path("brains").asInt()).isEqualTo(75);

        give(me, 75); // хватает на одну покупку из четырёх
        List<String> purchases = List.of("{\"type\":\"buy_monster\",\"price\":100}", buy("board", "magic", 100),
                buy("pieces", "workers", 100), "{\"type\":\"buy_monster\",\"price\":100}");
        assertThat(codes(together(4, i -> act(me, purchases.get(i)))))
                .containsExactly("not_enough_brains", "not_enough_brains", "not_enough_brains", "ok");
        assertThat(progress(me).path("brains").asInt()).isEqualTo(50);
    }

    /** Партии кончаются, пока оба игрока тратят и получают: никто никого не ждёт по кругу, ничего не теряется. */
    @Test
    void gamesAndActionsTogetherDoNotDeadlock() throws Exception {
        morning();
        Player a = account();
        Player b = account();
        for (int round = 0; round < 5; round++) {
            UUID casual = active(a, b, false);
            UUID rated = active(b, a, true);
            List<Reply> replies = together(6, i -> switch (i) {
                case 0 -> call(b, HttpMethod.POST, "/api/v1/games/" + casual + "/resign", "");
                case 1 -> call(a, HttpMethod.POST, "/api/v1/games/" + rated + "/resign", "");
                case 2, 3 -> act(a, check(casual, i, FEN, "a7a" + (i + 3), 0));
                default -> call(b, HttpMethod.GET, PROGRESS, null);
            });
            assertThat(replies).allSatisfy(r -> assertThat(r.status()).isIn(200, 409));
        }
        for (Player p : List.of(a, b)) {
            assertThat(texts(progress(p).path("quests").path("done"))).containsExactly("win", "friend");
            assertThat(monsters(progress(p))).containsExactly(1, 10);
        }
    }

    // ── день ──

    @Test
    void bonusSeriesPaysSevenDaysAndSurvivesGaps() throws Exception {
        morning();
        Player me = account();
        int[] rewards = {5, 5, 10, 10, 15, 20, 40, 5};
        for (int i = 0; i < rewards.length; i++) {
            assertThat(progress(me).path("dailyBonus").path("day").asInt()).isEqualTo(i % 7 + 1);
            Reply r = act(me, "{\"type\":\"claim_bonus\"}");
            assertThat(r.body().path("brains").asInt()).isEqualTo(rewards[i]);
            assertThat(r.body().path("monster").isNull()).isEqualTo(i != 6);
            if (i == 6) {
                assertThat(SECRETS).contains(r.body().path("monster").asInt());
            }
            assertThat(r.body().path("progress").path("dailyBonus").path("claimedToday").asBoolean()).isTrue();
            assertThat(act(me, "{\"type\":\"claim_bonus\"}").code()).isEqualTo("already_claimed");
            clock.advance(Duration.ofDays(i == 2 ? 3 : 1)); // пропуск серию не сбрасывает
        }
        assertThat(progress(me).path("brains").asInt()).isEqualTo(160);
    }

    @Test
    void grandRewardsComeWithoutMonsterWhenAllAreFound() throws Exception {
        morning();
        Player me = account();
        progress(me);
        SECRETS.forEach(no -> monster(me, no));
        jdbc.update("update player_progress set bonus_day = 7 where user_id = ?", me.id());
        Reply bonus = act(me, "{\"type\":\"claim_bonus\"}");
        assertThat(bonus.body().path("brains").asInt()).isEqualTo(40);
        assertThat(bonus.body().path("monster").isNull()).isTrue();
        act(me, "{\"type\":\"choose_puzzle\",\"difficulty\":\"hard\"}");
        Reply puzzle = act(me, "{\"type\":\"solve_puzzle\"}");
        assertThat(puzzle.body().path("brains").asInt()).isEqualTo(20);
        assertThat(puzzle.body().path("monster").isNull()).isTrue();
    }

    @Test
    void newDayStartsAtLocalMidnight() throws Exception {
        LocalDate day = morning();
        Player me = account();
        progress(me, "?timeZone=Europe/Minsk"); // UTC+3
        assertThat(act(me, "{\"type\":\"claim_bonus\"}").status()).isEqualTo(200);
        clock.set(day.atTime(20, 59, 59).toInstant(ZoneOffset.UTC));
        assertThat(act(me, "{\"type\":\"claim_bonus\"}").code()).isEqualTo("already_claimed");
        clock.set(day.atTime(21, 0).toInstant(ZoneOffset.UTC));
        JsonNode p = progress(me);
        assertThat(p.path("today").asText()).isEqualTo(day.plusDays(1).toString());
        assertThat(p.path("nextDayAt").asText()).isEqualTo(day.plusDays(1) + "T21:00:00Z");
        assertThat(act(me, "{\"type\":\"claim_bonus\"}").status()).isEqualTo(200);
    }

    @Test
    void timeZoneChangesOnceADayAndNeverRepeatsADay() throws Exception {
        LocalDate day = morning();
        Player me = account();
        assertThat(progress(me).path("timeZone").asText()).isEqualTo("UTC");
        for (String unknown : List.of("Mars/Base", "%2B03:00", "")) {
            assertThat(progress(me, "?timeZone=" + unknown).path("timeZone").asText()).isEqualTo("UTC");
        }
        JsonNode east = progress(me, "?timeZone=Pacific/Kiritimati"); // UTC+14
        assertThat(east.path("today").asText()).isEqualTo(day.plusDays(1).toString());
        assertThat(act(me, "{\"type\":\"claim_bonus\"}").status()).isEqualTo(200);

        clock.advance(Duration.ofHours(24).minusMillis(1));
        assertThat(progress(me, "?timeZone=Pacific/Honolulu").path("timeZone").asText()).isEqualTo("Pacific/Kiritimati");
        assertThat(act(me, "{\"type\":\"claim_bonus\"}").status()).isEqualTo(200); // там уже day + 2
        clock.advance(Duration.ofMillis(1));
        JsonNode west = progress(me, "?timeZone=Pacific/Honolulu"); // UTC-10, местная дата — day + 1
        assertThat(west.path("timeZone").asText()).isEqualTo("Pacific/Honolulu");
        assertThat(west.path("today").asText()).isEqualTo(day.plusDays(2).toString());
        assertThat(west.path("nextDayAt").asText()).isEqualTo(day.plusDays(3) + "T10:00:00Z");
        assertThat(act(me, "{\"type\":\"claim_bonus\"}").code()).isEqualTo("already_claimed");
        clock.advance(Duration.ofHours(24)); // местная дата догнала day + 2, она уже была
        assertThat(act(me, "{\"type\":\"claim_bonus\"}").code()).isEqualTo("already_claimed");
        clock.advance(Duration.ofHours(24));
        assertThat(act(me, "{\"type\":\"claim_bonus\"}").status()).isEqualTo(200);
    }

    // ── партии ──

    @Test
    void onlineGamesCompleteQuestsAndUnlockFriendMonster() throws Exception {
        morning();
        Player me = account();
        Player rival = account();
        service.resign(active(me, rival, false, 1), rival.id()); // один полуход не считается
        assertThat(progress(me).path("quests").path("done")).isEmpty();
        assertThat(monsters(progress(me))).containsExactly(1);
        assertThat(act(me, "{\"type\":\"claim_quest\",\"quest\":\"win\"}").code()).isEqualTo("not_available");

        service.resign(active(me, rival, true), rival.id()); // рейтинговая: победа, но не «с другом»
        assertThat(texts(progress(me).path("quests").path("done"))).containsExactly("win");
        assertThat(progress(rival).path("quests").path("done")).isEmpty();

        service.resign(active(me, rival, false), rival.id());
        JsonNode p = progress(me);
        assertThat(texts(p.path("quests").path("done"))).containsExactly("win", "friend");
        assertThat(p.path("monsters").get(1).path("no").asInt()).isEqualTo(10);
        assertThat(p.path("monsters").get(1).path("seen").asBoolean()).isFalse();
        assertThat(texts(progress(rival).path("quests").path("done"))).containsExactly("friend");

        assertThat(codes(together(3, i -> act(me, "{\"type\":\"claim_quest\",\"quest\":\"win\"}"))))
                .containsExactly("already_claimed", "already_claimed", "ok");
        p = progress(me);
        assertThat(p.path("brains").asInt()).isEqualTo(55);
        assertThat(texts(p.path("quests").path("claimed"))).containsExactly("win");
    }

    @Test
    void unclaimedQuestsArePaidOnceWhenDayChanges() throws Exception {
        morning();
        Player me = account();
        Player rival = account();
        service.resign(active(me, rival, false), rival.id());
        act(me, "{\"type\":\"claim_quest\",\"quest\":\"win\"}");
        assertThat(progress(me).path("quests").path("carried").asInt()).isZero();

        clock.advance(Duration.ofDays(2));
        // В полночь просыпаются обе вкладки: забранная награда не повторяется, забытая начисляется один раз.
        together(5, i -> i == 0 ? act(me, "{\"type\":\"claim_quest\",\"quest\":\"friend\"}")
                : call(me, HttpMethod.GET, PROGRESS, null));
        JsonNode p = progress(me);
        assertThat(p.path("brains").asInt()).isEqualTo(60);
        assertThat(p.path("quests")).isEqualTo(json.readTree("{\"done\":[],\"claimed\":[],\"carried\":5}"));
        clock.advance(Duration.ofDays(1));
        p = progress(me);
        assertThat(p.path("brains").asInt()).isEqualTo(60);
        assertThat(p.path("quests").path("carried").asInt()).isZero();
        assertThat(progress(rival).path("brains").asInt()).isEqualTo(55);
    }

    @Test
    void winsOverAiUnlockMonsters() throws Exception {
        morning();
        Player me = account();
        for (int level = 1; level <= 5; level++) {
            saveAi(me, UUID.randomUUID(), level, "w", "0-1", "checkmate", clock.instant()); // проиграл
        }
        assertThat(monsters(progress(me))).containsExactly(1);
        for (int level = 1; level <= 5; level++) {
            UUID id = UUID.randomUUID();
            // Вчерашняя победа открывает монстра, но сегодняшнюю задачу не закрывает.
            Instant at = clock.instant().minus(Duration.ofDays(1));
            assertThat(saveAi(me, id, level, "b", "0-1", "checkmate", at).status()).isEqualTo(200);
            assertThat(saveAi(me, id, level, "b", "0-1", "checkmate", at).status()).isEqualTo(200);
            assertThat(monsters(progress(me))).hasSize(level + 1).contains(level + 3);
        }
        assertThat(progress(me).path("quests").path("done")).isEmpty();
        saveAi(me, UUID.randomUUID(), 1, "b", "0-1", "checkmate", clock.instant());
        JsonNode p = progress(me);
        assertThat(texts(p.path("quests").path("done"))).containsExactly("win");
        assertThat(monsters(p)).containsExactly(1, 4, 5, 6, 7, 8);
        assertThat(jdbc.queryForObject("select rated_games from users where id = ?", Integer.class, me.id())).isZero();
    }

    @Test
    void forgedAiGameGivesNothing() throws Exception {
        Player me = account();
        JsonNode before = progress(me);
        // Проигранная партия под видом победы, победа из ничего и недопустимый ход.
        assertThat(saveAi(me, UUID.randomUUID(), 5, "w", "1-0", "checkmate", clock.instant()).code())
                .isEqualTo("invalid_params");
        String open = "{\"aiLevel\":5,\"color\":\"w\",\"timeControl\":null,\"moves\":[%s],\"result\":\"1-0\","
                + "\"endReason\":\"%s\",\"finishedAt\":\"" + clock.instant() + "\"}";
        for (String reason : List.of("checkmate", "resign", "timeout")) {
            assertThat(call(me, HttpMethod.PUT, "/api/v1/games/" + UUID.randomUUID(),
                    open.formatted("\"e2e4\",\"e7e5\"", reason)).code()).isEqualTo("invalid_params");
        }
        assertThat(call(me, HttpMethod.PUT, "/api/v1/games/" + UUID.randomUUID(),
                open.formatted("\"e2e5\"", "checkmate")).code()).isEqualTo("illegal_move");
        assertThat(progress(me)).isEqualTo(before);
    }

    @Test
    void brilliantMoveNeedsSavedWinOverAi() throws Exception {
        Player me = account();
        Player other = account();
        UUID win = UUID.randomUUID();
        UUID loss = UUID.randomUUID();
        assertThat(act(me, brilliant(win)).code()).isEqualTo("not_found");
        saveAi(me, win, 2, "b", "0-1", "checkmate", clock.instant());
        saveAi(me, loss, 2, "w", "0-1", "checkmate", clock.instant());
        UUID online = active(me, other, false);
        service.resign(online, other.id());

        assertThat(act(me, brilliant(loss)).code()).isEqualTo("not_available");
        assertThat(act(me, brilliant(online)).code()).isEqualTo("not_available");
        assertThat(act(other, brilliant(win)).code()).isEqualTo("not_found");
        assertThat(act(me, brilliant(win)).body().path("monster").asInt()).isEqualTo(18);
        Reply again = act(me, brilliant(win));
        assertThat(again.status()).isEqualTo(200);
        assertThat(again.body().path("monster").isNull()).isTrue();
    }

    /** Аккаунт старше прогресса: всё за сохранённые партии он получает при первом обращении. */
    @Test
    void oldAccountGetsMonstersForSavedGames() throws Exception {
        morning();
        Player me = account();
        Player rival = account();
        saveAi(me, UUID.randomUUID(), 3, "b", "0-1", "checkmate", clock.instant());
        service.resign(active(me, rival, false), me.id());
        jdbc.update("delete from player_progress where user_id = ?", me.id());
        JsonNode p = progress(me);
        assertThat(monsters(p)).containsExactly(1, 6, 10);
        assertThat(texts(p.path("quests").path("done"))).containsExactly("win", "friend");
        assertThat(p.path("brains").asInt()).isEqualTo(50);
    }

    // ── задача дня, альбом, проверка хода ──

    @Test
    void dailyPuzzleIsChosenAndRewardedOnce() throws Exception {
        morning();
        Player me = account();
        int brains = 50;
        for (String[] d : new String[][] {{"easy", "5"}, {"medium", "10"}, {"hard", "20"}}) {
            assertThat(act(me, "{\"type\":\"solve_puzzle\"}").code()).isEqualTo("not_available");
            assertThat(act(me, "{\"type\":\"use_puzzle_hint\"}").code()).isEqualTo("not_available");
            String choose = "{\"type\":\"choose_puzzle\",\"difficulty\":\"" + d[0] + "\"}";
            assertThat(act(me, choose).status()).isEqualTo(200);
            assertThat(act(me, choose).status()).isEqualTo(200);
            assertThat(act(me, choose.replace(d[0], "easy".equals(d[0]) ? "hard" : "easy")).code())
                    .isEqualTo("already_claimed");
            assertThat(act(me, "{\"type\":\"use_puzzle_hint\"}").status()).isEqualTo(200);
            assertThat(act(me, "{\"type\":\"use_puzzle_hint\"}").code()).isEqualTo("already_claimed");
            Reply solved = act(me, "{\"type\":\"solve_puzzle\"}");
            assertThat(solved.body().path("brains").asInt()).isEqualTo(Integer.parseInt(d[1]));
            assertThat(solved.body().path("monster").isNull()).isEqualTo(!"hard".equals(d[0]));
            assertThat(act(me, "{\"type\":\"solve_puzzle\"}").code()).isEqualTo("already_claimed");
            assertThat(act(me, "{\"type\":\"use_puzzle_hint\"}").code()).isEqualTo("not_available");
            brains += Integer.parseInt(d[1]);
            assertThat(solved.body().path("progress").path("brains").asInt()).isEqualTo(brains);
            assertThat(solved.body().path("progress").path("dailyPuzzle")).isEqualTo(json.readTree(
                    "{\"difficulty\":\"" + d[0] + "\",\"hintUsed\":true,\"solved\":true}"));
            clock.advance(Duration.ofDays(1));
        }
    }

    @Test
    void albumRewardsAreGivenOncePerStep() throws Exception {
        Player me = account();
        progress(me);
        List<Integer> rest = IntStream.rangeClosed(2, 20).boxed().toList();
        String[][] steps = {{"5", null, null}, {"10", "board", "stickers"}, {"15", "background", "album"},
                {"20", "pieces", "album"}};
        int found = 1;
        for (String[] s : steps) {
            int step = Integer.parseInt(s[0]);
            String claim = "{\"type\":\"claim_album_reward\",\"step\":" + step + "}";
            for (; found < step; found++) {
                assertThat(act(me, claim).code()).isEqualTo("not_available");
                monster(me, rest.get(found - 1));
            }
            List<Reply> replies = together(3, i -> act(me, claim));
            assertThat(codes(replies)).containsExactly("already_claimed", "already_claimed", "ok");
            JsonNode p = progress(me);
            assertThat(p.path("brains").asInt()).isEqualTo(100);
            if (s[1] != null) {
                assertThat(p.path("skins").path("owned").toString()).contains(json.writeValueAsString(
                        json.createObjectNode().put("category", s[1]).put("id", s[2])));
                assertThat(act(me, equip(s[1], s[2])).status()).isEqualTo(200);
            }
        }
        JsonNode p = act(me, "{\"type\":\"mark_seen\",\"monsters\":[2,3],\"albumRewards\":[5,20]}").body().path("progress");
        List<Integer> unseen = new ArrayList<>();
        p.path("albumRewards").forEach(r -> {
            if (!r.path("seen").asBoolean()) {
                unseen.add(r.path("step").asInt());
            }
        });
        assertThat(unseen).containsExactly(10, 15);
        assertThat(p.path("monsters").get(1).path("seen").asBoolean()).isTrue();
        assertThat(p.path("monsters").get(3).path("seen").asBoolean()).isFalse();
    }

    @Test
    void moveChecksGrowInPricePerGame() throws Exception {
        Player me = account();
        UUID game = UUID.randomUUID();
        int[] prices = {0, 1, 3, 5, 7, 10, 10, 10};
        for (int i = 0; i < prices.length; i++) {
            String uci = (char) ('a' + i) + "7" + (char) ('a' + i) + "5";
            assertThat(act(me, check(game, i + 1, FEN, uci, prices[i] + 1)).code()).isEqualTo("price_changed");
            assertThat(act(me, check(game, i + 1, FEN, uci, prices[i])).body().path("brains").asInt())
                    .isEqualTo(-prices[i]);
            // Тот же ход из той же позиции второй раз не оплачивается.
            Reply again = act(me, check(game, i + 1, FEN, uci, prices[i]));
            assertThat(again.status()).isEqualTo(200);
            assertThat(again.body().path("brains").asInt()).isZero();
        }
        assertThat(progress(me).path("brains").asInt()).isEqualTo(4);
        assertThat(act(me, check(game, 9, FEN, "g8f6", 10)).code()).isEqualTo("not_enough_brains");
        // В другой партии счёт свой. Две вкладки с одной ценой: вторая узнаёт, что цена выросла.
        UUID next = UUID.randomUUID();
        assertThat(codes(together(2, i -> act(me, check(next, 1, FEN, i == 0 ? "e7e5" : "d7d5", 0)))))
                .containsExactly("ok", "price_changed");

        JsonNode items = call(me, HttpMethod.GET, CHECKS + game, null).body().path("items");
        assertThat(items).hasSize(prices.length);
        assertThat(items.get(2)).isEqualTo(json.readTree("""
                {"gameId":"%s","ply":3,"fenBefore":"%s","uci":"c7c5","classification":"best","price":3,"createdAt":"%s"}
                """.formatted(game, FEN, items.get(2).path("createdAt").asText())));
        assertThat(call(account(), HttpMethod.GET, CHECKS + game, null).body().path("items")).isEmpty();
    }

    // ── настройки и удаление ──

    @Test
    void settingsAreMergedAndStrict() throws Exception {
        Player me = account();
        assertThat(call(me, HttpMethod.GET, SETTINGS, null).body().path("settings").isNull()).isTrue();
        assertThat(call(me, HttpMethod.PATCH, SETTINGS, "{\"autoQueen\":true}").body()).isEqualTo(json.readTree("""
                {"settings":{"showMoves":true,"autoQueen":true,"premoves":true,"notation":"figurine",
                             "showCoords":true,"pieceSet":"master-hall"}}"""));
        // Две вкладки меняют разное: не теряется ни одно.
        together(2, i -> call(me, HttpMethod.PATCH, SETTINGS,
                i == 0 ? "{\"notation\":\"ru\"}" : "{\"pieceSet\":\"cburnett\"}"));
        JsonNode s = call(me, HttpMethod.GET, SETTINGS, null).body().path("settings");
        assertThat(List.of(s.path("autoQueen").asBoolean(), s.path("notation").asText(), s.path("pieceSet").asText()))
                .containsExactly(true, "ru", "cburnett");
        for (String bad : List.of("{\"sound\":true}", "{\"premoves\":1}", "{\"premoves\":null}",
                "{\"notation\":\"en\"}", "[]")) {
            assertThat(call(me, HttpMethod.PATCH, SETTINGS, bad).code()).as(bad).isEqualTo("invalid_params");
        }
        assertThat(call(me, HttpMethod.GET, SETTINGS, null).body().path("settings")).isEqualTo(s);
    }

    @Test
    void deletingAccountErasesProgress() throws Exception {
        morning();
        Player me = account();
        Player rival = account();
        give(me, 100);
        monster(me, 2);
        monster(me, 3);
        monster(me, 9);
        saveAi(me, UUID.randomUUID(), 1, "b", "0-1", "checkmate", clock.instant());
        act(me, "{\"type\":\"claim_album_reward\",\"step\":5}");
        act(me, buy("board", "classic", 50));
        act(me, "{\"type\":\"choose_puzzle\",\"difficulty\":\"easy\"}");
        act(me, check(UUID.randomUUID(), 1, FEN, "e7e5", 0));
        call(me, HttpMethod.PATCH, SETTINGS, "{\"premoves\":false}");
        assertThat(TABLES).allSatisfy(t -> assertThat(rows(me, t)).as(t).isPositive());
        active(me, rival, false); // сдаётся при удалении: сопернику засчитано, прогресс удалённого не воскресает

        List<Reply> replies = together(4, i -> i == 0 ? call(me, HttpMethod.DELETE, "/api/v1/me", null)
                : act(me, "{\"type\":\"claim_bonus\"}"));
        assertThat(replies.getFirst().status()).isEqualTo(204);
        assertThat(TABLES).allSatisfy(t -> assertThat(rows(me, t)).as(t).isZero());
        assertThat(jdbc.queryForObject("select count(*) from users where id = ?", Integer.class, me.id())).isEqualTo(1);
        assertThat(act(me, "{\"type\":\"claim_bonus\"}").code()).isEqualTo("unauthorized");
        assertThat(texts(progress(rival).path("quests").path("done"))).containsExactly("win", "friend");
    }

    // ── помощники ──

    /** Переводит часы на 11:00 UTC следующего дня: до полуночи во всех поясах тестов далеко. */
    private LocalDate morning() {
        LocalDate day = LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC).plusDays(1);
        clock.set(day.atTime(11, 0).toInstant(ZoneOffset.UTC));
        return day;
    }

    private static String buy(String category, String id, int price) {
        return "{\"type\":\"buy_skin\",\"skin\":{\"category\":\"%s\",\"id\":\"%s\"},\"price\":%d}"
                .formatted(category, id, price);
    }

    private static String equip(String category, String id) {
        return "{\"type\":\"equip_skin\",\"skin\":{\"category\":\"%s\",\"id\":\"%s\"}}".formatted(category, id);
    }

    private static String brilliant(UUID game) {
        return "{\"type\":\"brilliant_move\",\"gameId\":\"" + game + "\"}";
    }

    private static String check(UUID game, int ply, String fen, String uci, int price) {
        return """
                {"type":"pay_check","gameId":"%s","ply":%d,"fenBefore":"%s","uci":"%s","classification":"best","price":%d}"""
                .formatted(game, ply, fen, uci, price);
    }

    private void give(Player p, int brains) throws Exception {
        progress(p);
        jdbc.update("insert into brain_operations (user_id, amount, reason, ref, created_at) "
                + "values (?, ?, 'purchase', ?, now())", p.id(), brains, UUID.randomUUID().toString());
        jdbc.update("update player_progress set brains = brains + ? where user_id = ?", brains, p.id());
    }

    private void monster(Player p, int no) {
        jdbc.update("insert into player_monsters (user_id, monster_no, source, obtained_at, seen) "
                + "values (?, ?, 'shop', now(), false)", p.id(), no);
    }

    private long rows(Player p) {
        return TABLES.stream().mapToLong(t -> rows(p, t)).sum();
    }

    private long rows(Player p, String table) {
        return jdbc.queryForObject("select count(*) from " + table + " where user_id = ?", Long.class, p.id());
    }

    private UUID active(Player white, Player black, boolean rated) {
        return active(white, black, rated, 2);
    }

    /** Идущая партия без часов (рейтинговая — с часами), в которой сделано {@code plies} полуходов. */
    private UUID active(Player white, Player black, boolean rated, int plies) {
        Instant now = clock.instant();
        Game g = rated ? Game.rated(white.id(), black.id(), 300, 0, now)
                : Game.started(UUID.randomUUID(), white.id(), white.id(), black.id(), null, null, now);
        UUID id = games.save(g).getId();
        List<String> ucis = List.of("e2e4", "e7e5");
        for (int ply = 1; ply <= plies; ply++) {
            service.move(id, ply % 2 == 1 ? white.id() : black.id(), ucis.get(ply - 1), ply);
        }
        return id;
    }

    private Reply saveAi(Player p, UUID id, int level, String color, String result, String reason, Instant at)
            throws Exception {
        return call(p, HttpMethod.PUT, "/api/v1/games/" + id, """
                {"aiLevel":%d,"color":"%s","timeControl":null,"moves":%s,"result":"%s","endReason":"%s","finishedAt":"%s"}"""
                .formatted(level, color, json.writeValueAsString(FOOLS_MATE), result, reason, at));
    }

    private JsonNode progress(Player p) throws Exception {
        return progress(p, "");
    }

    private JsonNode progress(Player p, String query) throws Exception {
        Reply r = call(p, HttpMethod.GET, PROGRESS + query, null);
        assertThat(r.status()).isEqualTo(200);
        return r.body();
    }

    private static List<Integer> monsters(JsonNode progress) {
        List<Integer> out = new ArrayList<>();
        progress.path("monsters").forEach(m -> out.add(m.path("no").asInt()));
        return out;
    }

    private static List<String> texts(JsonNode array) {
        List<String> out = new ArrayList<>();
        array.forEach(n -> out.add(n.asText()));
        return out;
    }

    private static List<String> codes(List<Reply> replies) {
        return replies.stream().map(Reply::code).sorted().toList();
    }

    private interface Task {
        Reply run(int i) throws Exception;
    }

    /** Запускает {@code n} запросов одновременно. */
    private static List<Reply> together(int n, Task task) throws Exception {
        CountDownLatch start = new CountDownLatch(1);
        try (ExecutorService pool = Executors.newFixedThreadPool(n)) {
            List<Future<Reply>> all = IntStream.range(0, n).mapToObj(i -> pool.submit((Callable<Reply>) () -> {
                start.await();
                return task.run(i);
            })).toList();
            start.countDown();
            List<Reply> out = new ArrayList<>();
            for (Future<Reply> f : all) {
                out.add(f.get());
            }
            return out;
        }
    }

    private Reply act(Player p, String action) throws Exception {
        return act(p, UUID.randomUUID(), action);
    }

    private Reply act(Player p, UUID opId, String action) throws Exception {
        return call(p, HttpMethod.POST, PROGRESS + "/actions", "{\"opId\":\"" + opId + "\",\"action\":" + action + "}");
    }

    private Reply call(Player p, HttpMethod method, String url, String body) throws Exception {
        MockHttpServletRequestBuilder req = MockMvcRequestBuilders.request(method, java.net.URI.create(url))
                .header("Authorization", "Bearer " + p.token());
        if (body != null && !body.isEmpty()) {
            req.contentType(MediaType.APPLICATION_JSON).content(body);
        }
        var res = mvc.perform(req).andReturn().getResponse();
        String text = res.getContentAsString();
        return new Reply(res.getStatus(), text.isEmpty() ? json.nullNode() : json.readTree(text));
    }

    private Player account() throws Exception {
        String name = "p_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        return player(mvc.perform(MockMvcRequestBuilders.post("/api/v1/auth/register").header("X-Real-IP", name)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"%s@example.com\",\"password\":\"secret123\",\"username\":\"%s\"}"
                        .formatted(name, name))).andReturn().getResponse().getContentAsString());
    }

    private Player player(String body) throws Exception {
        JsonNode t = json.readTree(body);
        return new Player(t.path("accessToken").asText(), UUID.fromString(t.path("profile").path("id").asText()));
    }
}
