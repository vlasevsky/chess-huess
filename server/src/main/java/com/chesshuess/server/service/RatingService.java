package com.chesshuess.server.service;

import com.chesshuess.server.config.RatedProperties;
import com.chesshuess.server.domain.Game;
import com.chesshuess.server.domain.Glicko2;
import com.chesshuess.server.domain.Glicko2.Outcome;
import com.chesshuess.server.domain.Glicko2.Rating;
import com.chesshuess.server.domain.User;
import com.chesshuess.server.repository.AiPlayerRepository;
import com.chesshuess.server.repository.UserRepository;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Пересчёт рейтинга после рейтинговой партии (contract §3 «Рейтинговая игра»). */
@Service
public class RatingService {

    private final UserRepository users;
    private final AiPlayerRepository ai;
    private final RatedProperties props;

    public RatingService(UserRepository users, AiPlayerRepository ai, RatedProperties props) {
        this.users = users;
        this.ai = ai;
        this.props = props;
    }

    /**
     * Заканчивает партию через {@code end}. Если она рейтинговая и закончилась, а не отменена, меняет
     * рейтинг обоих и записывает в неё «было — стало». Строка партии уже заблокирована; игроков блокируем
     * в порядке id, чтобы две их партии, кончившиеся разом, считались по очереди. Блокируем до
     * {@code end}: запрос может сбросить в базу изменённую партию, а без рейтинга она ещё неполная.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void finish(Game g, Runnable end, Instant now) {
        if (!g.isRated() || g.isOver()) {
            end.run();
            return;
        }
        Map<UUID, User> players = users.findAllForUpdate(List.of(g.getWhiteId(), g.getBlackId())).stream()
                .collect(Collectors.toMap(User::getId, Function.identity()));
        end.run();
        if (!"finished".equals(g.getStatus())) {
            return;
        }
        User white = players.get(g.getWhiteId());
        User black = players.get(g.getBlackId());
        double whiteScore = switch (g.getResult()) {
            case "1-0" -> 1;
            case "0-1" -> 0;
            default -> 0.5;
        };
        Rating whiteNext = next(white, black, whiteScore, now);
        Rating blackNext = next(black, white, 1 - whiteScore, now);
        int whiteBefore = white.getRating();
        int blackBefore = black.getRating();
        white.applyRating(whiteNext, now);
        black.applyRating(blackNext, now);
        g.setRatingChange(whiteBefore, white.getRating(), blackBefore, black.getRating());
    }

    /** Рейтинг игрока с учётом простоя к моменту {@code now}. */
    public Rating current(User u, Instant now) {
        Rating r = Glicko2.idle(u.ratingState(), periodsSince(u.getLastRatedAt(), now));
        return u.isAi() ? withDeviation(r, Math.min(props.ai().maxDeviation(), r.deviation())) : r;
    }

    private Rating next(User me, User opponent, double score, Instant now) {
        List<Outcome> game = List.of(new Outcome(current(opponent, now), score));
        if (me.isAi()) {
            return towardsAnchor(me, Glicko2.update(current(me, now), game, 0));
        }
        Rating r = Glicko2.update(me.ratingState(), game, periodsSince(me.getLastRatedAt(), now));
        return withDeviation(r, Math.max(props.minDeviation(), r.deviation()));
    }

    /** Рейтинг ИИ-игрока держится у замеренной силы: сдвигается к якорю и далеко от него не уходит. */
    private Rating towardsAnchor(User me, Rating r) {
        RatedProperties.Ai p = props.ai();
        int anchor = ai.find(me.getId()).orElseThrow().anchor();
        double away = Math.clamp(p.anchorKeep() * (r.value() - anchor), -p.anchorMax(), p.anchorMax());
        return new Rating(anchor + away, Math.max(p.minDeviation(), r.deviation()), r.volatility());
    }

    private static Rating withDeviation(Rating r, double deviation) {
        return new Rating(r.value(), deviation, r.volatility());
    }

    private double periodsSince(Instant last, Instant now) {
        return last == null ? 0 : Math.max(0, Duration.between(last, now).toMillis())
                / (double) props.rdPeriod().toMillis();
    }
}
