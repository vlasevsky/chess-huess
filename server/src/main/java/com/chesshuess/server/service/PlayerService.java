package com.chesshuess.server.service;

import com.chesshuess.server.api.dto.FriendDtos;
import com.chesshuess.server.api.dto.GameDto;
import com.chesshuess.server.api.dto.GameResponses;
import com.chesshuess.server.api.dto.PlayerInfoDto;
import com.chesshuess.server.config.RateLimitProperties;
import com.chesshuess.server.domain.User;
import com.chesshuess.server.repository.FriendRepository;
import com.chesshuess.server.repository.UserRepository;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Поиск игроков и чужой профиль (contract §3 «Друзья», «Чужой профиль и приватность»). */
@Service
public class PlayerService {

    private static final Pattern QUERY = Pattern.compile("[A-Za-z0-9_]{3,20}");
    private static final int SEARCH_LIMIT = 10;

    private final UserRepository users;
    private final FriendRepository friends;
    private final FriendService friendService;
    private final HistoryService history;
    private final RateLimiter limiter;
    private final RateLimitProperties limits;

    public PlayerService(UserRepository users, FriendRepository friends, FriendService friendService,
                         HistoryService history, RateLimiter limiter, RateLimitProperties limits) {
        this.users = users;
        this.friends = friends;
        this.friendService = friendService;
        this.history = history;
        this.limiter = limiter;
        this.limits = limits;
    }

    @Transactional(readOnly = true)
    public FriendDtos.PlayerList search(UUID userId, String raw) {
        friendService.requireAccount(userId);
        String q = raw.strip();
        if (q.startsWith("@")) {
            q = q.substring(1);
        }
        if (!QUERY.matcher(q).matches()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "invalid_params", "q must match " + QUERY);
        }
        limiter.acquire("player-search:" + userId, limits.playerSearchPerPlayer());
        List<UUID> ids = friends.search(userId, q.toLowerCase(Locale.ROOT), SEARCH_LIMIT);
        Map<UUID, User> found = users.findAllById(ids).stream()
                .collect(Collectors.toMap(User::getId, Function.identity()));
        Map<UUID, String> relations = friends.relations(userId, ids);
        return new FriendDtos.PlayerList(ids.stream()
                .map(id -> new FriendDtos.PlayerCard(PlayerInfoDto.from(found.get(id)), relations.get(id))).toList());
    }

    @Transactional(readOnly = true)
    public FriendDtos.PublicProfile profile(UUID userId, UUID playerId) {
        User player = visible(userId, playerId);
        String relation = relation(userId, playerId);
        return new FriendDtos.PublicProfile(PlayerInfoDto.from(player), relation, player.acceptsFriendRequests(),
                seesHistory(player, relation) ? history.stats(playerId) : null);
    }

    @Transactional(readOnly = true)
    public GameResponses.GamePage games(UUID userId, UUID playerId, String mode, String result, UUID opponent,
                                        int limit, String cursor) {
        User player = visible(userId, playerId);
        if (!seesHistory(player, relation(userId, playerId))) {
            throw new ApiException(HttpStatus.FORBIDDEN, "forbidden", "The player hides their games");
        }
        GameResponses.GamePage page = history.list(playerId, mode, result, opponent, limit, cursor);
        return new GameResponses.GamePage(page.items().stream().map(GameDto::withoutInviteCode).toList(),
                page.nextCursor());
    }

    /** Гости и те, кто меня заблокировал, для меня не существуют. */
    private User visible(UUID userId, UUID playerId) {
        return users.findById(playerId)
                .filter(u -> !u.isGuest() && !friends.hasBlocked(playerId, userId))
                .orElseThrow(ApiException::notFound);
    }

    private String relation(UUID userId, UUID playerId) {
        return friends.relations(userId, List.of(playerId)).get(playerId);
    }

    private static boolean seesHistory(User player, String relation) {
        return "self".equals(relation) || switch (player.getHistoryVisibility()) {
            case "all" -> true;
            case "friends" -> "friend".equals(relation);
            default -> false;
        };
    }
}
