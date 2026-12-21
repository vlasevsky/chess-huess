package com.chesshuess.server.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.Clock;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Отправляет событие в топик. Внутри транзакции — только после коммита.
 * Каждое событие получает {@code serverNow} — серверное время отправки (contract §4).
 */
@Component
public class TopicPublisher {

    private final SimpMessagingTemplate broker;
    private final ObjectMapper json;
    private final Clock clock;

    public TopicPublisher(SimpMessagingTemplate broker, ObjectMapper json, Clock clock) {
        this.broker = broker;
        this.json = json;
        this.clock = clock;
    }

    public void publish(String topic, Object event) {
        Runnable send = () -> {
            ObjectNode body = json.valueToTree(event);
            body.put("serverNow", ServerTime.format(ServerTime.now(clock)));
            broker.convertAndSend(topic, body);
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
