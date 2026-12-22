package com.chesshuess.server.service;

import com.chesshuess.server.ai.ChessEngine;
import com.chesshuess.server.config.RatedProperties;
import com.chesshuess.server.domain.MatchSearch;
import com.chesshuess.server.domain.SearchOutcome;
import com.chesshuess.server.repository.SearchRepository;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Подбор соперника для рейтинговой партии. Раз в {@code app.rated.matching-interval-ms} снимает поиски
 * тех, кто ушёл с сайта, и сводит остальных: ближайший по рейтингу с тем же контролем времени внутри
 * окна, окно растёт с ожиданием. Кто не нашёл живого за своё время поиска, играет с ИИ-игроком.
 * Каждая пара — своя транзакция ({@link SearchService#match}).
 */
@Component
public class Matchmaker {

    private static final Logger log = LoggerFactory.getLogger(Matchmaker.class);

    private static final Duration NO_AI_WARNING_EVERY = Duration.ofMinutes(1);

    private final SearchRepository searches;
    private final SearchService service;
    private final OnlinePlayers online;
    private final ChessEngine engine;
    private final RatedProperties props;
    private final Clock clock;
    /** Когда ищущего последний раз видели на сайте. В памяти: после рестарта у всех снова есть время вернуться. */
    private final Map<UUID, Instant> lastSeen = new HashMap<>();
    private Instant lastNoAiWarning = Instant.EPOCH;

    public Matchmaker(SearchRepository searches, SearchService service, OnlinePlayers online,
                      ChessEngine engine, RatedProperties props, Clock clock) {
        this.searches = searches;
        this.service = service;
        this.online = online;
        this.engine = engine;
        this.props = props;
        this.clock = clock;
    }

    @Scheduled(fixedDelayString = "${app.rated.matching-interval-ms:1000}")
    void tick() {
        if (props.timerEnabled()) {
            run();
        }
    }

    /** Один проход подбора. */
    public synchronized void run() {
        Instant now = ServerTime.now(clock);
        List<MatchSearch> waiting = new ArrayList<>(searches.all());
        dropAbsent(waiting, now);
        // Кто переподключается, пока ждёт: партия с ним отменилась бы, не начавшись.
        waiting.removeIf(s -> !online.isSubscribed(s.playerId()));
        Set<UUID> taken = new HashSet<>();
        for (MatchSearch s : waiting) {
            if (taken.contains(s.playerId())) {
                continue;
            }
            List<MatchSearch> rivals = waiting.stream()
                    .filter(o -> !o.playerId().equals(s.playerId()) && !taken.contains(o.playerId()))
                    .filter(o -> o.sameTimeControl(s) && distance(s, o) <= Math.max(window(s, now), window(o, now)))
                    .sorted(Comparator.comparingInt(o -> distance(s, o))) // при равенстве — кто ждёт дольше
                    .toList();
            for (MatchSearch o : rivals) {
                if (matched(s, o)) {
                    taken.add(s.playerId());
                    taken.add(o.playerId());
                    break;
                }
            }
        }
        if (props.ai().enabled()) {
            List<MatchSearch> due = waiting.stream()
                    .filter(s -> !taken.contains(s.playerId()) && !now.isBefore(s.aiAfter())).toList();
            // Движок не отвечает: ИИ-игрок сел бы за доску и не ходил. Поиск живого продолжается.
            if (!due.isEmpty() && engine.available()) {
                due.forEach(s -> matchAi(s, now));
            }
        }
    }

    /** Время поиска живого вышло. Свободного ИИ-игрока нет — поиск продолжается, а мы узнаём об этом из лога. */
    private void matchAi(MatchSearch s, Instant now) {
        try {
            if (service.matchAi(s) == SearchService.AiMatch.NO_FREE_AI
                    && Duration.between(lastNoAiWarning, now).compareTo(NO_AI_WARNING_EVERY) >= 0) {
                lastNoAiWarning = now;
                log.warn("ai-pool-empty: no free AI player near rating {}, the search goes on", s.rating());
            }
        } catch (RuntimeException e) {
            log.warn("Could not start a rated game with an AI player for {}", s.playerId(), e);
        }
    }

    private boolean matched(MatchSearch a, MatchSearch b) {
        try {
            return service.match(a, b);
        } catch (RuntimeException e) {
            log.warn("Could not start a rated game for {} and {}", a.playerId(), b.playerId(), e);
            return false;
        }
    }

    /** Убирает из {@code waiting} и снимает поиски тех, кого давно нет; режим выключен — снимает все. */
    private void dropAbsent(List<MatchSearch> waiting, Instant now) {
        lastSeen.keySet().retainAll(waiting.stream().map(MatchSearch::playerId).collect(Collectors.toSet()));
        List<UUID> gone = new ArrayList<>();
        for (MatchSearch s : waiting) {
            UUID id = s.playerId();
            if (online.isSubscribed(id)) {
                lastSeen.put(id, now);
            }
            Instant seen = lastSeen.computeIfAbsent(id, x -> now);
            if (!props.enabled() || Duration.between(seen, now).compareTo(props.searchOfflineTimeout()) >= 0) {
                gone.add(id);
            }
        }
        if (!gone.isEmpty()) {
            service.drop(gone, SearchOutcome.LEFT);
            waiting.removeIf(s -> gone.contains(s.playerId()));
        }
    }

    private static int distance(MatchSearch a, MatchSearch b) {
        return Math.abs(a.rating() - b.rating());
    }

    /** На сколько соперник может отличаться по рейтингу после такого ожидания. */
    private int window(MatchSearch s, Instant now) {
        RatedProperties.Window w = props.window();
        long steps = Math.max(0, Duration.between(s.startedAt(), now).toMillis()) / w.every().toMillis();
        return (int) Math.min(w.max(), w.start() + steps * w.step());
    }
}
