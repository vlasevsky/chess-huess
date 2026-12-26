package com.chesshuess.server.domain;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.UUID;

/**
 * Строка {@code player_progress}, прочитанная под блокировкой: до конца транзакции менять её больше некому.
 * {@link #changed} — в прогрессе что-то поменялось, в том числе в дочерних таблицах.
 */
public final class PlayerProgress {

    /** contract §3 «День для наград»: пояс меняется не чаще раза в сутки. */
    private static final Duration TIME_ZONE_COOLDOWN = Duration.ofHours(24);

    public final UUID userId;
    public long revision;
    public int brains;
    public String boardSkin;
    public String pieceSkin;
    public String backgroundSkin;
    public int bonusDay;
    public LocalDate lastBonusDate;
    public String timeZone;
    public Instant timeZoneSetAt;
    public LocalDate today;
    public Instant dayStartedAt;
    public Instant importedAt;
    public boolean changed;

    public PlayerProgress(UUID userId) {
        this.userId = userId;
    }

    public ZoneId zone() {
        return timeZone == null ? ZoneOffset.UTC : ZoneId.of(timeZone);
    }

    /** Первый пояс запоминаем сразу, следующий — через сутки после прошлой смены. */
    public void offerTimeZone(String zone, Instant now) {
        if (zone == null || zone.equals(timeZone)
                || timeZone != null && now.isBefore(timeZoneSetAt.plus(TIME_ZONE_COOLDOWN))) {
            return;
        }
        timeZone = zone;
        timeZoneSetAt = now;
        changed = true;
    }

    /** Начался ли новый день. После переезда на запад местная дата бывает меньше {@link #today}: ждём, пока догонит. */
    public boolean startDay(Instant now) {
        LocalDate local = LocalDate.ofInstant(now, zone());
        if (!local.isAfter(today)) {
            return false;
        }
        today = local;
        dayStartedAt = local.atStartOfDay(zone()).toInstant();
        changed = true;
        return true;
    }

    public Instant nextDayAt() {
        return today.plusDays(1).atStartOfDay(zone()).toInstant();
    }

    public boolean bonusClaimed() {
        return today.equals(lastBonusDate);
    }

    public boolean isEquipped(SkinRef skin) {
        return skin.id().equals(switch (skin.category()) {
            case "board" -> boardSkin;
            case "pieces" -> pieceSkin;
            default -> backgroundSkin;
        });
    }

    public void equip(SkinRef skin) {
        if (isEquipped(skin)) {
            return;
        }
        switch (skin.category()) {
            case "board" -> boardSkin = skin.id();
            case "pieces" -> pieceSkin = skin.id();
            default -> backgroundSkin = skin.id();
        }
        changed = true;
    }
}
