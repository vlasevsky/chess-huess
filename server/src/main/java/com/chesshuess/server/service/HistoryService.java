package com.chesshuess.server.service;

import com.chesshuess.server.api.dto.GameDto;
import com.chesshuess.server.api.dto.GameRequests;
import com.chesshuess.server.api.dto.GameResponses;
import com.chesshuess.server.domain.Game;
import com.chesshuess.server.domain.GameMove;
import com.chesshuess.server.domain.User;
import com.chesshuess.server.repository.GameRepository;
import com.chesshuess.server.repository.UserRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.criteria.Predicate;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** История партий игрока, сохранение партий с ИИ и счёт (contract §3 «История и статистика»). */
@Service
public class HistoryService {

    private static final int MAX_LIMIT = 50;
    /** Раньше приложения не было: такая дата значит, что у устройства сбились часы. */
    private static final Instant EARLIEST = Instant.parse("2025-01-01T00:00:00Z");
    private static final Sort NEWEST_FIRST = Sort.by(Sort.Direction.DESC, "finishedAt", "id");

    private final GameRepository games;
    private final UserRepository users;
    private final GameService gameService;
    private final ProgressService progress;
    private final EntityManager em;
    private final Clock clock;

    public HistoryService(GameRepository games, UserRepository users, GameService gameService,
                          ProgressService progress, EntityManager em, Clock clock) {
        this.games = games;
        this.users = users;
        this.gameService = gameService;
        this.progress = progress;
        this.em = em;
        this.clock = clock;
    }

    @Transactional
    public GameDto saveVsAi(UUID gameId, UUID userId, GameRequests.Save req) {
        User user = users.findById(userId).orElseThrow(ApiException::unauthorized);
        if (user.isGuest()) {
            throw forbidden("Guests keep their games vs AI in the browser");
        }
        Game existing = games.findById(gameId).orElse(null);
        if (existing != null) {
            if (!userId.equals(existing.getCreatedBy()) || !"vs_ai".equals(existing.getMode())
                    || !"finished".equals(existing.getStatus())) {
                throw forbidden("This id belongs to another game");
            }
            return gameService.dto(existing); // повтор запроса
        }
        if (req.timeControl() != null && !GameService.PRESETS.contains(req.timeControl())) {
            throw invalid("timeControl must be one of 1+1, 3+2, 5+0, 10+0 or null");
        }
        List<Integer> times = req.moveTimesMs();
        if (times != null && times.size() != req.moves().size()) {
            throw invalid("moveTimesMs must have one value per move");
        }
        ChessRules.Played played = ChessRules.play(Game.START_FEN, req.moves())
                .orElseThrow(() -> new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "illegal_move", "Illegal move"));
        String lastFen = played.fens().getLast();
        if (!resultFits(req, played.status(), sideToMove(lastFen))) {
            throw invalid("result and endReason do not match the moves");
        }

        Instant now = ServerTime.now(clock);
        Instant finishedAt = req.finishedAt().isAfter(now) || req.finishedAt().isBefore(EARLIEST)
                ? now : req.finishedAt().truncatedTo(ChronoUnit.MILLIS);
        Game g = Game.savedVsAi(gameId, userId, req.color(), req.aiLevel().shortValue(), lastFen,
                ChessRules.movetext(Game.START_FEN, played.sans()), req.result(), req.endReason(), req.takebacks(),
                finishedAt, now);
        if (req.timeControl() != null) {
            g.setTimeControl(req.timeControl().initialSec(), req.timeControl().incrementSec());
        }
        em.persist(g);
        em.flush(); // строка партии раньше строк ходов: у moves внешний ключ, а связи в JPA нет
        for (int i = 0; i < req.moves().size(); i++) {
            em.persist(GameMove.savedVsAi(gameId, i + 1, played.sans().get(i), req.moves().get(i), played.fens().get(i),
                    times == null ? null : times.get(i), finishedAt));
        }
        em.flush(); // награды считаются по строкам в базе
        progress.gameFinished(g);
        return gameService.dto(g);
    }

    /** Итог по правилам обязан совпасть с позицией; иначе партию закончили игрок или часы. */
    private static boolean resultFits(GameRequests.Save req, ChessRules.Status status, String turn) {
        if (status.over()) {
            return status.result().equals(req.result()) && status.reason().equals(req.endReason());
        }
        boolean draw = "1/2-1/2".equals(req.result());
        return switch (req.endReason()) {
            case "resign" -> req.result().equals(lossOf(req.color()));
            case "timeout" -> req.timeControl() != null && (draw || req.result().equals(lossOf(turn)));
            case "agreement" -> draw;
            default -> false;
        };
    }

    private static String lossOf(String color) {
        return "w".equals(color) ? "0-1" : "1-0";
    }

    private static String sideToMove(String fen) {
        return fen.split(" ")[1];
    }

    @Transactional(readOnly = true)
    public GameResponses.GamePage list(UUID userId, String mode, String result, UUID opponent, int limit,
                                       String cursor) {
        if (limit < 1 || limit > MAX_LIMIT) {
            throw invalid("limit must be between 1 and " + MAX_LIMIT);
        }
        if (mode != null && !List.of("online", "vs_ai").contains(mode)) {
            throw invalid("mode must be online or vs_ai");
        }
        if (result != null && !List.of("win", "loss", "draw").contains(result)) {
            throw invalid("result must be win, loss or draw");
        }
        Cursor after = cursor == null ? null : Cursor.parse(cursor);
        // На одну больше страницы: так видно, есть ли следующая.
        List<Game> found = games.findBy(finishedOf(userId, mode, result, opponent, after),
                q -> q.sortBy(NEWEST_FIRST).limit(limit + 1).all());
        List<Game> page = found.size() > limit ? found.subList(0, limit) : found;
        String next = found.size() > limit ? Cursor.of(page.getLast()).encode() : null;

        List<UUID> ids = page.stream().flatMap(g -> Stream.of(g.getWhiteId(), g.getBlackId()))
                .filter(Objects::nonNull).distinct().toList();
        Map<UUID, User> players = users.findAllById(ids).stream()
                .collect(Collectors.toMap(User::getId, Function.identity()));
        return new GameResponses.GamePage(page.stream().map(g -> GameDto.from(g, players)).toList(), next);
    }

    private static Specification<Game> finishedOf(UUID userId, String mode, String result, UUID opponent,
                                                  Cursor after) {
        return (g, query, cb) -> {
            Predicate white = cb.equal(g.get("whiteId"), userId);
            Predicate black = cb.equal(g.get("blackId"), userId);
            List<Predicate> all = new ArrayList<>();
            all.add(cb.equal(g.get("status"), "finished"));
            all.add(cb.or(white, black));
            all.add(mode == null ? g.get("mode").in("online", "vs_ai") : cb.equal(g.get("mode"), mode));
            if (result != null) {
                Predicate whiteWon = cb.equal(g.get("result"), "1-0");
                Predicate blackWon = cb.equal(g.get("result"), "0-1");
                all.add(switch (result) {
                    case "win" -> cb.or(cb.and(white, whiteWon), cb.and(black, blackWon));
                    case "loss" -> cb.or(cb.and(white, blackWon), cb.and(black, whiteWon));
                    default -> cb.equal(g.get("result"), "1/2-1/2");
                });
            }
            if (opponent != null) {
                all.add(cb.or(cb.and(white, cb.equal(g.get("blackId"), opponent)),
                        cb.and(black, cb.equal(g.get("whiteId"), opponent))));
            }
            if (after != null) {
                all.add(cb.or(cb.lessThan(g.<Instant>get("finishedAt"), after.finishedAt()),
                        cb.and(cb.equal(g.get("finishedAt"), after.finishedAt()),
                                cb.lessThan(g.<UUID>get("id"), after.id()))));
            }
            return cb.and(all.toArray(Predicate[]::new));
        };
    }

    @Transactional(readOnly = true)
    public GameResponses.PlayerStats stats(UUID userId) {
        Map<String, GameRepository.ModeScore> byMode = games.scoreOf(userId).stream()
                .collect(Collectors.toMap(GameRepository.ModeScore::getMode, Function.identity()));
        return new GameResponses.PlayerStats(line(byMode.get("online")), line(byMode.get("vs_ai")));
    }

    private static GameResponses.ScoreLine line(GameRepository.ModeScore s) {
        return s == null ? new GameResponses.ScoreLine(0, 0, 0)
                : new GameResponses.ScoreLine(s.getWins(), s.getDraws(), s.getTotal() - s.getWins() - s.getDraws());
    }

    /** Последняя партия страницы: следующая начинается сразу за ней, даже если сверху появились новые. */
    private record Cursor(Instant finishedAt, UUID id) {

        static Cursor of(Game g) {
            return new Cursor(g.getFinishedAt(), g.getId());
        }

        String encode() {
            return Base64.getUrlEncoder().withoutPadding()
                    .encodeToString((finishedAt + "|" + id).getBytes(StandardCharsets.UTF_8));
        }

        static Cursor parse(String raw) {
            try {
                String[] parts = new String(Base64.getUrlDecoder().decode(raw), StandardCharsets.UTF_8).split("\\|");
                return new Cursor(Instant.parse(parts[0]), UUID.fromString(parts[1]));
            } catch (RuntimeException e) {
                throw invalid("Malformed cursor");
            }
        }
    }

    private static ApiException invalid(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, "invalid_params", message);
    }

    private static ApiException forbidden(String message) {
        return new ApiException(HttpStatus.FORBIDDEN, "forbidden", message);
    }
}
