package com.chesshuess.server.service;

import com.chesshuess.server.api.dto.AccountSettingsDto;
import com.chesshuess.server.api.dto.GuestImportDtos.GuestImport;
import com.chesshuess.server.api.dto.GuestImportDtos.GuestImportRequest;
import com.chesshuess.server.api.dto.GuestImportDtos.GuestImportResult;
import com.chesshuess.server.api.dto.GuestImportDtos.GuestProgress;
import com.chesshuess.server.api.dto.GuestImportDtos.GuestPuzzle;
import com.chesshuess.server.api.dto.ProgressAction;
import com.chesshuess.server.api.dto.ProgressDtos;
import com.chesshuess.server.config.ProgressProperties;
import com.chesshuess.server.domain.Game;
import com.chesshuess.server.domain.MoveCheck;
import com.chesshuess.server.domain.OwnedMonster;
import com.chesshuess.server.domain.PlayerProgress;
import com.chesshuess.server.domain.ProgressCatalog;
import com.chesshuess.server.domain.SkinRef;
import com.chesshuess.server.repository.ProgressRepository;
import com.chesshuess.server.repository.ProgressRepository.Operation;
import com.chesshuess.server.repository.ProgressRepository.Played;
import com.chesshuess.server.repository.ProgressRepository.Player;
import com.chesshuess.server.repository.ProgressRepository.Puzzle;
import com.chesshuess.server.repository.ProgressRepository.Quest;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.OptionalInt;
import java.util.UUID;
import java.util.stream.Stream;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Прогресс аккаунта: мозги, альбом, скины, награды и общие настройки (contract §3 «Прогресс игрока»).
 *
 * <p>Любое чтение и изменение идёт под блокировкой строки прогресса ({@link #open}), поэтому действия одного
 * игрока выполняются по одному. Баланс меняет только {@link #pay} — вместе с записью в журнал.
 */
@Service
public class ProgressService {

    /** contract §3: {@code opId} помним не меньше 30 дней. */
    private static final Duration OPERATION_TTL = Duration.ofDays(35);

    /** Что дало действие. */
    private record Outcome(int brains, Integer monster) {
        static final Outcome NOTHING = new Outcome(0, null);
    }

    private final ProgressRepository progress;
    private final ProgressProperties rules;
    private final PlayerEvents events;
    private final ObjectMapper json;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    public ProgressService(ProgressRepository progress, ProgressProperties rules, PlayerEvents events,
                           ObjectMapper json, Clock clock) {
        this.progress = progress;
        this.rules = rules;
        this.events = events;
        this.json = json;
        this.clock = clock;
    }

    @Transactional
    public ProgressDtos.Progress get(UUID userId, String timeZone) {
        requireAccount(userId);
        PlayerProgress p = open(userId, knownZone(timeZone), ServerTime.now(clock));
        save(p);
        return view(p);
    }

    @Transactional
    public ProgressDtos.ActionResult act(UUID userId, UUID opId, ProgressAction action) {
        requireAccount(userId);
        Instant now = ServerTime.now(clock);
        PlayerProgress p = open(userId, null, now);
        String body = write(action);
        Operation done = progress.operation(userId, opId).orElse(null);
        if (done == null) {
            Outcome o = perform(p, action, now);
            done = new Operation(body, o.brains(), o.monster());
            progress.forgetOperations(userId, now.minus(OPERATION_TTL));
            progress.addOperation(userId, opId, done, now);
        } else if (!done.action().equals(body)) {
            throw invalid("This opId was used for another action");
        }
        save(p);
        return new ProgressDtos.ActionResult(view(p), done.brains(), done.monster());
    }

    @Transactional
    public ProgressDtos.Checks checks(UUID userId, UUID gameId) {
        requireAccount(userId);
        return new ProgressDtos.Checks(progress.checks(userId, gameId));
    }

    @Transactional
    public GuestImport previewImport(UUID userId, GuestProgress guest) {
        requireAccount(userId);
        GuestImportRules.check(guest);
        PlayerProgress p = open(userId, null, ServerTime.now(clock));
        save(p);
        return GuestImportRules.preview(guest, importAccount(p));
    }

    /** Перенос прогресса гостя: один на аккаунт, начисляет ровно то, что ответил бы сейчас предрасчёт. */
    @Transactional
    public GuestImportResult importGuest(UUID userId, GuestImportRequest req) {
        requireAccount(userId);
        GuestProgress guest = req.guest();
        GuestImportRules.check(guest);
        Instant now = ServerTime.now(clock);
        PlayerProgress p = open(userId, null, now);
        ProgressRepository.Import done = progress.guestImport(userId).orElse(null);
        GuestImport result;
        if (done == null) {
            GuestImportRules.Account account = importAccount(p);
            result = GuestImportRules.preview(guest, account);
            if (result.brains() != req.expectedBrains()) {
                throw conflict("import_changed", "The import gives " + result.brains() + " brains now");
            }
            if (GuestImportRules.READY.equals(result.status())) {
                applyImport(p, guest, result, account.fresh(), now);
                progress.saveGuestImport(userId, new ProgressRepository.Import(req.opId(), write(result)), now);
                p.importedAt = now;
                p.changed = true;
            }
        } else if (done.opId().equals(req.opId())) {
            result = readImport(done.result());
        } else {
            throw conflict("already_imported", "Guest progress was already imported to this account");
        }
        save(p);
        return new GuestImportResult(result, view(p));
    }

    /**
     * Партия закончилась или сохранена: засчитывает её обоим игрокам. Вызывать в той же транзакции, где
     * партия закончилась, и после пересчёта рейтинга: он блокирует игроков первым.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void gameFinished(Game g) {
        if (!"finished".equals(g.getStatus())) {
            return;
        }
        Instant now = ServerTime.now(clock);
        List<UUID> ids = Stream.of(g.getWhiteId(), g.getBlackId()).filter(Objects::nonNull).toList();
        for (Player player : progress.lockPlayers(ids)) {
            if (!player.account()) {
                continue;
            }
            PlayerProgress p = open(player.id(), null, now);
            boolean won = ("w".equals(g.colorOf(player.id())) ? "1-0" : "0-1").equals(g.getResult());
            count(p, new Played("vs_ai".equals(g.getMode()), g.getAiLevel() == null ? null : g.getAiLevel().intValue(),
                    g.isRated(), won, g.plies() >= 2, !g.getFinishedAt().isBefore(p.dayStartedAt)), now);
            save(p);
        }
    }

    /** Удаление аккаунта. Строка игрока остаётся, поэтому прогресс и настройки стираем сами. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void forget(UUID userId) {
        progress.delete(userId);
    }

    // ── настройки ──

    @Transactional
    public ProgressDtos.Settings settings(UUID userId) {
        requireAccount(userId);
        return new ProgressDtos.Settings(savedSettings(userId));
    }

    @Transactional
    public ProgressDtos.Settings updateSettings(UUID userId, JsonNode changes) {
        requireAccount(userId);
        AccountSettingsDto saved = savedSettings(userId);
        AccountSettingsDto next = (saved == null ? AccountSettingsDto.DEFAULTS : saved).with(changes);
        if (!next.equals(saved)) {
            progress.saveSettings(userId, write(next), ServerTime.now(clock));
            events.settingsChanged(userId);
        }
        return new ProgressDtos.Settings(next);
    }

    private AccountSettingsDto savedSettings(UUID userId) {
        return progress.settings(userId).map(s -> {
            try {
                return json.readValue(s, AccountSettingsDto.class);
            } catch (JsonProcessingException e) {
                throw new IllegalStateException("Broken settings of " + userId, e);
            }
        }).orElse(null);
    }

    // ── открытие и сохранение ──

    private void requireAccount(UUID userId) {
        Player player = progress.lockPlayers(List.of(userId)).stream().findFirst()
                .filter(p -> !p.deleted()).orElseThrow(ApiException::unauthorized);
        if (!player.account()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "account_required", "Guests keep their progress in the browser");
        }
    }

    /** Прогресс под блокировкой и уже в сегодняшнем дне; при первом обращении создаётся. */
    private PlayerProgress open(UUID userId, String timeZone, Instant now) {
        PlayerProgress p = progress.lock(userId).orElse(null);
        if (p == null) {
            ZoneId zone = timeZone == null ? ZoneOffset.UTC : ZoneId.of(timeZone);
            LocalDate today = LocalDate.ofInstant(now, zone);
            boolean created = progress.create(userId, timeZone, today, today.atStartOfDay(zone).toInstant(), now);
            p = progress.lock(userId).orElseThrow();
            if (created) {
                welcome(p, now);
            }
        }
        p.offerTimeZone(timeZone, now);
        if (p.startDay(now)) {
            for (Quest q : progress.carryQuests(userId, p.today, now)) {
                pay(p, ProgressCatalog.QUEST_REWARDS.get(q.id()), "quest", questRef(q.day(), q.id()), now);
            }
        }
        return p;
    }

    /** Старт: 50 мозгов, Рожок и всё, что положено за уже сохранённые партии. */
    private void welcome(PlayerProgress p, Instant now) {
        pay(p, ProgressCatalog.START_BRAINS, "start", "start", now);
        progress.addMonster(p.userId, ProgressCatalog.FIRST_MONSTER, "start", true, now);
        for (Played game : progress.played(p.userId, p.dayStartedAt)) {
            count(p, game, now);
        }
    }

    private void save(PlayerProgress p) {
        if (p.changed) {
            p.revision++;
            progress.save(p);
            events.progressChanged(p.userId);
        }
    }

    /** Единственное место, где меняется баланс. Второй раз за то же ({@code reason} и {@code ref}) не даст база. */
    private void pay(PlayerProgress p, int amount, String reason, String ref, Instant now) {
        if (amount == 0) {
            return;
        }
        if (p.brains + amount < 0) {
            throw conflict("not_enough_brains", "Not enough brains");
        }
        progress.addBrainOperation(p.userId, amount, reason, ref, now);
        p.brains += amount;
        p.changed = true;
    }

    // ── за что засчитываются партии ──

    private void count(PlayerProgress p, Played game, Instant now) {
        if (game.vsAi()) {
            if (!rules.aiWins() || !game.won()) {
                return;
            }
            unlock(p, ProgressCatalog.AI_LEVEL_MONSTERS.get(game.aiLevel()), "ai_win", now);
        }
        if (!game.twoPlies()) {
            return;
        }
        boolean friendly = !game.vsAi() && !game.rated();
        if (friendly) {
            unlock(p, ProgressCatalog.FRIEND_MONSTER, "online_game", now);
        }
        if (game.today() && game.won()) {
            p.changed |= progress.completeQuest(p.userId, p.today, ProgressCatalog.WIN, now);
        }
        if (game.today() && friendly) {
            p.changed |= progress.completeQuest(p.userId, p.today, ProgressCatalog.FRIEND, now);
        }
    }

    /** Номер монстра, если он новый, иначе null. */
    private Integer unlock(PlayerProgress p, Integer no, String source, Instant now) {
        if (no == null || !progress.addMonster(p.userId, no, source, false, now)) {
            return null;
        }
        p.changed = true;
        return no;
    }

    private Integer unlockSecret(PlayerProgress p, String source, Instant now) {
        List<Integer> hidden = hiddenSecrets(p);
        return hidden.isEmpty() ? null : unlock(p, hidden.get(random.nextInt(hidden.size())), source, now);
    }

    private List<Integer> hiddenSecrets(PlayerProgress p) {
        List<Integer> hidden = new ArrayList<>(ProgressCatalog.SECRET_MONSTERS);
        progress.monsters(p.userId).forEach(m -> hidden.remove(Integer.valueOf(m.no())));
        return hidden;
    }

    // ── перенос прогресса гостя ──

    private GuestImportRules.Account importAccount(PlayerProgress p) {
        return new GuestImportRules.Account(progress.hasOnlyStartBrains(p.userId), p.importedAt != null, p.brains,
                progress.monsters(p.userId).stream().map(OwnedMonster::no).toList(), ownedSkins(p), p.bonusDay);
    }

    /** Гость всё это уже видел в браузере, поэтому монстры и награды приходят просмотренными. */
    private void applyImport(PlayerProgress p, GuestProgress guest, GuestImport result, boolean fresh, Instant now) {
        // В новом аккаунте остаток гостя заменяет старт: разница бывает и меньше нуля.
        pay(p, result.balanceAfter() - p.brains, "guest_import", "guest", now);
        result.monsters().forEach(no -> progress.addMonster(p.userId, no, "guest_import", true, now));
        result.skins().forEach(skin -> progress.addSkin(p.userId, skin, "guest_import", now));
        guest.albumRewards().forEach(step -> progress.addAlbumReward(p.userId, step, true, now));
        if (fresh) {
            List<SkinRef> owned = ownedSkins(p);
            GuestImportRules.equipped(guest).stream().filter(owned::contains).forEach(p::equip);
        }
        p.bonusDay = result.bonusDay();
        LocalDate claimed = guest.dailyBonus().lastClaimDate();
        if (claimed != null) {
            claimed = claimed.isAfter(p.today) ? p.today : claimed;
            if (p.lastBonusDate == null || claimed.isAfter(p.lastBonusDate)) {
                p.lastBonusDate = claimed;
            }
        }
        if (p.today.equals(guest.quests().date())) {
            List<String> taken = guest.quests().claimed();
            Stream.concat(guest.quests().done().stream(), taken.stream()).distinct()
                    .forEach(q -> progress.mergeQuest(p.userId, p.today, q, taken.contains(q), now));
        }
        if (p.today.equals(guest.dailyPuzzle().date())) {
            mergePuzzle(p, guest.dailyPuzzle(), now);
        }
    }

    /** Выбранная в аккаунте задача остаётся; решённая гостем считается решённой, награда за неё уже в его балансе. */
    private void mergePuzzle(PlayerProgress p, GuestPuzzle guest, Instant now) {
        Puzzle chosen = progress.puzzle(p.userId, p.today).orElse(null);
        if (chosen == null) {
            if (guest.difficulty() == null) {
                return;
            }
            progress.choosePuzzle(p.userId, p.today, guest.difficulty());
            if (guest.hintUsed()) {
                progress.usePuzzleHint(p.userId, p.today);
            }
        }
        if (guest.solved() && (chosen == null || !chosen.solved())) {
            progress.solvePuzzle(p.userId, p.today, now);
        }
    }

    private GuestImport readImport(String result) {
        try {
            return json.readValue(result, GuestImport.class);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Broken guest import", e);
        }
    }

    // ── действия ──

    private Outcome perform(PlayerProgress p, ProgressAction action, Instant now) {
        return switch (action) {
            case ProgressAction.ClaimBonus a -> claimBonus(p, now);
            case ProgressAction.ClaimQuest a -> claimQuest(p, a.quest(), now);
            case ProgressAction.ClaimAlbumReward a -> claimAlbumReward(p, a.step(), now);
            case ProgressAction.ChoosePuzzle a -> choosePuzzle(p, a.difficulty());
            case ProgressAction.UsePuzzleHint a -> usePuzzleHint(p);
            case ProgressAction.SolvePuzzle a -> solvePuzzle(p, now);
            case ProgressAction.BuySkin a -> buySkin(p, a.skin(), a.price(), now);
            case ProgressAction.EquipSkin a -> equipSkin(p, a.skin());
            case ProgressAction.BuyMonster a -> buyMonster(p, a.price(), now);
            case ProgressAction.PayCheck a -> payCheck(p, a, now);
            case ProgressAction.BrilliantMove a -> brilliantMove(p, a.gameId(), now);
            case ProgressAction.MarkSeen a -> markSeen(p, a);
        };
    }

    private Outcome claimBonus(PlayerProgress p, Instant now) {
        if (p.bonusClaimed()) {
            throw claimed("Today's bonus is already claimed");
        }
        int day = p.bonusDay;
        int brains = ProgressCatalog.bonusReward(day);
        pay(p, brains, "daily_bonus", p.today.toString(), now);
        Integer monster = day == ProgressCatalog.BONUS_DAYS ? unlockSecret(p, "daily_bonus", now) : null;
        p.bonusDay = day % ProgressCatalog.BONUS_DAYS + 1;
        p.lastBonusDate = p.today;
        return new Outcome(brains, monster);
    }

    private Outcome claimQuest(PlayerProgress p, String quest, Instant now) {
        if (progress.claimQuest(p.userId, p.today, quest, now)) {
            int brains = ProgressCatalog.QUEST_REWARDS.get(quest);
            pay(p, brains, "quest", questRef(p.today, quest), now);
            return new Outcome(brains, null);
        }
        if (todayQuests(p).stream().anyMatch(q -> q.id().equals(quest))) {
            throw claimed("This quest is already claimed");
        }
        throw notAvailable("This quest is not done today");
    }

    private Outcome claimAlbumReward(PlayerProgress p, int step, Instant now) {
        ProgressCatalog.StepReward reward = ProgressCatalog.ALBUM_REWARDS.get(step);
        if (reward == null) {
            throw invalid("Unknown album step");
        }
        if (progress.monsters(p.userId).size() < step
                && progress.albumRewards(p.userId).stream().noneMatch(r -> r.step() == step)) {
            throw notAvailable("Not enough monsters for this reward");
        }
        if (!progress.addAlbumReward(p.userId, step, false, now)) {
            throw claimed("This reward is already claimed");
        }
        p.changed = true;
        if (reward.skin() != null) {
            progress.addSkin(p.userId, reward.skin(), "album", now);
        }
        pay(p, reward.brains(), "album_reward", Integer.toString(step), now);
        return new Outcome(reward.brains(), null);
    }

    private Outcome choosePuzzle(PlayerProgress p, String difficulty) {
        Puzzle chosen = progress.puzzle(p.userId, p.today).orElse(null);
        if (chosen == null) {
            progress.choosePuzzle(p.userId, p.today, difficulty);
            p.changed = true;
        } else if (!chosen.difficulty().equals(difficulty)) {
            throw claimed("Another puzzle is already chosen today");
        }
        return Outcome.NOTHING;
    }

    private Outcome usePuzzleHint(PlayerProgress p) {
        Puzzle puzzle = progress.puzzle(p.userId, p.today).filter(x -> !x.solved())
                .orElseThrow(() -> notAvailable("No puzzle to hint"));
        if (puzzle.hintUsed()) {
            throw claimed("Today's hint is already used");
        }
        progress.usePuzzleHint(p.userId, p.today);
        p.changed = true;
        return Outcome.NOTHING;
    }

    private Outcome solvePuzzle(PlayerProgress p, Instant now) {
        if (!rules.puzzlesFromBrowser()) {
            throw notAvailable("Puzzle rewards are turned off");
        }
        Puzzle puzzle = progress.puzzle(p.userId, p.today)
                .orElseThrow(() -> notAvailable("No puzzle is chosen today"));
        if (puzzle.solved()) {
            throw claimed("Today's puzzle is already solved");
        }
        progress.solvePuzzle(p.userId, p.today, now);
        int brains = ProgressCatalog.PUZZLE_REWARDS.get(puzzle.difficulty());
        pay(p, brains, "daily_puzzle", p.today.toString(), now);
        return new Outcome(brains, "hard".equals(puzzle.difficulty()) ? unlockSecret(p, "daily_puzzle", now) : null);
    }

    private Outcome buySkin(PlayerProgress p, SkinRef skin, int seenPrice, Instant now) {
        OptionalInt price = priceOf(skin);
        if (ownedSkins(p).contains(skin)) {
            throw claimed("This skin is already owned");
        }
        if (price.isEmpty()) {
            throw notAvailable("This skin is an album reward");
        }
        requirePrice(price.getAsInt(), seenPrice);
        pay(p, -price.getAsInt(), "skin", skin.category() + ":" + skin.id(), now);
        progress.addSkin(p.userId, skin, "shop", now);
        p.equip(skin);
        return new Outcome(-price.getAsInt(), null);
    }

    private Outcome equipSkin(PlayerProgress p, SkinRef skin) {
        priceOf(skin);
        if (!ownedSkins(p).contains(skin)) {
            throw notAvailable("This skin is not owned");
        }
        p.equip(skin);
        return Outcome.NOTHING;
    }

    private Outcome buyMonster(PlayerProgress p, int seenPrice, Instant now) {
        if (hiddenSecrets(p).isEmpty()) {
            throw notAvailable("All secret monsters are found");
        }
        int price = ProgressCatalog.MONSTER_PRICE;
        requirePrice(price, seenPrice);
        if (p.brains < price) {
            throw conflict("not_enough_brains", "Not enough brains");
        }
        Integer monster = unlockSecret(p, "shop", now);
        pay(p, -price, "monster", monster.toString(), now);
        return new Outcome(-price, monster);
    }

    private Outcome payCheck(PlayerProgress p, ProgressAction.PayCheck a, Instant now) {
        List<MoveCheck> done = progress.checks(p.userId, a.gameId());
        if (done.stream().anyMatch(c -> c.fenBefore().equals(a.fenBefore()) && c.uci().equals(a.uci()))) {
            return Outcome.NOTHING;
        }
        int price = ProgressCatalog.moveCheckPrice(done.size());
        requirePrice(price, a.price());
        int n = done.size() + 1;
        pay(p, -price, "move_check", a.gameId() + ":" + n, now);
        progress.addCheck(p.userId, n, new MoveCheck(a.gameId(), a.ply(), a.fenBefore(), a.uci(), a.classification(),
                price, now));
        return new Outcome(-price, null);
    }

    private Outcome brilliantMove(PlayerProgress p, UUID gameId, Instant now) {
        Played game = progress.played(p.userId, gameId, p.dayStartedAt).orElseThrow(ApiException::notFound);
        if (!rules.aiWins() || !game.vsAi() || !game.won()) {
            throw notAvailable("This is not a win against AI");
        }
        return new Outcome(0, unlock(p, ProgressCatalog.BRILLIANT_MONSTER, "brilliant", now));
    }

    private Outcome markSeen(PlayerProgress p, ProgressAction.MarkSeen a) {
        if (!ProgressCatalog.ALBUM_REWARDS.keySet().containsAll(a.albumRewards())) {
            throw invalid("Unknown album step");
        }
        p.changed |= progress.markMonstersSeen(p.userId, a.monsters());
        p.changed |= progress.markRewardsSeen(p.userId, a.albumRewards());
        return Outcome.NOTHING;
    }

    // ── помощники ──

    private ProgressDtos.Progress view(PlayerProgress p) {
        List<Quest> quests = progress.quests(p.userId, p.today);
        List<String> done = quests.stream().filter(q -> q.day().equals(p.today)).map(Quest::id).toList();
        List<String> claimed = quests.stream().filter(q -> q.day().equals(p.today) && q.claimed()).map(Quest::id).toList();
        int carried = quests.stream().filter(Quest::carriedToday)
                .mapToInt(q -> ProgressCatalog.QUEST_REWARDS.get(q.id())).sum();
        ProgressDtos.DailyPuzzle puzzle = progress.puzzle(p.userId, p.today)
                .map(x -> new ProgressDtos.DailyPuzzle(x.difficulty(), x.hintUsed(), x.solved()))
                .orElse(new ProgressDtos.DailyPuzzle(null, false, false));
        return new ProgressDtos.Progress(p.revision, p.brains, progress.monsters(p.userId),
                progress.albumRewards(p.userId),
                new ProgressDtos.Skins(ownedSkins(p),
                        new ProgressDtos.EquippedSkins(p.boardSkin, p.pieceSkin, p.backgroundSkin)),
                new ProgressDtos.DailyBonus(p.bonusDay, p.bonusClaimed()),
                new ProgressDtos.Quests(done, claimed, carried), puzzle,
                p.today, p.nextDayAt(), p.timeZone == null ? "UTC" : p.timeZone, p.importedAt == null);
    }

    private List<Quest> todayQuests(PlayerProgress p) {
        return progress.quests(p.userId, p.today).stream().filter(q -> q.day().equals(p.today)).toList();
    }

    private List<SkinRef> ownedSkins(PlayerProgress p) {
        return Stream.concat(ProgressCatalog.freeSkins().stream(), progress.skins(p.userId).stream()).toList();
    }

    private static String questRef(LocalDate day, String quest) {
        return day + ":" + quest;
    }

    private static OptionalInt priceOf(SkinRef skin) {
        return ProgressCatalog.skinPrice(skin).orElseThrow(() -> invalid("Unknown skin"));
    }

    private static void requirePrice(int price, int seen) {
        if (price != seen) {
            throw conflict("price_changed", "The price is " + price);
        }
    }

    /** Пояс IANA или null, если параметра нет или он незнаком. */
    private static String knownZone(String timeZone) {
        return timeZone != null && ZoneId.getAvailableZoneIds().contains(timeZone) ? timeZone : null;
    }

    private String write(Object value) {
        try {
            return json.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    private static ApiException claimed(String message) {
        return conflict("already_claimed", message);
    }

    private static ApiException notAvailable(String message) {
        return conflict("not_available", message);
    }

    private static ApiException conflict(String code, String message) {
        return new ApiException(HttpStatus.CONFLICT, code, message);
    }

    private static ApiException invalid(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, "invalid_params", message);
    }
}
