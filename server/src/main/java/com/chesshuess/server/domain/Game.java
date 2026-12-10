package com.chesshuess.server.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/**
 * Партия. Поля совпадают с таблицей {@code games} (contract §2).
 * Строковые поля mode/status/result/endReason хранят значения из контракта как есть.
 * {@code createdBy} — служебное поле (не отдаётся в API): создатель партии всегда её участник,
 * в том числе для vs_ai и local, где whiteId/blackId могут быть null.
 */
@Entity
@Table(name = "games")
public class Game {

    public static final String START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

    @Id
    private UUID id;

    @Column(name = "created_by", nullable = false, updatable = false)
    private UUID createdBy;

    @Column(nullable = false)
    private String mode;

    @Column(nullable = false)
    private String status;

    @Column(name = "white_id")
    private UUID whiteId;

    @Column(name = "black_id")
    private UUID blackId;

    @Column(name = "ai_level")
    private Short aiLevel;

    @Column(name = "time_initial_sec")
    private Integer timeInitialSec;

    @Column(name = "time_increment_sec")
    private Integer timeIncrementSec;

    @Column(name = "initial_fen", nullable = false)
    private String initialFen;

    @Column(name = "current_fen", nullable = false)
    private String currentFen;

    @Column(nullable = false)
    private String pgn;

    @Column(nullable = false)
    private String result;

    @Column(name = "end_reason")
    private String endReason;

    @Column(name = "invite_code")
    private String inviteCode;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected Game() {
    }

    public static Game create(UUID createdBy, String mode, UUID whiteId, UUID blackId, Short aiLevel, Instant now) {
        Game g = new Game();
        g.id = UUID.randomUUID();
        g.createdBy = createdBy;
        g.mode = mode;
        g.status = "online".equals(mode) ? "waiting" : "active";
        g.whiteId = whiteId;
        g.blackId = blackId;
        g.aiLevel = aiLevel;
        g.initialFen = START_FEN;
        g.currentFen = START_FEN;
        g.pgn = "";
        g.result = "*";
        g.createdAt = now;
        g.updatedAt = now;
        return g;
    }

    public boolean isParticipant(UUID userId) {
        return userId != null
                && (userId.equals(createdBy) || userId.equals(whiteId) || userId.equals(blackId));
    }

    public UUID getId() { return id; }
    public UUID getCreatedBy() { return createdBy; }
    public String getMode() { return mode; }
    public String getStatus() { return status; }
    public UUID getWhiteId() { return whiteId; }
    public UUID getBlackId() { return blackId; }
    public Short getAiLevel() { return aiLevel; }
    public Integer getTimeInitialSec() { return timeInitialSec; }
    public Integer getTimeIncrementSec() { return timeIncrementSec; }
    public String getInitialFen() { return initialFen; }
    public String getCurrentFen() { return currentFen; }
    public String getPgn() { return pgn; }
    public String getResult() { return result; }
    public String getEndReason() { return endReason; }
    public String getInviteCode() { return inviteCode; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
