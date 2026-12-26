package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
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
import java.util.function.Consumer;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** contract §3 «Перенос прогресса гостя»: предрасчёт, перенос, повторы и границы. Время двигает тест. */
@Import(ClockApiTest.FakeClockConfig.class)
@TestPropertySource(properties = {"app.clock.timer-enabled=false", ClockApiTest.NO_CHALLENGE_TIMER})
class GuestImportApiTest extends IntegrationTest {

    private static final String PROGRESS = "/api/v1/me/progress";
    private static final String IMPORT = PROGRESS + "/import";
    private static final String CLAIM_BONUS = "{\"type\":\"claim_bonus\"}";
    private static final ObjectMapper JSON = new ObjectMapper();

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
    ClockApiTest.MutableClock clock;

    @Autowired
    JdbcTemplate jdbc;

    /** Что бы ни делал тест, баланс каждого игрока равен сумме его журнала. */
    @AfterEach
    void balanceEqualsJournal() {
        assertThat(jdbc.queryForList("""
                select p.user_id from player_progress p
                where p.brains <> (select coalesce(sum(amount), 0) from brain_operations o where o.user_id = p.user_id)
                """)).isEmpty();
    }

    // ── расчёт ──

    static Stream<Arguments> examples() throws Exception {
        JsonNode file = JSON.readTree(Files.readString(Path.of("..", "fixtures", "guest-import.json")));
        List<Arguments> out = new ArrayList<>();
        for (JsonNode c : file.path("cases")) {
            ObjectNode guest = file.path("defaults").path("guest").deepCopy();
            ObjectNode account = file.path("defaults").path("account").deepCopy();
            guest.setAll((ObjectNode) c.path("guest"));
            account.setAll((ObjectNode) c.path("account"));
            out.add(Arguments.of(c.path("name").asText(), guest, account, c.path("expect")));
        }
        return out.stream();
    }

    /** Общие с вебом примеры: предрасчёт верный, а перенос даёт ровно то, что он обещал. */
    @ParameterizedTest(name = "{0}")
    @MethodSource("examples")
    void matchesContractExamples(String name, JsonNode g, JsonNode account, JsonNode expect) throws Exception {
        Player me = account();
        arrange(me, account);
        JsonNode before = progress(me);
        ObjectNode guest = guest(x -> {
            ObjectNode brains = (ObjectNode) x.path("brains");
            for (String field : List.of("balance", "startBalance", "testGranted", "testUnknown")) {
                brains.set(field, g.path(field));
            }
            x.set("monsters", g.path("monsters"));
            ((ObjectNode) x.path("skins")).set("owned", g.path("skins"));
            ((ObjectNode) x.path("dailyBonus")).set("day", g.path("bonusDay"));
        });

        assertThat(preview(me, guest).body()).isEqualTo(expect);
        assertThat(progress(me)).isEqualTo(before);

        Reply r = send(me, UUID.randomUUID(), guest, expect.path("brains").asInt());
        String status = expect.path("status").asText();
        if ("used".equals(status)) {
            assertThat(r.status()).isEqualTo(409);
            assertThat(r.code()).isEqualTo("already_imported");
        } else {
            assertThat(r.body().path("import")).isEqualTo(expect);
        }
        JsonNode after = progress(me);
        if (!"ready".equals(status)) {
            assertThat(after).isEqualTo(before);
            return;
        }
        assertThat(r.body().path("progress")).isEqualTo(after);
        assertThat(after.path("importAvailable").asBoolean()).isFalse();
        assertThat(after.path("revision").asLong()).isGreaterThan(before.path("revision").asLong());
        assertThat(after.path("brains")).isEqualTo(expect.path("balanceAfter"));
        assertThat(after.path("dailyBonus").path("day")).isEqualTo(expect.path("bonusDay"));
        assertThat(monsters(after)).containsExactlyInAnyOrderElementsOf(
                Stream.concat(monsters(before).stream(), nodes(expect.path("monsters")).map(JsonNode::asInt)).toList());
        assertThat(nodes(after.path("skins").path("owned"))).containsExactlyInAnyOrderElementsOf(Stream.concat(
                nodes(before.path("skins").path("owned")), nodes(expect.path("skins"))).toList());
    }

    /** Огромные числа не переполняются и не превращаются в мозги. */
    @Test
    void hugeNumbersAreClamped() throws Exception {
        long max = 9_007_199_254_740_991L;
        Player me = account();
        ObjectNode g = guest(x -> ((ObjectNode) x.path("brains")).put("balance", 0).put("testGranted", max));
        assertThat(preview(me, g).body().path("status").asText()).isEqualTo("empty");
        g = guest(x -> ((ObjectNode) x.path("brains")).put("balance", max));
        assertThat(preview(me, g).body().path("brains").asInt()).isEqualTo(1000);
    }

    // ── один раз ──

    @Test
    void repeatReturnsFirstAnswerForever() throws Exception {
        morning();
        Player me = account();
        ObjectNode guest = guest(x -> {
            ((ObjectNode) x.path("brains")).put("balance", 65);
            ((ArrayNode) x.path("monsters")).add(9);
        });
        UUID op = UUID.randomUUID();
        Reply first = send(me, op, guest, 65);
        assertThat(first.body().path("import").path("balanceAfter").asInt()).isEqualTo(65);
        assertThat(send(me, op, guest, 65)).isEqualTo(first);

        clock.advance(Duration.ofDays(400));
        act(me, CLAIM_BONUS); // чистит старые opId действий, переноса это не касается
        Reply later = send(me, op, guest, 65);
        assertThat(later.body().path("import")).isEqualTo(first.body().path("import"));
        assertThat(later.body().path("progress")).isEqualTo(progress(me));
        assertThat(later.body().path("progress").path("brains").asInt()).isEqualTo(70);

        // Другой гость в тот же аккаунт уже не переносится.
        ObjectNode richer = guest(x -> ((ObjectNode) x.path("brains")).put("balance", 900));
        assertThat(send(me, UUID.randomUUID(), richer, 850).code()).isEqualTo("already_imported");
        assertThat(preview(me, richer).body()).isEqualTo(JSON.readTree(
                "{\"status\":\"used\",\"monsters\":[],\"skins\":[],\"brains\":0,\"balanceAfter\":70,\"bonusDay\":2}"));
        assertThat(progress(me).path("brains").asInt()).isEqualTo(70);
    }

    @Test
    void twoTabsImportOnce() throws Exception {
        ObjectNode guest = guest(x -> ((ObjectNode) x.path("brains")).put("balance", 65));
        Player same = account();
        progress(same); // иначе запросы выстроит в очередь создание прогресса
        UUID op = UUID.randomUUID();
        List<Reply> repeats = together(6, i -> send(same, op, guest, 65));
        assertThat(repeats).allSatisfy(r -> assertThat(r).isEqualTo(repeats.getFirst()));
        assertThat(progress(same).path("brains").asInt()).isEqualTo(65);

        Player other = account();
        progress(other);
        assertThat(together(6, i -> send(other, UUID.randomUUID(), guest, 65)).stream().map(Reply::code).sorted())
                .containsExactly("already_imported", "already_imported", "already_imported", "already_imported",
                        "already_imported", "ok");
        assertThat(progress(other).path("brains").asInt()).isEqualTo(65);
    }

    /** Подарок забрали между предрасчётом и переносом: аккаунт уже не новый, сумма другая. */
    @Test
    void changedAmountIsNotImported() throws Exception {
        morning();
        Player me = account();
        ObjectNode guest = guest(x -> ((ObjectNode) x.path("brains")).put("balance", 65));
        assertThat(preview(me, guest).body().path("brains").asInt()).isEqualTo(65);
        act(me, CLAIM_BONUS);
        JsonNode before = progress(me);
        UUID op = UUID.randomUUID();
        Reply r = send(me, op, guest, 65);
        assertThat(r.status()).isEqualTo(409);
        assertThat(r.code()).isEqualTo("import_changed");
        assertThat(progress(me)).isEqualTo(before);

        JsonNode again = preview(me, guest).body();
        assertThat(again.path("brains").asInt()).isEqualTo(15);
        assertThat(send(me, op, guest, 15).body().path("import")).isEqualTo(again);
        assertThat(progress(me).path("brains").asInt()).isEqualTo(70);
    }

    /** Аккаунт старше прогресса и переноса: первый же запрос — перенос. */
    @Test
    void oldAccountImportsOnFirstVisit() throws Exception {
        Player me = account();
        jdbc.update("delete from player_progress where user_id = ?", me.id());
        ObjectNode guest = guest(x -> ((ObjectNode) x.path("brains")).put("balance", 65));
        assertThat(send(me, UUID.randomUUID(), guest, 65).body().path("progress").path("brains").asInt()).isEqualTo(65);
        assertThat(jdbc.queryForList("select reason || ':' || amount from brain_operations where user_id = ? order by id",
                String.class, me.id())).containsExactly("start:50", "guest_import:15");
    }

    // ── состав переноса ──

    @Test
    void albumRewardsAreNotGivenTwice() throws Exception {
        Player me = account();
        ObjectNode guest = guest(x -> {
            ((ObjectNode) x.path("brains")).put("balance", 100);
            IntStream.rangeClosed(2, 10).forEach(((ArrayNode) x.path("monsters"))::add);
            ((ArrayNode) x.path("albumRewards")).add(5);
        });
        JsonNode p = send(me, UUID.randomUUID(), guest, 100).body().path("progress");
        assertThat(p.path("albumRewards")).hasSize(1);
        assertThat(p.path("albumRewards").get(0).path("step").asInt()).isEqualTo(5);
        assertThat(p.path("albumRewards").get(0).path("seen").asBoolean()).isTrue();
        assertThat(nodes(p.path("monsters"))).allSatisfy(m -> assertThat(m.path("seen").asBoolean()).isTrue());
        assertThat(act(me, "{\"type\":\"claim_album_reward\",\"step\":5}").code()).isEqualTo("already_claimed");
        assertThat(act(me, "{\"type\":\"claim_album_reward\",\"step\":10}").code()).isEqualTo("ok");
        assertThat(progress(me).path("brains").asInt()).isEqualTo(100);
    }

    @Test
    void bonusClaimedByGuestTodayIsNotClaimedAgain() throws Exception {
        LocalDate today = morning();
        for (String date : List.of(today.toString(), today.plusDays(300).toString())) {
            Player me = account();
            JsonNode p = send(me, UUID.randomUUID(), guest(x -> bonus(x, 4, date)), 50).body().path("progress");
            assertThat(p.path("dailyBonus")).isEqualTo(JSON.readTree("{\"day\":4,\"claimedToday\":true}"));
            assertThat(act(me, CLAIM_BONUS).code()).isEqualTo("already_claimed");
        }
        // Дата из будущего обрезана до сегодняшней: завтра подарок снова доступен. Вчерашняя не мешает.
        Player me = account();
        send(me, UUID.randomUUID(), guest(x -> bonus(x, 4, today.minusDays(1).toString())), 50);
        assertThat(act(me, CLAIM_BONUS).body().path("brains").asInt()).isEqualTo(10);
        Player future = account();
        send(future, UUID.randomUUID(), guest(x -> bonus(x, 4, today.plusDays(300).toString())), 50);
        clock.advance(Duration.ofDays(1));
        assertThat(act(future, CLAIM_BONUS).code()).isEqualTo("ok");
        // Подарок, полученный в аккаунте сегодня, старая дата гостя не отменяет.
        Player claimed = account();
        act(claimed, CLAIM_BONUS);
        send(claimed, UUID.randomUUID(), guest(x -> bonus(x, 6, today.minusDays(1).toString())), 0);
        assertThat(act(claimed, CLAIM_BONUS).code()).isEqualTo("already_claimed");
    }

    @Test
    void todayQuestsAndPuzzleAreMerged() throws Exception {
        LocalDate today = morning();
        Consumer<ObjectNode> daily = x -> {
            ((ArrayNode) x.path("monsters")).add(9);
            x.set("quests", JSON.createObjectNode().put("date", today.toString())
                    .<ObjectNode>set("done", JSON.createArrayNode().add("win").add("friend"))
                    .set("claimed", JSON.createArrayNode().add("win")));
            x.set("dailyPuzzle", puzzle(today, "hard", true, true));
        };
        Player me = account();
        JsonNode p = send(me, UUID.randomUUID(), guest(daily), 50).body().path("progress");
        assertThat(p.path("quests")).isEqualTo(JSON.readTree(
                "{\"done\":[\"win\",\"friend\"],\"claimed\":[\"win\"],\"carried\":0}"));
        assertThat(p.path("dailyPuzzle")).isEqualTo(JSON.readTree(
                "{\"difficulty\":\"hard\",\"hintUsed\":true,\"solved\":true}"));
        assertThat(act(me, "{\"type\":\"solve_puzzle\"}").code()).isEqualTo("already_claimed");
        assertThat(act(me, "{\"type\":\"claim_quest\",\"quest\":\"win\"}").code()).isEqualTo("already_claimed");
        assertThat(act(me, "{\"type\":\"claim_quest\",\"quest\":\"friend\"}").code()).isEqualTo("ok");
        clock.advance(Duration.ofDays(1)); // забранное гостем на следующий день не доплачивается
        assertThat(progress(me).path("brains").asInt()).isEqualTo(55);

        // Задача, выбранная в аккаунте, остаётся, но решённой считается. Данные гостя теперь за вчера — пропускаются.
        Player chosen = account();
        act(chosen, "{\"type\":\"choose_puzzle\",\"difficulty\":\"easy\"}");
        p = send(chosen, UUID.randomUUID(), guest(daily.andThen(
                x -> x.set("dailyPuzzle", puzzle(today.plusDays(1), "hard", false, true)))), 50).body().path("progress");
        assertThat(p.path("dailyPuzzle")).isEqualTo(JSON.readTree(
                "{\"difficulty\":\"easy\",\"hintUsed\":false,\"solved\":true}"));
        assertThat(p.path("quests").path("done")).isEmpty();
    }

    @Test
    void onlyNewAccountPutsOnGuestSkins() throws Exception {
        Consumer<ObjectNode> dressed = x -> {
            ((ObjectNode) x.path("brains")).put("testGranted", 0);
            ((ArrayNode) x.path("skins").path("owned")).add(skin("board", "magic")).add(skin("pieces", "album"));
            // Фон не куплен: такое может прислать только испорченное сохранение.
            ((ObjectNode) x.path("skins")).set("equipped", equipped("magic", "album", "castle"));
        };
        Player fresh = account();
        assertThat(send(fresh, UUID.randomUUID(), guest(dressed), 50).body().path("progress").path("skins")
                .path("equipped")).isEqualTo(equipped("magic", "album", "light"));

        Player tested = account(); // купленное за тестовые мозги не перенеслось и не надето
        assertThat(send(tested, UUID.randomUUID(), guest(dressed.andThen(
                x -> ((ObjectNode) x.path("brains")).put("testGranted", 10))), 40).body().path("progress").path("skins")
                .path("equipped")).isEqualTo(equipped("cyan", "album", "light"));

        Player existing = account();
        act(existing, CLAIM_BONUS);
        JsonNode p = send(existing, UUID.randomUUID(), guest(dressed), 0).body().path("progress").path("skins");
        assertThat(p.path("owned")).hasSize(5);
        assertThat(p.path("equipped")).isEqualTo(equipped("cyan", "fluffy", "light"));
    }

    // ── кто и что может прислать ──

    @Test
    void guestsNeedAccount() throws Exception {
        Player guest = player(mvc.perform(MockMvcRequestBuilders.post("/api/v1/auth/guest"))
                .andReturn().getResponse().getContentAsString());
        assertThat(List.of(preview(guest, guest(x -> { })), send(guest, UUID.randomUUID(), guest(x -> { }), 0)))
                .allSatisfy(r -> {
                    assertThat(r.status()).isEqualTo(403);
                    assertThat(r.code()).isEqualTo("account_required");
                });
    }

    @Test
    void malformedProgressIsRejectedWhole() throws Exception {
        Player me = account();
        JsonNode before = progress(me);
        List<Consumer<ObjectNode>> bad = new ArrayList<>(List.of(
                x -> ((ArrayNode) x.path("monsters")).add(21),
                x -> ((ArrayNode) x.path("monsters")).add(0),
                x -> ((ArrayNode) x.path("monsters")).addNull(),
                x -> IntStream.range(0, 100).forEach(i -> ((ArrayNode) x.path("monsters")).add(9)),
                x -> ((ArrayNode) x.path("skins").path("owned")).add(skin("board", "wood")),
                x -> ((ArrayNode) x.path("skins").path("owned")).add(skin("pieces", "cyan")),
                x -> ((ArrayNode) x.path("skins").path("owned")).add(skin("sound", "cyan")),
                x -> ((ArrayNode) x.path("skins").path("owned")).addNull(),
                x -> ((ObjectNode) x.path("skins")).set("equipped", equipped("wood", "fluffy", "light")),
                x -> ((ObjectNode) x.path("skins")).set("equipped", equipped(null, "fluffy", "light")),
                x -> ((ArrayNode) x.path("albumRewards")).add(6),
                x -> ((ObjectNode) x.path("brains")).put("balance", -1),
                x -> ((ObjectNode) x.path("brains")).put("testGranted", -300),
                x -> ((ObjectNode) x.path("brains")).put("startBalance", 0),
                x -> ((ObjectNode) x.path("brains")).putNull("testUnknown"),
                x -> bonus(x, 8, null),
                x -> bonus(x, 0, null),
                x -> bonus(x, 1, "вчера"),
                x -> bonus(x, 1, "-99999-01-01"),
                x -> ((ArrayNode) x.path("quests").path("done")).add("draw"),
                x -> x.set("dailyPuzzle", puzzle(LocalDate.EPOCH, "insane", false, false))));
        guest(x -> { }).fieldNames().forEachRemaining(f -> bad.add(x -> x.remove(f)));
        for (int i = 0; i < bad.size(); i++) {
            // Рядом с ошибкой лежит то, что иначе перенеслось бы.
            ObjectNode guest = guest(((Consumer<ObjectNode>) x -> {
                ((ObjectNode) x.path("brains")).put("balance", 65);
                ((ArrayNode) x.path("monsters")).add(2);
            }).andThen(bad.get(i)));
            for (Reply r : List.of(preview(me, guest), send(me, UUID.randomUUID(), guest, 65))) {
                assertThat(r.status()).as("%d: %s", i, guest).isEqualTo(400);
                assertThat(r.code()).as("%d: %s", i, guest).isEqualTo("invalid_params");
            }
        }
        String good = guest(x -> { }).toString();
        for (String body : List.of("{}", "null", "{\"guest\":" + good + ",\"expectedBrains\":0}",
                "{\"opId\":\"x\",\"guest\":" + good + ",\"expectedBrains\":0}",
                "{\"opId\":\"" + UUID.randomUUID() + "\",\"guest\":" + good + "}")) {
            assertThat(call(me, HttpMethod.POST, IMPORT, body).code()).as(body).isEqualTo("invalid_params");
        }
        assertThat(progress(me)).isEqualTo(before);
    }

    @Test
    void deletingAccountErasesImport() throws Exception {
        Player me = account();
        send(me, UUID.randomUUID(), guest(x -> ((ArrayNode) x.path("monsters")).add(9)), 50);
        assertThat(call(me, HttpMethod.DELETE, "/api/v1/me", null).status()).isEqualTo(204);
        for (String table : List.of("player_progress", "brain_operations", "player_monsters")) {
            assertThat(jdbc.queryForObject("select count(*) from " + table + " where user_id = ?", Long.class, me.id()))
                    .as(table).isZero();
        }
        assertThat(preview(me, guest(x -> { })).code()).isEqualTo("unauthorized");
    }

    // ── помощники ──

    /** Приводит аккаунт к состоянию из примера. */
    private void arrange(Player p, JsonNode a) throws Exception {
        progress(p);
        if (!a.path("fresh").asBoolean()) {
            jdbc.update("insert into brain_operations (user_id, amount, reason, ref, created_at) "
                    + "values (?, ?, 'purchase', 'test', now())", p.id(), a.path("brains").asInt() - 50);
        }
        jdbc.update("update player_progress set brains = ?, bonus_day = ? where user_id = ?",
                a.path("brains").asInt(), a.path("bonusDay").asInt(), p.id());
        for (JsonNode no : a.path("monsters")) {
            jdbc.update("insert into player_monsters (user_id, monster_no, source, obtained_at, seen) "
                    + "values (?, ?, 'shop', now(), false) on conflict do nothing", p.id(), no.asInt());
        }
        for (JsonNode s : a.path("skins")) {
            if (!List.of("cyan", "fluffy", "light").contains(s.path("id").asText())) {
                jdbc.update("insert into player_skins (user_id, category, skin_id, source, obtained_at) "
                        + "values (?, ?, ?, 'shop', now())", p.id(), s.path("category").asText(), s.path("id").asText());
            }
        }
        if (a.path("used").asBoolean()) {
            jdbc.update("update player_progress set imported_at = now(), import_op_id = ?, import_result = '{}' "
                    + "where user_id = ?", UUID.randomUUID(), p.id());
        }
    }

    /** Гость, который ещё ничего не сделал, с изменениями {@code change}. */
    private static ObjectNode guest(Consumer<ObjectNode> change) {
        try {
            ObjectNode g = (ObjectNode) JSON.readTree("""
                    {"brains":{"balance":50,"startBalance":50,"testGranted":0,"testUnknown":false},
                     "monsters":[1],"albumRewards":[],
                     "skins":{"owned":[{"category":"board","id":"cyan"},{"category":"pieces","id":"fluffy"},
                                       {"category":"background","id":"light"}],
                              "equipped":{"board":"cyan","pieces":"fluffy","background":"light"}},
                     "dailyBonus":{"day":1,"lastClaimDate":null},
                     "quests":{"date":null,"done":[],"claimed":[]},
                     "dailyPuzzle":{"date":null,"difficulty":null,"hintUsed":false,"solved":false}}""");
            change.accept(g);
            return g;
        } catch (java.io.IOException e) {
            throw new IllegalStateException(e);
        }
    }

    private static void bonus(ObjectNode guest, int day, String date) {
        ((ObjectNode) guest.path("dailyBonus")).put("day", day).put("lastClaimDate", date);
    }

    private static ObjectNode puzzle(LocalDate date, String difficulty, boolean hint, boolean solved) {
        return JSON.createObjectNode().put("date", date.toString()).put("difficulty", difficulty)
                .put("hintUsed", hint).put("solved", solved);
    }

    private static ObjectNode skin(String category, String id) {
        return JSON.createObjectNode().put("category", category).put("id", id);
    }

    private static ObjectNode equipped(String board, String pieces, String background) {
        return JSON.createObjectNode().put("board", board).put("pieces", pieces).put("background", background);
    }

    private static Stream<JsonNode> nodes(JsonNode array) {
        return IntStream.range(0, array.size()).mapToObj(array::get);
    }

    private static List<Integer> monsters(JsonNode progress) {
        return nodes(progress.path("monsters")).map(m -> m.path("no").asInt()).toList();
    }

    /** Переводит часы на 11:00 UTC следующего дня. */
    private LocalDate morning() {
        LocalDate day = LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC).plusDays(1);
        clock.set(day.atTime(11, 0).toInstant(ZoneOffset.UTC));
        return day;
    }

    private Reply preview(Player p, JsonNode guest) throws Exception {
        return call(p, HttpMethod.POST, IMPORT + "/preview", guest.toString());
    }

    private Reply send(Player p, UUID opId, JsonNode guest, int expectedBrains) throws Exception {
        ObjectNode body = JSON.createObjectNode().put("opId", opId.toString()).put("expectedBrains", expectedBrains);
        return call(p, HttpMethod.POST, IMPORT, body.set("guest", guest).toString());
    }

    private Reply act(Player p, String action) throws Exception {
        return call(p, HttpMethod.POST, PROGRESS + "/actions",
                "{\"opId\":\"" + UUID.randomUUID() + "\",\"action\":" + action + "}");
    }

    private JsonNode progress(Player p) throws Exception {
        Reply r = call(p, HttpMethod.GET, PROGRESS, null);
        assertThat(r.status()).isEqualTo(200);
        return r.body();
    }

    private Reply call(Player p, HttpMethod method, String url, String body) throws Exception {
        var req = MockMvcRequestBuilders.request(method, url).header("Authorization", "Bearer " + p.token());
        if (body != null) {
            req.contentType(MediaType.APPLICATION_JSON).content(body);
        }
        var res = mvc.perform(req).andReturn().getResponse();
        String text = res.getContentAsString();
        return new Reply(res.getStatus(), text.isEmpty() ? JSON.nullNode() : JSON.readTree(text));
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

    private Player account() throws Exception {
        String name = "p_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        return player(mvc.perform(MockMvcRequestBuilders.post("/api/v1/auth/register").header("X-Real-IP", name)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"%s@example.com\",\"password\":\"secret123\",\"username\":\"%s\"}"
                        .formatted(name, name))).andReturn().getResponse().getContentAsString());
    }

    private Player player(String body) throws Exception {
        JsonNode t = JSON.readTree(body);
        return new Player(t.path("accessToken").asText(), UUID.fromString(t.path("profile").path("id").asText()));
    }
}
