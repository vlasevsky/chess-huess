package com.chesshuess.server.service;

import com.chesshuess.server.api.dto.PlayerEventDto;
import com.chesshuess.server.api.dto.SearchDtos.SearchState;
import com.chesshuess.server.api.dto.TimeControlDto;
import com.chesshuess.server.config.RatedProperties;
import com.chesshuess.server.domain.Game;
import com.chesshuess.server.domain.MatchSearch;
import com.chesshuess.server.domain.SearchOutcome;
import com.chesshuess.server.domain.User;
import com.chesshuess.server.repository.AiPlayerRepository;
import com.chesshuess.server.repository.AiPlayerRepository.Order;
import com.chesshuess.server.repository.FriendRepository;
import com.chesshuess.server.repository.GameRepository;
import com.chesshuess.server.repository.SearchRepository;
import com.chesshuess.server.repository.UserRepository;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;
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

    /** Слабее ИИ-игроков нет: игроку ниже этого рейтинга достаётся самый слабый. */
    private static final int AI_LOWEST_ANCHOR = 600;

    private final SearchRepository searches;
    private final GameRepository games;
    private final UserRepository users;
    private final FriendRepository friends;
    private final AiPlayerRepository ai;
    private final PlayerEvents events;
    private final RatedProperties props;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    public SearchService(SearchRepository searches, GameRepository games, UserRepository users,
                         FriendRepository friends, AiPlayerRepository ai, PlayerEvents events, RatedProperties props,
                         Clock clock) {
        this.searches = searches;
        this.games = games;
        this.users = users;
        this.friends = friends;
        this.ai = ai;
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
        Instant now = ServerTime.now(clock);
        if (activeGame(userId) == null && searches.add(new MatchSearch(userId, tc.initialSec(), tc.incrementSec(),
                now, now.plus(AiSearchTime.pick(me.getRating(), props.ai(), random)), me.getRating()))) {
            events.searchChanged(userId);
        }
        return read(userId);
    }

    @Transactional
    public SearchState cancel(UUID userId) {
        requireAccount(userId);
        drop(List.of(userId), SearchOutcome.CANCELLED);
        return read(userId);
    }

    /** Снимает поиски игроков, если они идут. */
    @Transactional
    public void drop(Collection<UUID> playerIds, SearchOutcome why) {
        Instant now = ServerTime.now(clock);
        searches.remove(playerIds).forEach(s -> {
            searches.log(s, why, null, now);
            events.searchChanged(s.playerId());
        });
    }

    /** Удаление аккаунта: снимает поиск и стирает прошлые. */
    @Transactional
    public void forget(UUID userId) {
        drop(List.of(userId), SearchOutcome.CANCELLED);
        searches.forget(userId);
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
        UUID game = begin(a, b.playerId());
        searches.log(a, SearchOutcome.HUMAN, game, ServerTime.now(clock));
        searches.log(b, SearchOutcome.HUMAN, game, ServerTime.now(clock));
        return true;
    }

    public enum AiMatch { STARTED, NO_LONGER_SEARCHING, NO_FREE_AI }

    /** Начинает партию ищущего со свободным ИИ-игроком близкого рейтинга. */
    @Transactional
    public AiMatch matchAi(MatchSearch s) {
        UUID me = s.playerId();
        friends.lockPair(me, me);
        if (activeGame(me) != null || searches.of(me).isEmpty()) {
            return AiMatch.NO_LONGER_SEARCHING;
        }
        // Второй взгляд на партии: пока мы ждали строку ИИ-игрока, его мог взять другой сервер.
        UUID ai = freeAi(me, s.rating()).filter(id -> activeGame(id) == null).orElse(null);
        if (ai == null) {
            return AiMatch.NO_FREE_AI;
        }
        searches.remove(List.of(me));
        searches.log(s, SearchOutcome.AI, begin(s, ai), ServerTime.now(clock));
        return AiMatch.STARTED;
    }

    private Optional<UUID> freeAi(UUID me, int rating) {
        RatedProperties.Ai p = props.ai();
        Instant rested = ServerTime.now(clock).minus(p.rest());
        for (int recent : List.of(p.recentOpponents(), p.recentAtLeast())) {
            if (rating > p.topRating()) {
                Optional<UUID> weaker = ai.lockFree(me, rating - 200, rating - 100, recent, Order.RANDOM, rested)
                        .or(() -> ai.lockFree(me, 0, rating, recent, Order.STRONGEST, rested));
                if (weaker.isPresent()) {
                    return weaker;
                }
                continue;
            }
            for (int window : p.windows()) {
                Optional<UUID> near = ai.lockFree(me, rating - window, rating + window, recent, Order.RANDOM, rested);
                if (near.isPresent()) {
                    return near;
                }
            }
            if (rating < AI_LOWEST_ANCHOR) {
                Optional<UUID> weakest = ai.lockFree(me, 0, Integer.MAX_VALUE, recent, Order.WEAKEST, rested);
                if (weakest.isPresent()) {
                    return weakest;
                }
            }
        }
        return Optional.empty();
    }

    private UUID begin(MatchSearch s, UUID opponent) {
        UUID me = s.playerId();
        boolean white = playsWhite(me, opponent);
        Game g = games.saveAndFlush(Game.rated(white ? me : opponent, white ? opponent : me, s.timeInitialSec(),
                s.timeIncrementSec(), ServerTime.now(clock)));
        List.of(me, opponent).forEach(id -> events.publish(id, new PlayerEventDto.MatchFound(g.getId())));
        return g.getId();
    }

    /**
     * Блокирует пару до конца транзакции и говорит, кто из неё уже играет другую рейтинговую партию.
     * Нужно реваншу: пока его ждали, один из игроков мог начать другую партию.
     */
    @Transactional
    public Optional<UUID> busyOne(UUID a, UUID b) {
        friends.lockPair(a, b);
        return Stream.of(a, b).filter(id -> activeGame(id) != null).findFirst();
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
