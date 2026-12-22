package com.chesshuess.server.ws;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Lazy;
import org.springframework.messaging.converter.MappingJackson2MessageConverter;
import org.springframework.messaging.converter.MessageConverter;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;

/**
 * STOMP поверх WebSocket на /ws (contract §4). Клиенты подписываются на /topic/games/{id}
 * и на свой личный канал /topic/players/{id}, шлют сигнал активности в /app/games/{id}/activity; ходы идут через REST.
 * Аутентификация и разбор SEND — в {@link StompAuthInterceptor}.
 */
@Configuration
@EnableWebSocketMessageBroker
public class WebSocketConfig implements WebSocketMessageBrokerConfigurer {

    static final long HEARTBEAT_MS = 10_000;

    private final StompAuthInterceptor auth;
    private final ObjectMapper json;
    private final List<String> origins;

    public WebSocketConfig(StompAuthInterceptor auth, ObjectMapper json,
                           @Value("${app.cors.allowed-origins}") List<String> origins) {
        this.auth = auth;
        this.json = json;
        this.origins = origins;
    }

    @Override
    public void registerStompEndpoints(StompEndpointRegistry registry) {
        registry.addEndpoint("/ws").setAllowedOriginPatterns(origins.toArray(String[]::new));
    }

    private TaskScheduler brokerScheduler;

    /** Планировщик брокера; {@code @Lazy} — он создаётся этой же конфигурацией. */
    @Autowired
    public void setBrokerScheduler(@Lazy @Qualifier("messageBrokerTaskScheduler") TaskScheduler scheduler) {
        this.brokerScheduler = scheduler;
    }

    @Override
    public void configureMessageBroker(MessageBrokerRegistry registry) {
        // Heart-beat 10 с в обе стороны (если клиент его запросил): оборванное без DISCONNECT
        // соединение закрывается, и игрок становится offline, а не висит online.
        registry.enableSimpleBroker("/topic")
                .setHeartbeatValue(new long[] {HEARTBEAT_MS, HEARTBEAT_MS})
                .setTaskScheduler(brokerScheduler);
    }

    @Override
    public void configureClientInboundChannel(ChannelRegistration registration) {
        registration.interceptors(auth);
    }

    @Override
    public boolean configureMessageConverters(List<MessageConverter> converters) {
        // Тот же ObjectMapper, что у REST: даты в ISO, null-поля на месте.
        MappingJackson2MessageConverter converter = new MappingJackson2MessageConverter();
        converter.setObjectMapper(json);
        converters.add(converter);
        return false;
    }
}
