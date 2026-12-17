package com.chesshuess.server.service;

import com.chesshuess.server.repository.GameRepository;
import java.time.Clock;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Серверный таймер партий (contract §3–4): флаг без хода соперника, 30 с на первый ход,
 * 24 ч на waiting. Раз в {@code app.clock.sweep-interval-ms} ищет партии с наступившим сроком
 * и закрывает каждую в своей транзакции под блокировкой строки — безопасно при гонке с ходом
 * и при нескольких инстансах. Срок хранится в БД, поэтому рестарт сервера ничего не теряет.
 */
@Component
public class GameClockSweeper {

    private static final Logger log = LoggerFactory.getLogger(GameClockSweeper.class);

    private final GameRepository games;
    private final GameService service;
    private final Clock clock;
    private final boolean enabled;

    public GameClockSweeper(GameRepository games, GameService service, Clock clock,
                            @Value("${app.clock.timer-enabled:true}") boolean enabled) {
        this.games = games;
        this.service = service;
        this.clock = clock;
        this.enabled = enabled;
    }

    @Scheduled(fixedDelayString = "${app.clock.sweep-interval-ms:250}")
    void tick() {
        if (enabled) {
            sweep();
        }
    }

    /** Закрывает все партии с наступившим сроком. */
    public void sweep() {
        for (UUID id : games.findDueIds(ServerTime.now(clock))) {
            try {
                service.expireIfDue(id);
            } catch (RuntimeException e) {
                log.warn("Could not expire game {}", id, e);
            }
        }
    }
}
