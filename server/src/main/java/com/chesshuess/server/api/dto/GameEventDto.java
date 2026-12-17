package com.chesshuess.server.api.dto;

import java.util.Map;

/** События WebSocket в /topic/games/{id} (contract §4). Поле {@code type} — дискриминатор. */
public sealed interface GameEventDto {

    String type();

    record GameSlice(String currentFen, String status, String result, String endReason) {
        public static GameSlice of(GameDto g) {
            return new GameSlice(g.currentFen(), g.status(), g.result(), g.endReason());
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
}
