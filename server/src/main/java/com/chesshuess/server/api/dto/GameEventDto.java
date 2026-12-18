package com.chesshuess.server.api.dto;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/**
 * События WebSocket в /topic/games/{id} (contract §4). Поле {@code type} — дискриминатор.
 * {@code serverNow} добавляет {@link com.chesshuess.server.service.GameEvents} в момент отправки.
 */
public sealed interface GameEventDto {

    String type();

    record GameSlice(String currentFen, String status, String result, String endReason, ClockDto clock,
                     Instant clockRunningSince) {
        public static GameSlice of(GameDto g) {
            return new GameSlice(g.currentFen(), g.status(), g.result(), g.endReason(), g.clock(),
                    g.clockRunningSince());
        }
    }

    record MoveEvent(String type, MoveDto move, GameSlice game) implements GameEventDto {
        public MoveEvent(MoveDto move, GameDto game) {
            this("move", move, GameSlice.of(game));
        }
    }

    record Joined(String type, GameDto game) implements GameEventDto {
        public Joined(GameDto game) {
            this("joined", game);
        }
    }

    record DrawOffer(String type, String by) implements GameEventDto {
        public DrawOffer(String by) {
            this("draw_offer", by);
        }
    }

    record DrawDeclined(String type, String by) implements GameEventDto {
        public DrawDeclined(String by) {
            this("draw_declined", by);
        }
    }

    record GameOver(String type, GameDto game) implements GameEventDto {
        public GameOver(GameDto game) {
            this("game_over", game);
        }
    }

    /** Статусы присутствия обоих цветов: {@code online} / {@code idle} / {@code offline}. */
    record Presence(String type, Map<String, String> status) implements GameEventDto {
        public Presence(String w, String b) {
            this("presence", Map.of("w", w, "b", b));
        }
    }

    /** Реванш (в топик старой партии): {@code by} — цвет в ней. */
    record RematchOffer(String type, String by) implements GameEventDto {
        public RematchOffer(String by) {
            this("rematch_offer", by);
        }
    }

    record RematchCancelled(String type, String by) implements GameEventDto {
        public RematchCancelled(String by) {
            this("rematch_cancelled", by);
        }
    }

    record RematchDeclined(String type, String by) implements GameEventDto {
        public RematchDeclined(String by) {
            this("rematch_declined", by);
        }
    }

    /** Партия-реванш создана: оба клиента переходят в {@code gameId}. */
    record Rematch(String type, UUID gameId) implements GameEventDto {
        public Rematch(UUID gameId) {
            this("rematch", gameId);
        }
    }
}
