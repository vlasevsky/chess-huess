package com.chesshuess.server.service;

import com.chesshuess.server.api.dto.GameDto;
import com.chesshuess.server.api.dto.GameEventDto;
import com.chesshuess.server.api.dto.GameRequests;
import com.chesshuess.server.api.dto.GameResponses;
import com.chesshuess.server.api.dto.MoveDto;
import com.chesshuess.server.api.dto.PlayerInfoDto;
import com.chesshuess.server.api.dto.TimeControlDto;
import com.chesshuess.server.config.RatedProperties;
import com.chesshuess.server.domain.Game;
import com.chesshuess.server.domain.GameMove;
import com.chesshuess.server.domain.SearchOutcome;
import com.chesshuess.server.domain.User;
import com.chesshuess.server.repository.AiPlayerRepository;
import com.chesshuess.server.repository.GameMoveRepository;
import com.chesshuess.server.repository.GameRepository;
import com.chesshuess.server.repository.UserRepository;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Онлайн-партии: создание, приглашение, ходы, сдача, ничья, реванш, часы (contract §3–4).
 *
 * <p>Часы: перед любым действием с заблокированной партией сервер сначала проверяет её срок
 * ({@link #settle}): истёк — партия заканчивается (флаг или отмена), действие отклоняется.
 * Поэтому мутирующие методы не откатывают транзакцию на {@link ApiException}: все такие ошибки
 * бросаются до записи хода, и в БД остаётся только итог по часам. Без запросов партии
 * заканчивает {@code GameClockSweeper}.
 */
@Service
public class GameService {

    private static final String CODE_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
    private static final int CODE_LENGTH = 8;
    /** contract §1: 1+1, 3+2, 5+0, 10+0. */
    static final Set<TimeControlDto> PRESETS = Set.of(
            new TimeControlDto(60, 1), new TimeControlDto(180, 2),
            new TimeControlDto(300, 0), new TimeControlDto(600, 0));

    private final GameRepository games;
    private final GameMoveRepository moves;
    private final UserRepository users;
    private final GameAccessService access;
    private final RatingService ratings;
    private final RatedProperties rated;
    private final ProgressService progress;
    private final SearchService searches;
    private final AiPlayerRepository ai;
    private final GameEvents events;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    public GameService(GameRepository games, GameMoveRepository moves, UserRepository users,
                       GameAccessService access, RatingService ratings, RatedProperties rated,
                       ProgressService progress,
                       SearchService searches, AiPlayerRepository ai, GameEvents events, Clock clock) {
        this.games = games;
        this.moves = moves;
        this.users = users;
        this.access = access;
        this.ratings = ratings;
        this.rated = rated;
        this.progress = progress;
        this.searches = searches;
        this.ai = ai;
        this.events = events;
        this.clock = clock;
    }

    @Transactional
    public GameDto create(UUID userId, GameRequests.Create req) {
        Instant now = ServerTime.now(clock);
        TimeControlDto tc = req.timeControl();
        if (tc != null && !PRESETS.contains(tc)) {
            throw invalid("timeControl must be one of 1+1, 3+2, 5+0, 10+0 or null");
        }
        String color = req.color() == null || "random".equals(req.color())
                ? (random.nextBoolean() ? "w" : "b") : req.color();
        Game g;
        switch (req.mode()) {
            case "online" -> {
                if (req.aiLevel() != null) {
                    throw invalid("online: aiLevel must be null");
                }
                g = Game.createOnline(userId, "w".equals(color), newInviteCode(), now);
            }
            case "vs_ai" -> {
                if (req.aiLevel() == null) {
                    throw invalid("vs_ai requires aiLevel");
                }
                boolean white = "w".equals(color);
                g = Game.create(userId, "vs_ai", white ? userId : null, white ? null : userId,
                        req.aiLevel().shortValue(), now);
            }
            case "local" -> {
                if (req.aiLevel() != null) {
                    throw invalid("local: aiLevel must be null");
                }
                g = Game.create(userId, "local", userId, null, null, now);
            }
            default -> throw invalid("unknown mode");
        }
        if (tc != null) {
            g.setTimeControl(tc.initialSec(), tc.incrementSec());
        }
        return dto(games.save(g));
    }

    @Transactional(readOnly = true)
    public GameResponses.WithMoves get(UUID gameId, UUID userId) {
        Game g = access.requireVisible(gameId, userId);
        List<MoveDto> list = moves.findByGameIdOrderByPlyAsc(gameId).stream().map(MoveDto::from).toList();
        return new GameResponses.WithMoves(dto(g), list);
    }

    @Transactional(readOnly = true)
    public GameResponses.InvitePreview invite(UUID gameId, String code) {
        Game g = games.findById(gameId)
                .filter(x -> "online".equals(x.getMode()) && x.getInviteCode() != null
                        && x.getInviteCode().equals(code))
                .orElseThrow(ApiException::notFound);
        User creator = users.findById(g.getCreatedBy()).orElseThrow(ApiException::notFound);
        String creatorColor = g.getCreatedBy().equals(g.getWhiteId()) ? "w" : "b";
        TimeControlDto tc = g.getTimeInitialSec() == null ? null
                : new TimeControlDto(g.getTimeInitialSec(), g.getTimeIncrementSec());
        return new GameResponses.InvitePreview(g.getId(), g.inviteStatus(), PlayerInfoDto.from(creator),
                creatorColor, tc, g.inviteCloseReason());
    }

    @Transactional(noRollbackFor = ApiException.class)
    public GameDto join(UUID gameId, UUID userId, String code) {
        Game g = games.findForUpdate(gameId)
                .filter(x -> "online".equals(x.getMode()) && Objects.equals(x.getInviteCode(), code))
                .orElseThrow(ApiException::notFound);
        Instant now = ServerTime.now(clock);
        settle(g, now);
        if (g.colorOf(userId) != null) {
            return dto(g); // повторный вход участника
        }
        if (!"waiting".equals(g.getStatus())) {
            throw new ApiException(HttpStatus.CONFLICT, "already_full", "Game already has two players");
        }
        g.join(userId, now);
        leaveQueue(g);
        GameDto out = dto(g);
        events.publish(gameId, new GameEventDto.Joined(out));
        return out;
    }

    @Transactional(noRollbackFor = ApiException.class)
    public GameDto abort(UUID gameId, UUID userId) {
        Game g = lockVisible(gameId, userId);
        Instant now = ServerTime.now(clock);
        settle(g, now);
        if (!userId.equals(g.getCreatedBy()) || !"waiting".equals(g.getStatus())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "forbidden", "Only the creator can abort a waiting game");
        }
        g.abort(now);
        GameDto out = dto(g);
        events.publish(gameId, new GameEventDto.GameOver(out));
        return out;
    }

    @Transactional(noRollbackFor = ApiException.class)
    public GameResponses.MakeMove move(UUID gameId, UUID userId, String uci, int ply) {
        Game g = lockOnlinePlayer(gameId, userId);
        // Время хода — момент, когда сервер его обработал (под блокировкой строки партии).
        // Пришёл после истечения часов — партия кончается по часам, ход отклоняется (contract §4).
        Instant now = ServerTime.now(clock);
        if (settle(g, now) || g.isOver()) {
            throw gameOver();
        }
        List<GameMove> history = moves.findByGameIdOrderByPlyAsc(gameId);
        ChessRules rules = ChessRules.replay(g.getInitialFen(),
                history.stream().map(GameMove::getUci).toList());
        String color = g.colorOf(userId);
        if (!"active".equals(g.getStatus()) || !rules.turn().equals(color)) {
            throw new ApiException(HttpStatus.CONFLICT, "not_your_turn", "Not your turn");
        }
        int expectedPly = history.size() + 1;
        if (ply != expectedPly) {
            throw new ApiException(HttpStatus.CONFLICT, "stale_ply", "Expected ply " + expectedPly);
        }
        ChessRules.Applied applied = rules.apply(uci)
                .orElseThrow(() -> new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "illegal_move", "Illegal move"));

        List<String> sans = new ArrayList<>(history.stream().map(GameMove::getSan).toList());
        sans.add(applied.san());
        Long clockMs = g.applyMove(ply, applied.fenAfter(), ChessRules.movetext(g.getInitialFen(), sans), now);
        GameMove m = moves.save(
                new GameMove(gameId, ply, applied.san(), applied.uci(), applied.fenAfter(), clockMs, now));
        if (applied.status().over()) {
            finish(g, applied.status().result(), applied.status().reason(), now);
        }
        GameDto out = dto(g);
        MoveDto moveDto = MoveDto.from(m);
        events.publish(gameId, new GameEventDto.MoveEvent(moveDto, out));
        if (g.isOver()) {
            events.publish(gameId, new GameEventDto.GameOver(out));
        }
        return new GameResponses.MakeMove(out, moveDto);
    }

    @Transactional(noRollbackFor = ApiException.class)
    public GameDto resign(UUID gameId, UUID userId) {
        Game g = lockOnlinePlayer(gameId, userId);
        Instant now = ServerTime.now(clock);
        if (settle(g, now) || !"active".equals(g.getStatus())) {
            throw gameOver();
        }
        finish(g, "w".equals(g.colorOf(userId)) ? "0-1" : "1-0", "resign", now);
        GameDto out = dto(g);
        events.publish(gameId, new GameEventDto.GameOver(out));
        return out;
    }

    @Transactional(noRollbackFor = ApiException.class)
    public GameDto draw(UUID gameId, UUID userId, String action) {
        Game g = lockOnlinePlayer(gameId, userId);
        Instant now = ServerTime.now(clock);
        if (settle(g, now) || !"active".equals(g.getStatus())) {
            throw gameOver();
        }
        String me = g.colorOf(userId);
        String pending = g.getDrawOfferBy();
        switch (action) {
            case "offer" -> {
                if (pending == null) {
                    g.setDrawOfferBy(me, now);
                    events.publish(gameId, new GameEventDto.DrawOffer(me));
                } else if (!pending.equals(me)) {
                    // встречное предложение = согласие
                    finish(g, "1/2-1/2", "agreement", now);
                }
            }
            case "accept" -> {
                if (pending == null || pending.equals(me)) {
                    throw noOffer();
                }
                finish(g, "1/2-1/2", "agreement", now);
            }
            case "decline" -> {
                if (pending == null || pending.equals(me)) {
                    throw noOffer();
                }
                g.setDrawOfferBy(null, now);
                events.publish(gameId, new GameEventDto.DrawDeclined(me));
            }
            default -> throw invalid("unknown action");
        }
        GameDto out = dto(g);
        if (g.isOver()) {
            events.publish(gameId, new GameEventDto.GameOver(out));
        }
        return out;
    }

    /**
     * Отмена хода в активной онлайн-партии (CHE-105): запрос, отзыв, отказ или согласие.
     * При согласии откатывает 1 полуход (если только что сходил просивший) или 2 полухода
     * (если соперник уже ответил), пересчитывает FEN/PGN и рассылает событие takeback.
     */
    @Transactional(noRollbackFor = ApiException.class)
    public GameResponses.WithMoves takeback(UUID gameId, UUID userId, String action) {
        Game g = lockOnlinePlayer(gameId, userId);
        Instant now = ServerTime.now(clock);
        if (settle(g, now) || !"active".equals(g.getStatus())) {
            throw gameOver();
        }
        if (g.isRated()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "forbidden", "No takebacks in rated games");
        }
        String me = g.colorOf(userId);
        String pending = g.getTakebackOfferBy();
        List<GameMove> history = moves.findByGameIdOrderByPlyAsc(gameId);
        switch (action) {
            case "offer" -> {
                int minPlies = "w".equals(me) ? 1 : 2;
                if (history.size() < minPlies) {
                    throw invalid("No moves to take back");
                }
                if (pending == null) {
                    g.setTakebackOfferBy(me, now);
                    events.publish(gameId, new GameEventDto.TakebackOffer(me));
                } else if (!pending.equals(me)) {
                    return performTakeback(g, history, pending, now);
                }
            }
            case "accept" -> {
                if (pending == null || pending.equals(me)) {
                    throw noTakebackOffer();
                }
                return performTakeback(g, history, pending, now);
            }
            case "decline" -> {
                if (pending == null || pending.equals(me)) {
                    throw noTakebackOffer();
                }
                g.setTakebackOfferBy(null, now);
                events.publish(gameId, new GameEventDto.TakebackDeclined(me));
            }
            case "cancel" -> {
                if (!me.equals(pending)) {
                    throw noTakebackOffer();
                }
                g.setTakebackOfferBy(null, now);
                events.publish(gameId, new GameEventDto.TakebackCancelled(me));
            }
            default -> throw invalid("unknown action");
        }
        List<MoveDto> list = history.stream().map(MoveDto::from).toList();
        return new GameResponses.WithMoves(dto(g), list);
    }

    private GameResponses.WithMoves performTakeback(Game g, List<GameMove> history, String requester, Instant now) {
        int pliesToUndo = g.sideToMove().equals(requester) ? 2 : 1;
        int keep = Math.max(0, history.size() - pliesToUndo);
        moves.deleteByGameIdAndPlyGreaterThan(g.getId(), keep);
        List<GameMove> remaining = history.subList(0, keep);
        ChessRules rules = ChessRules.replay(g.getInitialFen(), remaining.stream().map(GameMove::getUci).toList());
        String pgn = ChessRules.movetext(g.getInitialFen(), remaining.stream().map(GameMove::getSan).toList());
        g.applyTakeback(keep, rules.fen(), pgn, now);
        GameDto out = dto(g);
        List<MoveDto> list = remaining.stream().map(MoveDto::from).toList();
        events.publish(g.getId(), new GameEventDto.Takeback(requester, out, list));
        return new GameResponses.WithMoves(out, list);
    }

    /**
     * Реванш законченной онлайн-партии (contract §3 «Реванш», §4). Под блокировкой строки старой
     * партии, поэтому два встречных offer/accept создают ровно одну новую партию. События уходят
     * в топик старой партии.
     */
    @Transactional(noRollbackFor = ApiException.class)
    public GameDto rematch(UUID gameId, UUID userId, String action) {
        Game g = lockOnlinePlayer(gameId, userId);
        Instant now = ServerTime.now(clock);
        settle(g, now);
        if (!"finished".equals(g.getStatus())) {
            throw new ApiException(HttpStatus.CONFLICT, "game_not_finished", "Rematch is only for finished games");
        }
        String me = g.colorOf(userId);
        String pending = g.getRematchOfferBy();
        if (g.getRematchGameId() != null) {
            // Реванш уже создан: offer/accept — без изменений, отвечать больше не на что.
            if ("decline".equals(action) || "cancel".equals(action)) {
                throw noRematchOffer();
            }
            return dto(g);
        }
        if (g.isRated() && !rated.enabled() && ("offer".equals(action) || "accept".equals(action))) {
            throw new ApiException(HttpStatus.FORBIDDEN, "forbidden", "Rated games are turned off");
        }
        switch (action) {
            case "offer" -> {
                if (g.isRematchDeclined()) {
                    throw new ApiException(HttpStatus.CONFLICT, "rematch_declined",
                            "Opponent declined the rematch for this game");
                }
                if (pending == null) {
                    g.setRematchOfferBy(me, now);
                    events.publish(gameId, new GameEventDto.RematchOffer(me));
                } else if (!pending.equals(me)) {
                    startRematch(g, pending, now); // встречное предложение = согласие
                }
            }
            case "accept" -> {
                if (pending == null || pending.equals(me)) {
                    throw noRematchOffer();
                }
                startRematch(g, pending, now);
            }
            case "decline" -> {
                if (pending == null || pending.equals(me)) {
                    throw noRematchOffer();
                }
                g.declineRematch(now);
                if (users.findById(userId).orElseThrow().isAi()) {
                    ai.addRefusal(g.playerOf(pending), userId, now);
                }
                events.publish(gameId, new GameEventDto.RematchDeclined(me));
            }
            case "cancel" -> {
                if (!me.equals(pending)) {
                    throw noRematchOffer();
                }
                g.setRematchOfferBy(null, now);
                events.publish(gameId, new GameEventDto.RematchCancelled(me));
            }
            default -> throw invalid("unknown action");
        }
        return dto(g);
    }

    /** Согласие на реванш: новая active-партия в той же транзакции, её id — в старой. */
    private void startRematch(Game old, String offeredBy, Instant now) {
        UUID busy = !old.isRated() ? null : searches.busyOne(old.getWhiteId(), old.getBlackId()).orElse(null);
        if (busy != null) {
            // Пока реванш ждал ответа, игрок начал другую рейтинговую партию.
            old.declineRematch(now);
            events.publish(old.getId(), new GameEventDto.RematchDeclined(old.colorOf(busy)));
            return;
        }
        Game next = games.save(Game.rematchOf(old, old.playerOf(offeredBy), now));
        old.startRematch(next.getId(), now);
        leaveQueue(next);
        events.publish(old.getId(), new GameEventDto.Rematch(next.getId()));
    }

    /**
     * Блокирует незаконченные партии игрока. Удаление аккаунта зовёт это до блокировки самого игрока:
     * конец рейтинговой партии берёт строки в том же порядке, сначала партию, потом игроков.
     */
    @Transactional
    public void lockUnfinished(UUID userId) {
        games.findUnfinishedIds(userId).forEach(games::findForUpdate);
    }

    /**
     * Игрок удаляет аккаунт: приглашения отменяются, идущие партии считаются сданными,
     * на реванш рассчитывать больше не с кем. Вызывать внутри транзакции удаления.
     */
    @Transactional
    public void leaveAll(UUID userId) {
        for (UUID id : games.findUnfinishedIds(userId)) {
            Game g = games.findForUpdate(id).orElseThrow();
            Instant now = ServerTime.now(clock);
            if (settle(g, now) || g.isOver()) {
                continue;
            }
            if ("waiting".equals(g.getStatus())) {
                g.abort(now);
            } else {
                finish(g, "w".equals(g.colorOf(userId)) ? "0-1" : "1-0", "resign", now);
            }
            events.publish(id, new GameEventDto.GameOver(dto(g)));
        }
        for (UUID id : games.findRematchOfferIds(userId)) {
            Game g = games.findForUpdate(id).orElseThrow();
            if (g.getRematchOfferBy() != null) {
                g.declineRematch(ServerTime.now(clock));
                events.publish(id, new GameEventDto.RematchDeclined(g.colorOf(userId)));
            }
        }
        games.closeRematches(userId);
    }

    /**
     * Заканчивает партию, если её срок истёк (для {@code GameClockSweeper}).
     *
     * @return true, если партия закончилась сейчас
     */
    @Transactional
    public boolean expireIfDue(UUID gameId) {
        return games.findForUpdate(gameId).map(g -> settle(g, ServerTime.now(clock))).orElse(false);
    }

    /**
     * Срок партии истёк к {@code now}: 24 ч в waiting или 30 с на первый ход → aborted,
     * часы дошли до 0 → флаг (contract §3–4). Шлёт game_over.
     *
     * @return true, если партия закончилась сейчас
     */
    private boolean settle(Game g, Instant now) {
        switch (g.expiry(now)) {
            case NONE -> {
                return false;
            }
            case ABORT -> g.abort(now);
            case FLAG -> finish(g, () -> g.flag(
                    ChessRules.canMate(g.getCurrentFen(), Game.opposite(g.sideToMove())), now), now);
        }
        events.publish(g.getId(), new GameEventDto.GameOver(dto(g)));
        return true;
    }

    /** Партия началась: искать ещё одного соперника её игрокам незачем. */
    private void leaveQueue(Game g) {
        searches.drop(List.of(g.getWhiteId(), g.getBlackId()), SearchOutcome.OTHER_GAME);
    }

    private void finish(Game g, String result, String endReason, Instant now) {
        finish(g, () -> g.finish(result, endReason, now), now);
    }

    /** Конец партии, пересчёт рейтинга и награды в одной транзакции. */
    private void finish(Game g, Runnable end, Instant now) {
        ratings.finish(g, end, now);
        progress.gameFinished(g);
    }

    /** Участник онлайн-партии с цветом, иначе not_found / forbidden. */
    private Game lockOnlinePlayer(UUID gameId, UUID userId) {
        Game g = lockVisible(gameId, userId);
        if (!"online".equals(g.getMode())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "forbidden", "Only online games are played on the server");
        }
        if (g.colorOf(userId) == null) {
            throw ApiException.notFound();
        }
        return g;
    }

    private Game lockVisible(UUID gameId, UUID userId) {
        Game g = games.findForUpdate(gameId).orElseThrow(ApiException::notFound);
        if (!g.isParticipant(userId)) {
            throw ApiException.notFound();
        }
        return g;
    }

    public GameDto dto(Game g) {
        List<UUID> ids = Stream.of(g.getWhiteId(), g.getBlackId()).filter(Objects::nonNull).toList();
        Map<UUID, User> players = users.findAllById(ids).stream()
                .collect(Collectors.toMap(User::getId, Function.identity()));
        return GameDto.from(g, players);
    }

    private String newInviteCode() {
        for (int attempt = 0; attempt < 10; attempt++) {
            StringBuilder sb = new StringBuilder(CODE_LENGTH);
            for (int i = 0; i < CODE_LENGTH; i++) {
                sb.append(CODE_ALPHABET.charAt(random.nextInt(CODE_ALPHABET.length())));
            }
            String code = sb.toString();
            if (!games.existsByInviteCode(code)) {
                return code;
            }
        }
        throw new IllegalStateException("Could not generate a unique invite code");
    }

    private static ApiException invalid(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, "invalid_params", message);
    }

    private static ApiException gameOver() {
        return new ApiException(HttpStatus.CONFLICT, "game_over", "Game is over");
    }

    private static ApiException noRematchOffer() {
        return new ApiException(HttpStatus.CONFLICT, "no_offer", "No pending rematch offer to answer or cancel");
    }

    private static ApiException noOffer() {
        return new ApiException(HttpStatus.CONFLICT, "no_offer", "No pending draw offer from the opponent");
    }

    private static ApiException noTakebackOffer() {
        return new ApiException(HttpStatus.CONFLICT, "no_offer", "No pending takeback offer to answer or cancel");
    }
}
