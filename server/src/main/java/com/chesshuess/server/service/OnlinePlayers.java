package com.chesshuess.server.service;

import com.chesshuess.server.api.dto.PlayerEventDto;
import com.chesshuess.server.repository.FriendRepository;
import java.time.Clock;
import java.time.Duration;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Lazy;
import org.springframework.context.event.EventListener;
import org.springframework.core.task.TaskRejectedException;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.messaging.SessionDisconnectEvent;

/**
 * Кто сейчас на сайте (contract §3 «Друзья», статус «в сети»): у игрока есть подписка на его личный
 * канал. Друзья получают {@code friend_online} при первой подписке и через {@code offline-grace} после
 * последней отписки, чтобы статус не мигал при обновлении страницы.
 *
 * <p>Хранится в памяти одного инстанса, как и {@link com.chesshuess.server.ws.PresenceTracker}.
 */
@Component
public class OnlinePlayers {

    private record Sub(String sessionId, String subId) {
    }

    private final Map<Sub, UUID> subs = new HashMap<>();
    /** Кого друзья видят в сети: с подписками или в пределах отсрочки. */
    private final Set<UUID> online = new HashSet<>();

    private final FriendRepository friends;
    private final PlayerEvents events;
    private final TaskScheduler scheduler;
    private final Clock clock;
    private final Duration offlineGrace;

    public OnlinePlayers(FriendRepository friends, @Lazy PlayerEvents events,
                         @Lazy @Qualifier("messageBrokerTaskScheduler") TaskScheduler scheduler, Clock clock,
                         @Value("${app.presence.offline-grace:5s}") Duration offlineGrace) {
        this.friends = friends;
        this.events = events;
        this.scheduler = scheduler;
        this.clock = clock;
        this.offlineGrace = offlineGrace;
    }

    public synchronized boolean isOnline(UUID playerId) {
        return online.contains(playerId);
    }

    /** Подписка есть прямо сейчас, без отсрочки. */
    public synchronized boolean isSubscribed(UUID playerId) {
        return subs.containsValue(playerId);
    }

    public void subscribed(String sessionId, String subId, UUID playerId) {
        boolean came;
        synchronized (this) {
            subs.put(new Sub(sessionId, subId), playerId);
            came = online.add(playerId);
        }
        if (came) {
            tellFriends(playerId);
        }
    }

    public synchronized void unsubscribed(String sessionId, String subId) {
        UUID playerId = subs.remove(new Sub(sessionId, subId));
        if (playerId != null) {
            checkLater(playerId);
        }
    }

    @EventListener
    public synchronized void onDisconnect(SessionDisconnectEvent e) {
        Set<UUID> gone = new HashSet<>();
        subs.entrySet().removeIf(s -> {
            boolean closed = s.getKey().sessionId().equals(e.getSessionId());
            if (closed) {
                gone.add(s.getValue());
            }
            return closed;
        });
        gone.forEach(this::checkLater);
    }

    private void checkLater(UUID playerId) {
        if (subs.containsValue(playerId)) {
            return;
        }
        try {
            scheduler.schedule(() -> leave(playerId), clock.instant().plus(offlineGrace));
        } catch (TaskRejectedException e) {
            // Сервер останавливается и закрывает соединения: сообщать уже некому.
        }
    }

    private void leave(UUID playerId) {
        boolean left;
        synchronized (this) {
            left = !subs.containsValue(playerId) && online.remove(playerId);
        }
        if (left) {
            tellFriends(playerId);
        }
    }

    /** Статус берём в момент отправки: последнее событие всегда верное, даже если вход и выход столкнулись. */
    private void tellFriends(UUID playerId) {
        for (FriendRepository.Link f : friends.friends(playerId)) {
            if (isOnline(f.playerId())) {
                events.publish(f.playerId(), new PlayerEventDto.FriendOnline(playerId, isOnline(playerId)));
            }
        }
    }
}
