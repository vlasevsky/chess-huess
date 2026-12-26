package com.chesshuess.server.service;

import com.chesshuess.server.api.dto.PlayerEventDto;
import com.chesshuess.server.domain.Challenge;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;

/** События личного канала игрока /topic/players/{id} (contract §4 «Личный канал»). */
@Component
public class PlayerEvents {

    public static String topic(UUID playerId) {
        return "/topic/players/" + playerId;
    }

    private final TopicPublisher publisher;

    public PlayerEvents(TopicPublisher publisher) {
        this.publisher = publisher;
    }

    public void publish(UUID playerId, PlayerEventDto event) {
        publisher.publish(topic(playerId), event);
    }

    public void friendsChanged(UUID... playerIds) {
        for (UUID id : playerIds) {
            publish(id, new PlayerEventDto.FriendsChanged());
        }
    }

    public void searchChanged(UUID playerId) {
        publish(playerId, new PlayerEventDto.SearchChanged());
    }

    public void progressChanged(UUID playerId) {
        publish(playerId, new PlayerEventDto.ProgressChanged());
    }

    public void settingsChanged(UUID playerId) {
        publish(playerId, new PlayerEventDto.SettingsChanged());
    }

    /** Вызов закрыт: оба узнают причину и перечитывают список. */
    public void challengeClosed(Challenge c, String reason, UUID gameId) {
        for (UUID id : List.of(c.fromId(), c.toId())) {
            publish(id, new PlayerEventDto.ChallengeClosed(c.id(), c.other(id), reason, gameId));
            friendsChanged(id);
        }
    }
}
