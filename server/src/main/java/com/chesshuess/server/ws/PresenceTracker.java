package com.chesshuess.server.ws;

import com.chesshuess.server.api.dto.GameEventDto;
import com.chesshuess.server.service.GameEvents;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Lazy;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.messaging.SessionDisconnectEvent;

/**
 * Статусы присутствия игроков (contract §4, «Присутствие и реконнект»).
 *
 * <p>Состояние ведётся по STOMP-сессиям: у сессии есть подписки на топики партий и, для каждой
 * партии, время последней активности и последний сигнал {@code active}. Статус цвета в партии —
 * лучший среди сессий этого игрока: {@code online}, если хоть одна подписанная сессия активна
 * (последний сигнал {@code true} не старше {@code idle-after}); {@code idle}, если подписки есть,
 * но активных нет; {@code offline}, если подписок нет.
 *
 * <p>Событие {@code presence} уходит при каждом изменении статусов партии и всегда после новой
 * подписки. Переход в {@code idle} по времени — отложенной проверкой через планировщик брокера.
 * Статус влияет только на UI: партию он не заканчивает.
 *
 * <p>Хранится в памяти одного инстанса (при нескольких репликах нужен внешний брокер).
 */
@Component
public class PresenceTracker {

    static final String GAME_HEADER = "chess.gameId";
    static final String COLOR_HEADER = "chess.color";

    public static final String ONLINE = "online";
    public static final String IDLE = "idle";
    public static final String OFFLINE = "offline";

    record Sub(UUID gameId, String color) {
    }

    /** Активность сессии в партии. */
    private static final class Activity {
        Instant lastActiveAt;
        boolean active;

        Activity(Instant now) {
            this.lastActiveAt = now;
            this.active = true;
        }
    }

    private static final class SessionState {
        /** subscriptionId → подписка. */
        final Map<String, Sub> subs = new HashMap<>();
        /** gameId → активность. */
        final Map<UUID, Activity> activity = new HashMap<>();
    }

    private record Status(String w, String b) {
    }

    private static final Status ALL_OFFLINE = new Status(OFFLINE, OFFLINE);

    private final Map<String, SessionState> sessions = new HashMap<>();
    /** Последние разосланные статусы по партиям (пока на партию есть хоть одна подписка). */
    private final Map<UUID, Status> lastSent = new HashMap<>();
    /** Партии, для которых уже запланирована проверка перехода в idle (одна на партию). */
    private final Map<UUID, Instant> pendingCheck = new HashMap<>();

    private final GameEvents events;
    private final TaskScheduler scheduler;
    private final Duration idleAfter;
    private final Clock clock = Clock.systemUTC();

    public PresenceTracker(@Lazy GameEvents events,
                           @Lazy @Qualifier("messageBrokerTaskScheduler") TaskScheduler scheduler,
                           @Value("${app.presence.idle-after:60s}") Duration idleAfter) {
        this.events = events;
        this.scheduler = scheduler;
        this.idleAfter = idleAfter;
    }

    /** Новая подписка на топик партии; считается активностью. */
    public synchronized void subscribed(String sessionId, String subId, UUID gameId, String color) {
        SessionState s = sessions.computeIfAbsent(sessionId, k -> new SessionState());
        s.subs.put(subId, new Sub(gameId, color));
        touch(s, gameId, true);
        publish(gameId, compute(gameId));
    }

    public synchronized void unsubscribed(String sessionId, String subId) {
        SessionState s = sessions.get(sessionId);
        Sub removed = s == null ? null : s.subs.remove(subId);
        if (removed == null) {
            return;
        }
        if (s.subs.values().stream().noneMatch(x -> x.gameId().equals(removed.gameId()))) {
            s.activity.remove(removed.gameId());
        }
        if (s.subs.isEmpty()) {
            sessions.remove(sessionId);
        }
        changed(removed.gameId());
    }

    /**
     * Сигнал активности {@code SEND /app/games/{id}/activity}. Учитывается, только если эта
     * сессия подписана на топик партии (а подписаться может только участник); остальное игнорируется.
     */
    public synchronized void activity(String sessionId, UUID gameId, boolean active) {
        SessionState s = sessions.get(sessionId);
        if (s == null || s.subs.values().stream().noneMatch(x -> x.gameId().equals(gameId))) {
            return;
        }
        touch(s, gameId, active);
        changed(gameId);
    }

    @EventListener
    public void onDisconnect(SessionDisconnectEvent e) {
        disconnected(e.getSessionId());
    }

    synchronized void disconnected(String sessionId) {
        SessionState s = sessions.remove(sessionId);
        if (s != null) {
            s.subs.values().stream().map(Sub::gameId).distinct().forEach(this::changed);
        }
    }

    /** Текущий статус цвета {@code "w"}/{@code "b"} в партии. */
    public synchronized String status(UUID gameId, String color) {
        Instant now = clock.instant();
        boolean subscribed = false;
        for (SessionState s : sessions.values()) {
            if (s.subs.values().stream().noneMatch(x -> x.gameId().equals(gameId) && x.color().equals(color))) {
                continue;
            }
            subscribed = true;
            Activity a = s.activity.get(gameId);
            if (a != null && a.active && now.isBefore(a.lastActiveAt.plus(idleAfter))) {
                return ONLINE;
            }
        }
        return subscribed ? IDLE : OFFLINE;
    }

    private void touch(SessionState s, UUID gameId, boolean active) {
        Activity a = s.activity.get(gameId);
        Instant now = clock.instant();
        if (a == null) {
            a = new Activity(now);
            s.activity.put(gameId, a);
        }
        a.active = active;
        if (active) {
            a.lastActiveAt = now;
            scheduleCheck(gameId, a.lastActiveAt.plus(idleAfter));
        }
    }

    /** Проверка в момент, когда активность «протухнет». Ставится, только если другой ещё нет. */
    private void scheduleCheck(UUID gameId, Instant due) {
        if (pendingCheck.containsKey(gameId)) {
            return;
        }
        pendingCheck.put(gameId, due);
        // +5 мс: проверка не должна сработать раньше срока.
        scheduler.schedule(() -> recheck(gameId), due.plusMillis(5));
    }

    private synchronized void recheck(UUID gameId) {
        pendingCheck.remove(gameId);
        // Момент берём до рассылки: активность, протухшая уже после подсчёта статусов,
        // должна получить свою проверку, иначе переход в idle потеряется.
        Instant now = clock.instant();
        changed(gameId);
        // Следующая проверка — по самой свежей активности, которая ещё не протухла.
        sessions.values().stream()
                .map(s -> s.activity.get(gameId))
                .filter(a -> a != null && a.active)
                .map(a -> a.lastActiveAt.plus(idleAfter))
                .filter(now::isBefore)
                .max(Instant::compareTo)
                .ifPresent(due -> scheduleCheck(gameId, due));
    }

    private Status compute(UUID gameId) {
        return new Status(status(gameId, "w"), status(gameId, "b"));
    }

    /** Разослать presence, если статусы партии изменились. */
    private void changed(UUID gameId) {
        Status now = compute(gameId);
        if (!Objects.equals(lastSent.getOrDefault(gameId, ALL_OFFLINE), now)) {
            publish(gameId, now);
        }
    }

    private void publish(UUID gameId, Status st) {
        if (OFFLINE.equals(st.w()) && OFFLINE.equals(st.b())) {
            lastSent.remove(gameId);
        } else {
            lastSent.put(gameId, st);
        }
        events.publish(gameId, new GameEventDto.Presence(st.w(), st.b()));
    }
}
