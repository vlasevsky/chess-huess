package com.chesshuess.server.service;

import com.chesshuess.server.api.dto.GameEventDto;
import java.util.UUID;
import org.springframework.stereotype.Component;

/** События партии в /topic/games/{id} (contract §4). */
@Component
public class GameEvents {

    public static String topic(UUID gameId) {
        return "/topic/games/" + gameId;
    }

    private final TopicPublisher publisher;

    public GameEvents(TopicPublisher publisher) {
        this.publisher = publisher;
    }

    public void publish(UUID gameId, GameEventDto event) {
        publisher.publish(topic(gameId), event);
    }
}
