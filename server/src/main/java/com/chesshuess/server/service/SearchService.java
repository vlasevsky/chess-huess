package com.chesshuess.server.service;

import com.chesshuess.server.api.dto.PlayerEventDto;
import com.chesshuess.server.api.dto.SearchDtos.SearchState;
import com.chesshuess.server.api.dto.TimeControlDto;
import com.chesshuess.server.config.RatedProperties;
import com.chesshuess.server.domain.Game;
import com.chesshuess.server.domain.MatchSearch;
import com.chesshuess.server.domain.User;
import com.chesshuess.server.repository.FriendRepository;
import com.chesshuess.server.repository.GameRepository;
import com.chesshuess.server.repository.SearchRepository;
import com.chesshuess.server.repository.UserRepository;
import java.security.SecureRandom;
import java.time.Clock;
import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.interceptor.TransactionAspectSupport;

/** Поиск соперника (contract §3 «Рейтинговая игра»). Кого с кем свести, решает {@link Matchmaker}. */
@Service
public class SearchService {

    /** contract §1: рейтинговые контроли времени 3+2, 5+0, 10+0. */
    static final Set<TimeControlDto> RATED_PRESETS = Set.of(
            new TimeControlDto(180, 2), new TimeControlDto(300, 0), new TimeControlDto(600, 0));

    private final SearchRepository searches;
    private final GameRepository games;
    private final UserRepository users;
    private final FriendRepository friends;
    private final PlayerEvents events;
    private final RatedProperties props;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    public SearchService(SearchRepository searches, GameRepository games, UserRepository users,
                         FriendRepository friends, PlayerEvents events, RatedProperties props, Clock clock) {
        this.searches = searches;
        this.games = games;
        this.users = users;
        this.friends = friends;
        this.events = events;
        this.props = props;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public SearchState state(UUID userId) {
        requireAccount(userId);
        return read(userId);
    }

    @Transactional
    public SearchState start(UUID userId, TimeControlDto tc) {
        User me = requireAccount(userId);
        if (!props.enabled()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "rated_disabled", "Rated games are turned off");
        }
        if (!RATED_PRESETS.contains(tc)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "invalid_params",
                    "timeControl must be one of 3+2, 5+0, 10+0");
        }
        friends.lockPair(userId, userId); // подбор держит ту же блокировку, пока создаёт партию
        if (activeGame(userId) == null && searches.add(new MatchSearch(userId, tc.initialSec(), tc.incrementSec(),
                ServerTime.now(clock), me.getRating()))) {
            events.searchChanged(userId);
        }
        return read(userId);
    }

    @Transactional
    public SearchState cancel(UUID userId) {
        requireAccount(userId);
        drop(List.of(userId));
        return read(userId);
    }

    /** Снимает поиски игроков, если они идут. */
    @Transactional
    public void drop(Collection<UUID> playerIds) {
        searches.remove(playerIds).forEach(events::searchChanged);
    }

    /**
     * Начинает партию двух ищущих.
     *
     * @return false — кто-то из них уже не ищет, ничего не изменилось
     */
    @Transactional
    public boolean match(MatchSearch a, MatchSearch b) {
        List<UUID> pair = List.of(a.playerId(), b.playerId());
        friends.lockPair(a.playerId(), b.playerId());
        boolean blocked = friends.hasBlocked(a.playerId(), b.playerId())
                || friends.hasBlocked(b.playerId(), a.playerId());
        if (blocked || pair.stream().anyMatch(id -> activeGame(id) != null)) {
            return false;
        }
        if (searches.remove(pair).size() < 2) {
            TransactionAspectSupport.currentTransactionStatus().setRollbackOnly(); // второй поиск продолжается
            return false;
        }
        boolean firstWhite = playsWhite(a.playerId(), b.playerId());
        Game g = games.save(Game.rated(pair.get(firstWhite ? 0 : 1), pair.get(firstWhite ? 1 : 0),
                a.timeInitialSec(), a.timeIncrementSec(), ServerTime.now(clock)));
        pair.forEach(id -> events.publish(id, new PlayerEventDto.MatchFound(g.getId())));
        return true;
    }

    /** Белыми играет тот, у кого белых партий меньше относительно чёрных; поровну — случайно. */
    private boolean playsWhite(UUID a, UUID b) {
        long diff = games.whiteSurplus(a) - games.whiteSurplus(b);
        return diff == 0 ? random.nextBoolean() : diff < 0;
    }

    private SearchState read(UUID userId) {
        return SearchState.of(searches.of(userId).orElse(null), activeGame(userId));
    }

    private UUID activeGame(UUID userId) {
        return games.findActiveRatedIds(userId).stream().findFirst().orElse(null);
    }

    private User requireAccount(UUID userId) {
        User u = users.findById(userId).orElseThrow(ApiException::unauthorized);
        if (u.isGuest()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "forbidden", "Rated games need an account");
        }
        return u;
    }
}
