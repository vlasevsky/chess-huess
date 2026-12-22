package com.chesshuess.server.service;

import com.chesshuess.server.api.dto.FriendDtos;
import com.chesshuess.server.api.dto.TimeControlDto;
import com.chesshuess.server.config.RateLimitProperties;
import com.chesshuess.server.domain.Challenge;
import com.chesshuess.server.domain.Game;
import com.chesshuess.server.domain.User;
import com.chesshuess.server.domain.SearchOutcome;
import com.chesshuess.server.repository.FriendRepository;
import com.chesshuess.server.repository.GameRepository;
import com.chesshuess.server.repository.UserRepository;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Вызов друга на партию (contract §3 «Вызов друга на партию»). */
@Service
public class ChallengeService {

    private final FriendRepository friends;
    private final FriendService friendService;
    private final GameRepository games;
    private final UserRepository users;
    private final SearchService searches;
    private final PlayerEvents events;
    private final RateLimiter limiter;
    private final RateLimitProperties limits;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    public ChallengeService(FriendRepository friends, FriendService friendService, GameRepository games,
                            UserRepository users, SearchService searches, PlayerEvents events,
                            RateLimiter limiter, RateLimitProperties limits, Clock clock) {
        this.friends = friends;
        this.friendService = friendService;
        this.games = games;
        this.users = users;
        this.searches = searches;
        this.events = events;
        this.limiter = limiter;
        this.limits = limits;
        this.clock = clock;
    }

    @Transactional
    public FriendDtos.ChallengeDto create(UUID userId, FriendDtos.CreateChallenge req) {
        friendService.requireAccount(userId);
        TimeControlDto tc = req.timeControl();
        if (tc != null && !GameService.PRESETS.contains(tc)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "invalid_params",
                    "timeControl must be one of 1+1, 3+2, 5+0, 10+0 or null");
        }
        UUID playerId = req.playerId();
        friends.lockPair(userId, playerId);
        if (!friends.areFriends(userId, playerId)) {
            throw new ApiException(HttpStatus.CONFLICT, "not_friends", "Only friends can be challenged");
        }
        Instant now = ServerTime.now(clock);
        // Истёкший вызов, до которого ещё не дошёл таймер, новому не мешает.
        friends.removeExpiredBetween(userId, playerId, now).forEach(this::expired);
        if (friends.hasChallenge(userId, playerId)) {
            throw new ApiException(HttpStatus.CONFLICT, "challenge_exists", "There is a pending challenge already");
        }
        limiter.acquire("challenge:" + userId, limits.challengePerPlayer());
        Challenge c = new Challenge(UUID.randomUUID(), userId, playerId, req.color(),
                tc == null ? null : tc.initialSec(), tc == null ? null : tc.incrementSec(), now,
                now.plus(Challenge.TTL));
        friends.addChallenge(c);
        events.friendsChanged(userId, playerId);
        Map<UUID, User> players = users.findAllById(List.of(userId, playerId)).stream()
                .collect(Collectors.toMap(User::getId, Function.identity()));
        return FriendDtos.ChallengeDto.from(c, players);
    }

    @Transactional
    public FriendDtos.ChallengeResult act(UUID userId, UUID challengeId, String action) {
        Challenge c = friends.challenge(challengeId)
                .filter(x -> userId.equals(x.fromId()) || userId.equals(x.toId()))
                .orElseThrow(ApiException::notFound);
        boolean mine = userId.equals(c.fromId());
        if (mine != "cancel".equals(action)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "forbidden", "This is the other player's move");
        }
        friends.lockPair(c.fromId(), c.toId());
        Instant now = ServerTime.now(clock);
        // Пока ждали блокировку, вызов мог закрыться: ответ из другой вкладки, отзыв, срок.
        if (!now.isBefore(c.expiresAt()) || !friends.removeChallenge(challengeId)) {
            throw ApiException.notFound();
        }
        if (!"accept".equals(action)) {
            events.challengeClosed(c, "cancel".equals(action) ? "cancelled" : "declined", null);
            return new FriendDtos.ChallengeResult(null);
        }
        boolean challengerWhite = "random".equals(c.color()) ? random.nextBoolean() : "w".equals(c.color());
        // id партии = id вызова: пропустивший событие клиент найдёт её сам.
        Game g = games.save(Game.started(c.id(), c.fromId(), challengerWhite ? c.fromId() : c.toId(),
                challengerWhite ? c.toId() : c.fromId(), c.timeInitialSec(), c.timeIncrementSec(), now));
        events.challengeClosed(c, "accepted", g.getId());
        // Оба садятся играть: остальные отправленные ими вызовы больше не действуют.
        friends.removeChallengesSentBy(c.fromId(), c.toId())
                .forEach(x -> events.challengeClosed(x, "cancelled", null));
        searches.drop(List.of(c.fromId(), c.toId()), SearchOutcome.OTHER_GAME);
        return new FriendDtos.ChallengeResult(g.getId());
    }

    /** Истёкшие вызовы. Срок лежит в БД, поэтому рестарт сервера ничего не теряет. */
    @Scheduled(fixedDelayString = "${app.challenges.sweep-interval-ms:1000}")
    @Transactional
    public void expireDue() {
        friends.removeExpiredChallenges(ServerTime.now(clock)).forEach(this::expired);
    }

    private void expired(Challenge c) {
        events.challengeClosed(c, "expired", null);
    }
}
