package com.chesshuess.server.ws;

import com.chesshuess.server.api.dto.GameEventDto;
import com.chesshuess.server.service.GameEvents;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.context.annotation.Lazy;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.messaging.SessionDisconnectEvent;

/**
 * Кто из игроков сейчас подписан на топик партии. Игрок онлайн, пока у него есть
 * хотя бы одна подписка. Хранится в памяти одного инстанса (для MVP хватает).
 */
@Component
public class PresenceTracker {

    static final String GAME_HEADER = "chess.gameId";
    static final String COLOR_HEADER = "chess.color";

    record Sub(UUID gameId, String color) {
    }

    /** sessionId → subscriptionId → подписка. */
    private final Map<String, Map<String, Sub>> sessions = new ConcurrentHashMap<>();
    private final GameEvents events;

    public PresenceTracker(@Lazy GameEvents events) {
        this.events = events;
    }

    public void subscribed(String sessionId, String subId, UUID gameId, String color) {
        sessions.computeIfAbsent(sessionId, k -> new ConcurrentHashMap<>()).put(subId, new Sub(gameId, color));
        broadcast(gameId);
    }

    public void unsubscribed(String sessionId, String subId) {
        Map<String, Sub> subs = sessions.get(sessionId);
        Sub removed = subs == null ? null : subs.remove(subId);
        if (removed != null) {
            broadcast(removed.gameId());
        }
    }

    @EventListener
    public void onDisconnect(SessionDisconnectEvent e) {
        Map<String, Sub> subs = sessions.remove(e.getSessionId());
        if (subs != null) {
            subs.values().stream().map(Sub::gameId).distinct().forEach(this::broadcast);
        }
    }

    public boolean isOnline(UUID gameId, String color) {
        return sessions.values().stream()
                .flatMap(m -> m.values().stream())
                .anyMatch(s -> s.gameId().equals(gameId) && s.color().equals(color));
    }

    private void broadcast(UUID gameId) {
        events.publish(gameId, new GameEventDto.Presence(isOnline(gameId, "w"), isOnline(gameId, "b")));
    }
}
