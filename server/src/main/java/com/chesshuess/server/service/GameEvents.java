package com.chesshuess.server.service;

import com.chesshuess.server.api.dto.GameEventDto;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.Clock;
import java.util.UUID;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Публикует события партии в /topic/games/{id}. Внутри транзакции — только после коммита.
 * Каждое событие получает {@code serverNow} — серверное время отправки (contract §4).
 */
@Component
public class GameEvents {

    public static String topic(UUID gameId) {
        return "/topic/games/" + gameId;
    }

    private final SimpMessagingTemplate broker;
    private final ObjectMapper json;
    private final Clock clock;

    public GameEvents(SimpMessagingTemplate broker, ObjectMapper json, Clock clock) {
        this.broker = broker;
        this.json = json;
        this.clock = clock;
    }

    public void publish(UUID gameId, GameEventDto event) {
        Runnable send = () -> {
            ObjectNode body = json.valueToTree(event);
            body.put("serverNow", ServerTime.format(ServerTime.now(clock)));
            broker.convertAndSend(topic(gameId), body);
        };
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    send.run();
                }
            });
        } else {
            send.run();
        }
    }
}
