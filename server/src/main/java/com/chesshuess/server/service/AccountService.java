package com.chesshuess.server.service;

import com.chesshuess.server.api.dto.PrivacyDto;
import com.chesshuess.server.domain.Challenge;
import com.chesshuess.server.domain.User;
import com.chesshuess.server.repository.FriendRepository;
import com.chesshuess.server.repository.GameRepository;
import com.chesshuess.server.repository.UserRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Приватность и удаление аккаунта (contract §3 «Чужой профиль и приватность»). */
@Service
public class AccountService {

    private final UserRepository users;
    private final FriendRepository friends;
    private final GameRepository games;
    private final GameService gameService;
    private final SearchService searches;
    private final ProgressService progress;
    private final TokenService tokens;
    private final PlayerEvents events;
    private final Clock clock;

    public AccountService(UserRepository users, FriendRepository friends, GameRepository games,
                          GameService gameService, SearchService searches, ProgressService progress,
                          TokenService tokens, PlayerEvents events, Clock clock) {
        this.users = users;
        this.friends = friends;
        this.games = games;
        this.gameService = gameService;
        this.searches = searches;
        this.progress = progress;
        this.tokens = tokens;
        this.events = events;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public PrivacyDto privacy(UUID userId) {
        return PrivacyDto.from(account(userId));
    }

    /** {@code null} — поле не меняем. Значения уже проверены при разборе запроса. */
    @Transactional
    public PrivacyDto updatePrivacy(UUID userId, PrivacyDto changes) {
        User me = account(userId);
        me.updatePrivacy(changes.history(), changes.friendRequests(), ServerTime.now(clock));
        return PrivacyDto.from(me);
    }

    @Transactional
    public void delete(UUID userId) {
        gameService.lockUnfinished(userId);
        // Ждём чужие заявки и ответы на вызовы: после удаления новых связей не появится.
        friends.lockPair(userId, userId);
        User me = account(userId);
        Instant now = ServerTime.now(clock);

        List<UUID> linked = friends.linked(userId);
        List<Challenge> challenges = friends.removeChallengesOf(userId);
        friends.removeAllLinks(userId);
        searches.forget(userId);
        tokens.revokeAll(userId);
        // Имя стираем до закрытия партий: соперник уже в game_over видит «Удалённый игрок».
        me.anonymize(now);
        users.saveAndFlush(me);
        gameService.leaveAll(userId);
        me.resetRating(); // только теперь: соперникам засчитан настоящий рейтинг
        games.deleteVsAi(userId);
        progress.forget(userId);

        challenges.forEach(c -> events.challengeClosed(c, "cancelled", null));
        linked.forEach(events::friendsChanged);
        events.friendsChanged(userId); // остальные вкладки узнают, что токен больше не действует
    }

    private User account(UUID userId) {
        User u = users.findById(userId).orElseThrow(ApiException::unauthorized);
        if (u.isGuest()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "forbidden", "Guests have no account settings");
        }
        return u;
    }
}
