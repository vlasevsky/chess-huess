package com.chesshuess.server.ws;

import com.chesshuess.server.api.dto.GameEventDto;
import com.chesshuess.server.domain.Game;
import com.chesshuess.server.repository.GameRepository;
import com.chesshuess.server.repository.UserRepository;
import com.chesshuess.server.service.GameEvents;
import com.chesshuess.server.service.OnlinePlayers;
import com.chesshuess.server.service.PlayerEvents;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.security.Principal;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.context.annotation.Lazy;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.MessageDeliveryException;
import org.springframework.messaging.MessageHandler;
import org.springframework.messaging.simp.broker.SimpleBrokerMessageHandler;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ExecutorChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.stereotype.Component;

/**
 * CONNECT — проверка JWT из заголовка Authorization; SUBSCRIBE — только участник партии
 * на /topic/games/{id} или сам игрок с аккаунтом на свой /topic/players/{id}; SEND принимается только как сигнал активности
 * {@code /app/games/{id}/activity} и до брокера не доходит (остальные SEND молча отбрасываются,
 * ходы идут через REST). После обработки брокером сообщает {@link PresenceTracker} о подписках,
 * чтобы новый подписчик сам получил событие presence.
 */
@Component
public class StompAuthInterceptor implements ExecutorChannelInterceptor {

    private static final Pattern GAME_TOPIC = Pattern.compile("^/topic/games/([0-9a-fA-F-]{36})$");
    private static final String PLAYER_HEADER = "chess.playerId";
    private static final Pattern ACTIVITY = Pattern.compile("^/app/games/([0-9a-fA-F-]{36})/activity$");
    private static final Pattern REACTION = Pattern.compile("^/app/games/([0-9a-fA-F-]{36})/reaction$");
    private static final Set<String> REACTION_CODES = Set.of("gl", "nice", "sorry", "noob", "gg");
    private static final long REACTION_COOLDOWN_MS = 2500L;

    private final JwtDecoder jwt;
    private final GameRepository games;
    private final UserRepository users;
    private final PresenceTracker presence;
    private final OnlinePlayers onlinePlayers;
    private final GameEvents events;
    private final ObjectMapper json;
    private final ConcurrentHashMap<String, Long> lastReactionAt = new ConcurrentHashMap<>();

    public StompAuthInterceptor(JwtDecoder jwt, GameRepository games, UserRepository users,
                                PresenceTracker presence, OnlinePlayers onlinePlayers,
                                @Lazy GameEvents events, ObjectMapper json) {
        this.jwt = jwt;
        this.games = games;
        this.users = users;
        this.presence = presence;
        this.onlinePlayers = onlinePlayers;
        this.events = events;
        this.json = json;
    }

    public record UserPrincipal(UUID id) implements Principal {
        @Override
        public String getName() {
            return id.toString();
        }
    }

    @Override
    public Message<?> preSend(Message<?> message, MessageChannel channel) {
        StompHeaderAccessor acc = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
        if (acc == null || acc.getCommand() == null) {
            return message;
        }
        switch (acc.getCommand()) {
            case CONNECT -> acc.setUser(new UserPrincipal(authenticate(acc)));
            case SUBSCRIBE -> {
                UUID userId = userId(acc);
                if (PlayerEvents.topic(userId).equals(acc.getDestination())) {
                    if (users.findById(userId).filter(u -> !u.isGuest()).isEmpty()) {
                        throw new MessageDeliveryException("forbidden");
                    }
                    acc.setHeader(PLAYER_HEADER, userId);
                    return message;
                }
                Game g = gameFromTopic(acc.getDestination())
                        .filter(x -> x.colorOf(userId) != null)
                        .orElseThrow(() -> new MessageDeliveryException("not_found"));
                acc.setHeader(PresenceTracker.COLOR_HEADER, g.colorOf(userId));
                acc.setHeader(PresenceTracker.GAME_HEADER, g.getId());
            }
            case SEND -> {
                activity(acc, message.getPayload());
                reaction(acc, message.getPayload());
                return null; // ни один SEND не уходит брокеру
            }
            default -> {
            }
        }
        return message;
    }

    @Override
    public void afterMessageHandled(Message<?> message, MessageChannel channel, MessageHandler handler,
                                    Exception ex) {
        if (ex != null || !(handler instanceof SimpleBrokerMessageHandler)) {
            return;
        }
        StompHeaderAccessor acc = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
        if (acc == null || acc.getCommand() == null) {
            return;
        }
        if (acc.getCommand() == StompCommand.SUBSCRIBE) {
            if (acc.getHeader(PLAYER_HEADER) instanceof UUID playerId) {
                onlinePlayers.subscribed(acc.getSessionId(), acc.getSubscriptionId(), playerId);
                return;
            }
            Object game = acc.getHeader(PresenceTracker.GAME_HEADER);
            Object color = acc.getHeader(PresenceTracker.COLOR_HEADER);
            if (game instanceof UUID gameId && color instanceof String c) {
                presence.subscribed(acc.getSessionId(), acc.getSubscriptionId(), gameId, c);
            }
        } else if (acc.getCommand() == StompCommand.UNSUBSCRIBE) {
            presence.unsubscribed(acc.getSessionId(), acc.getSubscriptionId());
            onlinePlayers.unsubscribed(acc.getSessionId(), acc.getSubscriptionId());
        }
    }

    private UUID authenticate(StompHeaderAccessor acc) {
        String header = acc.getFirstNativeHeader("Authorization");
        if (header == null || !header.startsWith("Bearer ")) {
            throw new MessageDeliveryException("unauthorized");
        }
        try {
            return UUID.fromString(jwt.decode(header.substring(7)).getSubject());
        } catch (JwtException | IllegalArgumentException e) {
            throw new MessageDeliveryException("unauthorized");
        }
    }

    /**
     * {@code SEND /app/games/{id}/activity} с телом {@code { active: boolean }}. Чужие партии,
     * сессии без подписки на топик, неверные адреса и тела игнорируются без ошибки.
     */
    private void activity(StompHeaderAccessor acc, Object payload) {
        Matcher m = acc.getDestination() == null ? null : ACTIVITY.matcher(acc.getDestination());
        if (m == null || !m.matches() || !(payload instanceof byte[] body)) {
            return;
        }
        try {
            JsonNode active = json.readTree(body).get("active");
            if (active != null && active.isBoolean()) {
                presence.activity(acc.getSessionId(), UUID.fromString(m.group(1)), active.booleanValue());
            }
        } catch (IOException | IllegalArgumentException e) {
            // неверное тело или id — игнорируем (contract §4)
        }
    }

    /** {@code SEND /app/games/{id}/reaction} с телом {@code { code: "gl" | ... }} — рассылаем участникам. */
    private void reaction(StompHeaderAccessor acc, Object payload) {
        Matcher m = acc.getDestination() == null ? null : REACTION.matcher(acc.getDestination());
        if (m == null || !m.matches() || !(payload instanceof byte[] body)) {
            return;
        }
        if (!(acc.getUser() instanceof UserPrincipal p)) {
            return;
        }
        try {
            JsonNode codeNode = json.readTree(body).get("code");
            if (codeNode == null || !codeNode.isTextual()) {
                return;
            }
            String code = codeNode.asText();
            if (!REACTION_CODES.contains(code)) {
                return;
            }
            UUID gameId = UUID.fromString(m.group(1));
            Optional<Game> opt = games.findById(gameId);
            if (opt.isEmpty()) {
                return;
            }
            String color = opt.get().colorOf(p.id());
            if (color == null) {
                return;
            }
            long now = System.currentTimeMillis();
            String key = gameId + ":" + p.id();
            Long prev = lastReactionAt.get(key);
            if (prev != null && now - prev < REACTION_COOLDOWN_MS) {
                return;
            }
            lastReactionAt.put(key, now);
            events.publish(gameId, new GameEventDto.Reaction(color, code));
        } catch (IOException | IllegalArgumentException e) {
            // неверное тело или id — игнорируем
        }
    }

    private static UUID userId(StompHeaderAccessor acc) {
        if (acc.getUser() instanceof UserPrincipal p) {
            return p.id();
        }
        throw new MessageDeliveryException("unauthorized");
    }

    private Optional<Game> gameFromTopic(String destination) {
        if (destination == null) {
            return Optional.empty();
        }
        Matcher m = GAME_TOPIC.matcher(destination);
        if (!m.matches()) {
            return Optional.empty();
        }
        return games.findById(UUID.fromString(m.group(1)));
    }
}
