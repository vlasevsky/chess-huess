package com.chesshuess.server.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Duration;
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

    /** contract §3: партия в waiting живёт 24 ч с createdAt. */
    public static final Duration WAITING_TTL = Duration.ofHours(24);
    /** contract §4: 30 с на первый ход каждой стороны; без лимита срока нет. */
    public static final Duration FIRST_MOVE_TIMEOUT = Duration.ofSeconds(30);

    /** Что случится с партией, когда наступит {@link #getDeadlineAt()}. */
    public enum Expiry { NONE, ABORT, FLAG }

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

    /** online, active: кто запросил отмену хода и ждёт ответа (CHE-105). */
    @Column(name = "takeback_offer_by")
    private String takebackOfferBy;

    /** online, finished: кто предложил реванш и ждёт ответа. */
    @Column(name = "rematch_offer_by")
    private String rematchOfferBy;

    /** online, finished: соперник отказал, реванш в этой партии больше не предлагается. */
    @Column(name = "rematch_declined", nullable = false)
    private boolean rematchDeclined;

    /** online, finished: партия-реванш, созданная после согласия. */
    @Column(name = "rematch_game_id")
    private UUID rematchGameId;

    /** Остаток белых, мс, на момент clockRunningSince (online с часами, иначе null). */
    @Column(name = "clock_w_ms")
    private Long clockWMs;

    @Column(name = "clock_b_ms")
    private Long clockBMs;

    /** Когда пошли часы стороны, чей ход; null, пока часы стоят. */
    @Column(name = "clock_running_since")
    private Instant clockRunningSince;

    /** Служебное: когда партия закончится сама (флаг, 30 с на первый ход, 24 ч в waiting); null — никогда. */
    @Column(name = "deadline_at")
    private Instant deadlineAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    /** Когда партия закончилась (contract §3 «История и статистика»); null, пока не finished. */
    @Column(name = "finished_at")
    private Instant finishedAt;

    /** online: партия на рейтинг (contract §3 «Рейтинговая игра»). */
    @Column(nullable = false, updatable = false)
    private boolean rated;

    /** Рейтинг сторон до и после; есть только у законченной рейтинговой партии. */
    @Column(name = "white_rating_before")
    private Integer whiteRatingBefore;

    @Column(name = "white_rating_after")
    private Integer whiteRatingAfter;

    @Column(name = "black_rating_before")
    private Integer blackRatingBefore;

    @Column(name = "black_rating_after")
    private Integer blackRatingAfter;

    /** vs_ai: сколько раз игрок отменял ход; null — неизвестно (онлайн и партии до V19). */
    @Column(updatable = false)
    private Integer takebacks;

    /** Публичная ссылка на разбор (CHE-248): null по умолчанию, задаётся явно участником. */
    @Column(name = "review_share_token")
    private String reviewShareToken;

    @Column(name = "review_share_enabled_at")
    private Instant reviewShareEnabledAt;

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
        g.deadlineAt = now.plus(WAITING_TTL);
        return g;
    }

    /**
     * Партия-реванш законченной онлайн-партии (contract §3 «Реванш»): сразу active, тот же
     * timeControl и рейтинговость, цвета поменяны, без кода приглашения, стартовая позиция, часы полные и стоят,
     * с часами — 30 с на первый ход белых от createdAt. {@code createdBy} — кто предложил реванш.
     */
    public static Game rematchOf(Game old, UUID createdBy, Instant now) {
        Game g = started(UUID.randomUUID(), createdBy, old.blackId, old.whiteId, old.timeInitialSec,
                old.timeIncrementSec, now);
        g.rated = old.rated;
        return g;
    }

    /** Рейтинговая партия, соперники подобраны сервером. */
    public static Game rated(UUID whiteId, UUID blackId, int initialSec, int incrementSec, Instant now) {
        Game g = started(UUID.randomUUID(), whiteId, whiteId, blackId, initialSec, incrementSec, now);
        g.rated = true;
        return g;
    }

    /**
     * Онлайн-партия, где оба игрока уже известны (реванш, принятый вызов): сразу active, без кода
     * приглашения, часы полные и стоят, с часами — 30 с на первый ход белых от createdAt.
     */
    public static Game started(UUID id, UUID createdBy, UUID whiteId, UUID blackId, Integer initialSec,
                               Integer incrementSec, Instant now) {
        Game g = create(createdBy, "online", whiteId, blackId, null, now);
        g.id = id;
        g.setTimeControl(initialSec, incrementSec);
        g.status = "active";
        if (g.isTimed()) {
            g.clockWMs = g.timeInitialSec * 1000L;
            g.clockBMs = g.timeInitialSec * 1000L;
        }
        g.clockRunningSince = null;
        g.deadlineAt = g.firstMoveDeadline(now);
        return g;
    }

    /**
     * Законченная партия с ИИ, сыгранная на устройстве (contract §3 «История и статистика»):
     * {@code id} придумал клиент, ходы и итог уже проверены сервисом.
     */
    public static Game savedVsAi(UUID id, UUID userId, String color, short aiLevel, String currentFen, String pgn,
                                 String result, String endReason, Integer takebacks, Instant finishedAt,
                                 Instant now) {
        boolean white = "w".equals(color);
        Game g = create(userId, "vs_ai", white ? userId : null, white ? null : userId, aiLevel, finishedAt);
        g.id = id;
        g.status = "finished";
        g.currentFen = currentFen;
        g.pgn = pgn;
        g.result = result;
        g.endReason = endReason;
        g.takebacks = takebacks;
        g.finishedAt = finishedAt;
        g.updatedAt = now;
        return g;
    }

    /** Контроль времени (пресет уже проверен сервисом); null — без лимита. */
    public void setTimeControl(Integer initialSec, Integer incrementSec) {
        this.timeInitialSec = initialSec;
        this.timeIncrementSec = incrementSec;
    }

    /** Онлайн-партия с часами: у неё есть timeControl. */
    public boolean isTimed() {
        return "online".equals(mode) && timeInitialSec != null;
    }

    /** Срок первого хода стороны, чей ход; null — без лимита, ждём сколько угодно (contract §4). */
    private Instant firstMoveDeadline(Instant now) {
        return isTimed() ? now.plus(FIRST_MOVE_TIMEOUT) : null;
    }

    /** Сколько полуходов сделано: партия всегда идёт от стартовой позиции. */
    public int plies() {
        String[] parts = currentFen.split(" ");
        return (Integer.parseInt(parts[5]) - 1) * 2 + ("b".equals(parts[1]) ? 1 : 0);
    }

    /** Чей ход по currentFen: 'w' или 'b'. */
    public String sideToMove() {
        String[] parts = currentFen.split(" ");
        return parts.length > 1 && "b".equals(parts[1]) ? "b" : "w";
    }

    public static String opposite(String color) {
        return "w".equals(color) ? "b" : "w";
    }

    /** Остаток стороны в мс на момент clockRunningSince; null — без часов. */
    public Long clockOf(String color) {
        return "w".equals(color) ? clockWMs : clockBMs;
    }

    private void setClock(String color, long ms) {
        if ("w".equals(color)) {
            clockWMs = ms;
        } else {
            clockBMs = ms;
        }
    }

    /** Наступил ли срок партии к моменту {@code now} и чем он кончается. */
    public Expiry expiry(Instant now) {
        if (deadlineAt == null || isOver() || now.isBefore(deadlineAt)) {
            return Expiry.NONE;
        }
        // Идущая партия без лимита по времени не заканчивается. Срок в ней мог остаться от прежней
        // версии сервера, которая давала 30 с на первый ход и здесь.
        if ("active".equals(status) && !isTimed()) {
            return Expiry.NONE;
        }
        // Пока часы стоят (waiting или первый ход стороны), срок — это отмена, а не флаг.
        return "waiting".equals(status) || clockRunningSince == null ? Expiry.ABORT : Expiry.FLAG;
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
        if (isTimed()) {
            clockWMs = timeInitialSec * 1000L;
            clockBMs = timeInitialSec * 1000L;
        }
        clockRunningSince = null;
        deadlineAt = firstMoveDeadline(now);
        updatedAt = now;
    }

    /**
     * Ход {@code ply} (1, 2, ...). Вызывать, только если {@link #expiry} == NONE.
     * Списывает время у сходившего, прибавляет инкремент, переключает часы (contract §4 «Часы»).
     *
     * @return остаток сходившего после прибавки (Move.clockMs) или null без часов
     */
    public Long applyMove(int ply, String fenAfter, String pgn, Instant now) {
        String mover = sideToMove();
        Long clockMs = null;
        if (isTimed()) {
            long left = clockOf(mover);
            if (clockRunningSince != null) {
                left -= Duration.between(clockRunningSince, now).toMillis();
            }
            left = Math.max(0, left) + timeIncrementSec * 1000L;
            setClock(mover, left);
            clockMs = left;
        }
        this.currentFen = fenAfter;
        this.pgn = pgn;
        this.drawOfferBy = null;
        this.takebackOfferBy = null;
        this.updatedAt = now;
        if (ply == 1) {
            // Часы белых не пошли до хода чёрных; у чёрных свой срок первого хода.
            clockRunningSince = null;
            deadlineAt = firstMoveDeadline(now);
        } else if (isTimed()) {
            clockRunningSince = now;
            deadlineAt = now.plusMillis(clockOf(sideToMove()));
        } else {
            clockRunningSince = null;
            deadlineAt = null;
        }
        return clockMs;
    }

    /** Флаг: у стороны, чей ход, кончилось время. {@code winnerCanMate} — хватает ли сопернику материала. */
    public void flag(boolean winnerCanMate, Instant now) {
        String loser = sideToMove();
        setClock(loser, 0);
        clockRunningSince = null;
        String result = !winnerCanMate ? "1/2-1/2" : "w".equals(loser) ? "0-1" : "1-0";
        finish(result, "timeout", now);
    }

    /** Останавливает часы: списывает у стороны, чей ход, время с clockRunningSince. */
    private void stopClock(Instant now) {
        if (clockRunningSince != null && clockOf(sideToMove()) != null) {
            String side = sideToMove();
            setClock(side, Math.max(0, clockOf(side) - Duration.between(clockRunningSince, now).toMillis()));
        }
        clockRunningSince = null;
        deadlineAt = null;
    }

    public void finish(String result, String endReason, Instant now) {
        stopClock(now);
        this.status = "finished";
        this.result = result;
        this.endReason = endReason;
        this.finishedAt = now;
        this.drawOfferBy = null;
        this.takebackOfferBy = null;
        this.updatedAt = now;
    }

    public void abort(Instant now) {
        stopClock(now);
        this.status = "aborted";
        this.updatedAt = now;
    }

    /** Оба места заняты: партия по приглашению началась, чем бы она потом ни кончилась. */
    private boolean isTaken() {
        return whiteId != null && blackId != null;
    }

    /** Статус приглашения для того, кто открыл ссылку: ход и итог чужой партии не раскрываем (contract §3 «Превью»). */
    public String inviteStatus() {
        return isTaken() ? "active" : status;
    }

    /**
     * Почему приглашение закрыто, если его никто не принял: {@code cancelled} или {@code expired}, иначе null.
     * Отдельной колонки нет: по сроку {@link #abort} срабатывает не раньше createdAt + 24 ч, отмена создателем —
     * только раньше, а после abort партия без соперника больше не меняется.
     */
    public String inviteCloseReason() {
        if (isTaken() || !"aborted".equals(status)) {
            return null;
        }
        return updatedAt.isBefore(createdAt.plus(WAITING_TTL)) ? "cancelled" : "expired";
    }

    public void setDrawOfferBy(String color, Instant now) {
        this.drawOfferBy = color;
        this.updatedAt = now;
    }

    public void setTakebackOfferBy(String color, Instant now) {
        this.takebackOfferBy = color;
        this.updatedAt = now;
    }

    /** Принять отмену хода: откатить позицию и переключить часы на сторону, чей теперь ход. */
    public void applyTakeback(int remainingPlies, String fenAfter, String pgn, Instant now) {
        if (isTimed() && clockRunningSince != null && clockOf(sideToMove()) != null) {
            String activeSide = sideToMove();
            setClock(activeSide, Math.max(0, clockOf(activeSide) - Duration.between(clockRunningSince, now).toMillis()));
        }
        this.currentFen = fenAfter;
        this.pgn = pgn;
        this.drawOfferBy = null;
        this.takebackOfferBy = null;
        this.updatedAt = now;
        if (remainingPlies <= 1) {
            clockRunningSince = null;
            deadlineAt = firstMoveDeadline(now);
        } else if (isTimed()) {
            clockRunningSince = now;
            deadlineAt = now.plusMillis(clockOf(sideToMove()));
        } else {
            clockRunningSince = null;
            deadlineAt = null;
        }
    }

    public void setRematchOfferBy(String color, Instant now) {
        this.rematchOfferBy = color;
        this.updatedAt = now;
    }

    /** Соперник отказал: предложение снято, реванш в этой партии окончательно закрыт. */
    public void declineRematch(Instant now) {
        this.rematchOfferBy = null;
        this.rematchDeclined = true;
        this.updatedAt = now;
    }

    /** Реванш создан: предложение снято, ссылка на новую партию. */
    public void startRematch(UUID rematchGameId, Instant now) {
        this.rematchOfferBy = null;
        this.rematchGameId = rematchGameId;
        this.updatedAt = now;
    }

    public void setRatingChange(int whiteBefore, int whiteAfter, int blackBefore, int blackAfter) {
        this.whiteRatingBefore = whiteBefore;
        this.whiteRatingAfter = whiteAfter;
        this.blackRatingBefore = blackBefore;
        this.blackRatingAfter = blackAfter;
    }

    /** Включает публичный доступ к разбору законченной партии (CHE-248). */
    public void enableReviewShare(String token, Instant now) {
        this.reviewShareToken = token;
        this.reviewShareEnabledAt = now;
        this.updatedAt = now;
    }

    /** Отзывает публичную ссылку на разбор (CHE-248). */
    public void revokeReviewShare(Instant now) {
        this.reviewShareToken = null;
        this.reviewShareEnabledAt = null;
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
    public String getTakebackOfferBy() { return takebackOfferBy; }
    public String getRematchOfferBy() { return rematchOfferBy; }
    public boolean isRematchDeclined() { return rematchDeclined; }
    public UUID getRematchGameId() { return rematchGameId; }
    public Long getClockWMs() { return clockWMs; }
    public Long getClockBMs() { return clockBMs; }
    public Instant getClockRunningSince() { return clockRunningSince; }
    public Instant getDeadlineAt() { return deadlineAt; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public Instant getFinishedAt() { return finishedAt; }
    public Integer getTakebacks() { return takebacks; }
    public boolean isRated() { return rated; }
    public Integer getWhiteRatingBefore() { return whiteRatingBefore; }
    public Integer getWhiteRatingAfter() { return whiteRatingAfter; }
    public Integer getBlackRatingBefore() { return blackRatingBefore; }
    public Integer getBlackRatingAfter() { return blackRatingAfter; }
    public String getReviewShareToken() { return reviewShareToken; }
    public Instant getReviewShareEnabledAt() { return reviewShareEnabledAt; }
}
