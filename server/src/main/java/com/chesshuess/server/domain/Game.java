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

    @Column(name = "draw_offer_by")
    private String drawOfferBy;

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

    /** Онлайн-партия в ожидании соперника: создатель занимает один цвет. */
    public static Game createOnline(UUID createdBy, boolean creatorWhite, String inviteCode, Instant now) {
        Game g = create(createdBy, "online",
                creatorWhite ? createdBy : null, creatorWhite ? null : createdBy, null, now);
        g.inviteCode = inviteCode;
        return g;
    }

    /** Цвет игрока ('w'/'b') или null, если он не играет за доской. */
    public String colorOf(UUID userId) {
        if (userId == null) {
            return null;
        }
        if (userId.equals(whiteId)) {
            return "w";
        }
        if (userId.equals(blackId)) {
            return "b";
        }
        return null;
    }

    public UUID playerOf(String color) {
        return "w".equals(color) ? whiteId : blackId;
    }

    public boolean isOver() {
        return "finished".equals(status) || "aborted".equals(status);
    }

    public void join(UUID userId, Instant now) {
        if (whiteId == null) {
            whiteId = userId;
        } else {
            blackId = userId;
        }
        status = "active";
        updatedAt = now;
    }

    public void applyMove(String fenAfter, String pgn, Instant now) {
        this.currentFen = fenAfter;
        this.pgn = pgn;
        this.drawOfferBy = null;
        this.updatedAt = now;
    }

    public void finish(String result, String endReason, Instant now) {
        this.status = "finished";
        this.result = result;
        this.endReason = endReason;
        this.drawOfferBy = null;
        this.updatedAt = now;
    }

    public void abort(Instant now) {
        this.status = "aborted";
        this.updatedAt = now;
    }

    public void setDrawOfferBy(String color, Instant now) {
        this.drawOfferBy = color;
        this.updatedAt = now;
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
    public String getDrawOfferBy() { return drawOfferBy; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
