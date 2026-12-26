package com.chesshuess.server.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;
import java.io.Serializable;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/** Ход партии (таблица {@code moves}, contract §2 Move). */
@Entity
@Table(name = "moves")
@IdClass(GameMove.Key.class)
public class GameMove {

    @Id
    @Column(name = "game_id")
    private UUID gameId;

    @Id
    private int ply;

    @Column(nullable = false)
    private String san;

    @Column(nullable = false)
    private String uci;

    @Column(name = "fen_after", nullable = false)
    private String fenAfter;

    @Column(name = "clock_ms")
    private Long clockMs;

    /** vs_ai: сколько сторона думала; null — неизвестно (онлайн и партии до V19). */
    @Column(name = "time_ms")
    private Integer timeMs;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    protected GameMove() {
    }

    public GameMove(UUID gameId, int ply, String san, String uci, String fenAfter, Long clockMs, Instant createdAt) {
        this.gameId = gameId;
        this.ply = ply;
        this.san = san;
        this.uci = uci;
        this.fenAfter = fenAfter;
        this.clockMs = clockMs;
        this.createdAt = createdAt;
    }

    /** Ход партии с ИИ: часы шли на устройстве, известно только время на ход. */
    public static GameMove savedVsAi(UUID gameId, int ply, String san, String uci, String fenAfter, Integer timeMs,
                                     Instant createdAt) {
        GameMove m = new GameMove(gameId, ply, san, uci, fenAfter, null, createdAt);
        m.timeMs = timeMs;
        return m;
    }

    public UUID getGameId() { return gameId; }
    public int getPly() { return ply; }
    public String getSan() { return san; }
    public String getUci() { return uci; }
    public String getFenAfter() { return fenAfter; }
    public Long getClockMs() { return clockMs; }
    public Integer getTimeMs() { return timeMs; }
    public Instant getCreatedAt() { return createdAt; }

    public static class Key implements Serializable {
        private UUID gameId;
        private int ply;

        public Key() {
        }

        public Key(UUID gameId, int ply) {
            this.gameId = gameId;
            this.ply = ply;
        }

        @Override
        public boolean equals(Object o) {
            return o instanceof Key k && ply == k.ply && Objects.equals(gameId, k.gameId);
        }

        @Override
        public int hashCode() {
            return Objects.hash(gameId, ply);
        }
    }
}
