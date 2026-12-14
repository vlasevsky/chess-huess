package com.chesshuess.server.ws;

import com.chesshuess.server.domain.Game;
import com.chesshuess.server.repository.GameRepository;
import java.security.Principal;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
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
 * и только на /topic/games/{id}; SEND запрещён. После обработки брокером сообщает
 * {@link PresenceTracker} о подписках, чтобы новый подписчик сам получил событие presence.
 */
@Component
public class StompAuthInterceptor implements ExecutorChannelInterceptor {

    private static final Pattern GAME_TOPIC = Pattern.compile("^/topic/games/([0-9a-fA-F-]{36})$");

    private final JwtDecoder jwt;
    private final GameRepository games;
    private final PresenceTracker presence;

    public StompAuthInterceptor(JwtDecoder jwt, GameRepository games, PresenceTracker presence) {
        this.jwt = jwt;
        this.games = games;
        this.presence = presence;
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
                Game g = gameFromTopic(acc.getDestination())
                        .filter(x -> x.colorOf(userId) != null)
                        .orElseThrow(() -> new MessageDeliveryException("not_found"));
                acc.setHeader(PresenceTracker.COLOR_HEADER, g.colorOf(userId));
                acc.setHeader(PresenceTracker.GAME_HEADER, g.getId());
            }
            case SEND -> throw new MessageDeliveryException("forbidden: moves go through REST");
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
            Object game = acc.getHeader(PresenceTracker.GAME_HEADER);
            Object color = acc.getHeader(PresenceTracker.COLOR_HEADER);
            if (game instanceof UUID gameId && color instanceof String c) {
                presence.subscribed(acc.getSessionId(), acc.getSubscriptionId(), gameId, c);
            }
        } else if (acc.getCommand() == StompCommand.UNSUBSCRIBE) {
            presence.unsubscribed(acc.getSessionId(), acc.getSubscriptionId());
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
