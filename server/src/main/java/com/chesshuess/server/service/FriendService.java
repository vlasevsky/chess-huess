package com.chesshuess.server.service;

import com.chesshuess.server.api.dto.FriendDtos;
import com.chesshuess.server.api.dto.PlayerInfoDto;
import com.chesshuess.server.config.RateLimitProperties;
import com.chesshuess.server.domain.Challenge;
import com.chesshuess.server.domain.User;
import com.chesshuess.server.repository.FriendRepository;
import com.chesshuess.server.repository.FriendRepository.Link;
import com.chesshuess.server.repository.UserRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Друзья, заявки и блокировки (contract §3 «Друзья»). */
@Service
public class FriendService {

    static final int MAX_FRIENDS = 200;
    static final int MAX_OUTGOING = 50;

    private final FriendRepository friends;
    private final UserRepository users;
    private final OnlinePlayers online;
    private final PlayerEvents events;
    private final RateLimiter limiter;
    private final RateLimitProperties limits;
    private final Clock clock;

    public FriendService(FriendRepository friends, UserRepository users, OnlinePlayers online, PlayerEvents events,
                         RateLimiter limiter, RateLimitProperties limits, Clock clock) {
        this.friends = friends;
        this.users = users;
        this.online = online;
        this.events = events;
        this.limiter = limiter;
        this.limits = limits;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public FriendDtos.FriendsState state(UUID userId) {
        requireAccount(userId);
        return read(userId);
    }

    @Transactional
    public FriendDtos.FriendsState act(UUID userId, UUID playerId, String action) {
        requireAccount(userId);
        if (userId.equals(playerId)) {
            throw ApiException.notFound();
        }
        friends.lockPair(userId, playerId);
        User player = users.findById(playerId).filter(u -> !u.isGuest()).orElseThrow(ApiException::notFound);
        // Заблокированный о блокировке не узнаёт: для него этого игрока просто нет.
        if (!"unblock".equals(action) && friends.hasBlocked(playerId, userId)) {
            throw ApiException.notFound();
        }
        boolean changed = switch (action) {
            case "request" -> request(userId, player);
            case "accept" -> accept(userId, playerId);
            case "decline" -> answered(friends.removeRequest(playerId, userId));
            case "cancel" -> answered(friends.removeRequest(userId, playerId));
            case "remove" -> remove(userId, playerId);
            case "block" -> block(userId, playerId);
            case "unblock" -> friends.unblock(userId, playerId);
            default -> throw new IllegalArgumentException(action);
        };
        if (changed) {
            events.friendsChanged(userId, playerId);
        }
        return read(userId);
    }

    private boolean request(UUID userId, User player) {
        UUID playerId = player.getId();
        if (friends.hasBlocked(userId, playerId)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "forbidden", "Unblock the player first");
        }
        if (friends.areFriends(userId, playerId) || friends.hasRequest(userId, playerId)) {
            return false;
        }
        if (friends.hasRequest(playerId, userId)) {
            return accept(userId, playerId); // встречная заявка
        }
        if (!player.acceptsFriendRequests()) {
            throw new ApiException(HttpStatus.CONFLICT, "requests_closed", "The player does not accept friend requests");
        }
        if (friends.outgoing(userId).size() >= MAX_OUTGOING || friends.friends(userId).size() >= MAX_FRIENDS) {
            throw limitReached();
        }
        limiter.acquire("friend-request:" + userId, limits.friendRequestPerPlayer());
        friends.addRequest(userId, playerId, ServerTime.now(clock));
        return true;
    }

    private boolean accept(UUID userId, UUID playerId) {
        if (!friends.hasRequest(playerId, userId)) {
            throw noRequest();
        }
        if (friends.friends(userId).size() >= MAX_FRIENDS || friends.friends(playerId).size() >= MAX_FRIENDS) {
            throw limitReached();
        }
        friends.removeRequest(playerId, userId);
        friends.addFriends(userId, playerId, ServerTime.now(clock));
        return true;
    }

    private static boolean answered(boolean removed) {
        if (!removed) {
            throw noRequest();
        }
        return true;
    }

    private boolean remove(UUID userId, UUID playerId) {
        if (!friends.removeFriends(userId, playerId)) {
            return false;
        }
        dropChallenges(userId, playerId);
        return true;
    }

    private boolean block(UUID userId, UUID playerId) {
        friends.removeFriends(userId, playerId);
        friends.removeRequest(userId, playerId);
        friends.removeRequest(playerId, userId);
        dropChallenges(userId, playerId);
        friends.block(userId, playerId, ServerTime.now(clock));
        return true;
    }

    private void dropChallenges(UUID a, UUID b) {
        friends.removeChallengesBetween(a, b).forEach(c -> events.challengeClosed(c, "cancelled", null));
    }

    private FriendDtos.FriendsState read(UUID userId) {
        Instant now = ServerTime.now(clock);
        List<Link> mine = friends.friends(userId);
        List<Link> incoming = friends.incoming(userId);
        List<Link> outgoing = friends.outgoing(userId);
        List<Link> blocked = friends.blocked(userId);
        List<Challenge> challenges = friends.challenges(userId, now);

        List<UUID> ids = Stream.concat(
                Stream.of(mine, incoming, outgoing, blocked).flatMap(List::stream).map(Link::playerId),
                challenges.stream().flatMap(c -> Stream.of(c.fromId(), c.toId()))).distinct().toList();
        Map<UUID, User> players = users.findAllById(ids).stream()
                .collect(Collectors.toMap(User::getId, Function.identity()));
        Function<Link, PlayerInfoDto> info = l -> PlayerInfoDto.from(players.get(l.playerId()));
        return new FriendDtos.FriendsState(
                mine.stream().map(l -> new FriendDtos.Friend(info.apply(l), online.isOnline(l.playerId()), l.createdAt()))
                        .sorted(Comparator.comparing((FriendDtos.Friend f) -> !f.online())
                                .thenComparing(f -> f.player().displayName(), String.CASE_INSENSITIVE_ORDER))
                        .toList(),
                incoming.stream().map(l -> new FriendDtos.FriendRequest(info.apply(l), l.createdAt())).toList(),
                outgoing.stream().map(l -> new FriendDtos.FriendRequest(info.apply(l), l.createdAt())).toList(),
                blocked.stream().map(info).toList(),
                challenges.stream().map(c -> FriendDtos.ChallengeDto.from(c, players)).toList());
    }

    void requireAccount(UUID userId) {
        if (users.findById(userId).orElseThrow(ApiException::unauthorized).isGuest()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "forbidden", "Friends need an account");
        }
    }

    private static ApiException noRequest() {
        return new ApiException(HttpStatus.CONFLICT, "no_request", "There is no such friend request");
    }

    private static ApiException limitReached() {
        return new ApiException(HttpStatus.CONFLICT, "friend_limit", "Too many friends or pending requests");
    }
}
