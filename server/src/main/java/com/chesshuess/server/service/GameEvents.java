package com.chesshuess.server.service;

import com.chesshuess.server.api.dto.GameEventDto;
import java.util.UUID;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/** Публикует события партии в /topic/games/{id}. Внутри транзакции — только после коммита. */
@Component
public class GameEvents {

    public static String topic(UUID gameId) {
        return "/topic/games/" + gameId;
    }

    private final SimpMessagingTemplate broker;

    public GameEvents(SimpMessagingTemplate broker) {
        this.broker = broker;
    }

    public void publish(UUID gameId, GameEventDto event) {
        Runnable send = () -> broker.convertAndSend(topic(gameId), event);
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
