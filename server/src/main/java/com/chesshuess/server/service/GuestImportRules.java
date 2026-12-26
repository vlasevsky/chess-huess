package com.chesshuess.server.service;

import com.chesshuess.server.api.dto.GuestImportDtos.GuestBrains;
import com.chesshuess.server.api.dto.GuestImportDtos.GuestImport;
import com.chesshuess.server.api.dto.GuestImportDtos.GuestProgress;
import com.chesshuess.server.api.dto.ProgressDtos.EquippedSkins;
import com.chesshuess.server.domain.ProgressCatalog;
import com.chesshuess.server.domain.SkinRef;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.stream.Stream;
import org.springframework.http.HttpStatus;

/**
 * Что даст перенос прогресса гостя (contract §3). Тот же расчёт, что {@code previewGuestImport} в
 * {@code packages/contract}: оба проверяются примерами {@code fixtures/guest-import.json}.
 */
final class GuestImportRules {

    static final String READY = "ready";
    static final String EMPTY = "empty";
    static final String USED = "used";

    private static final int BRAINS_MAX = 1000;
    /** Предел для баланса, у которого неизвестен старт или тестовые начисления. */
    private static final int UNKNOWN_BRAINS_MAX = 100;

    /** Аккаунт перед переносом. {@code fresh} — в журнале мозгов нет ничего, кроме старта. */
    record Account(boolean fresh, boolean used, int brains, Collection<Integer> monsters, Collection<SkinRef> skins,
                   int bonusDay) {
    }

    private GuestImportRules() {
    }

    /** Неизвестный скин, ступень, старт или дата вне календаря → {@code invalid_params}. */
    static void check(GuestProgress guest) {
        Integer start = guest.brains().startBalance();
        if (start != null && start != 50 && start != 100) {
            throw invalid("startBalance must be 50, 100 or null");
        }
        if (!ProgressCatalog.ALBUM_REWARDS.keySet().containsAll(guest.albumRewards())) {
            throw invalid("Unknown album step");
        }
        Stream.concat(guest.skins().owned().stream(), equipped(guest).stream()).forEach(skin -> {
            if (ProgressCatalog.skinPrice(skin).isEmpty()) {
                throw invalid("Unknown skin");
            }
        });
        checkDate(guest.dailyBonus().lastClaimDate());
        checkDate(guest.quests().date());
        checkDate(guest.dailyPuzzle().date());
    }

    static List<SkinRef> equipped(GuestProgress guest) {
        EquippedSkins e = guest.skins().equipped();
        return List.of(new SkinRef("board", e.board()), new SkinRef("pieces", e.pieces()),
                new SkinRef("background", e.background()));
    }

    /** {@code guest} уже прошёл {@link #check}. */
    static GuestImport preview(GuestProgress guest, Account account) {
        if (account.used()) {
            return nothing(USED, account);
        }
        List<Integer> monsters = guest.monsters().stream().distinct()
                .filter(no -> !account.monsters().contains(no)).toList();
        boolean testShop = guest.brains().testGranted() > 0;
        List<SkinRef> skins = guest.skins().owned().stream().distinct()
                .filter(s -> !account.skins().contains(s) && !(testShop && isSold(s))).toList();
        int brains = brains(guest.brains(), account.fresh());
        int balanceAfter = account.fresh() ? brains : account.brains() + brains;
        int bonusDay = Math.max(guest.dailyBonus().day(), account.bonusDay());
        if (monsters.isEmpty() && skins.isEmpty() && bonusDay == account.bonusDay()
                && balanceAfter <= account.brains()) {
            return nothing(EMPTY, account);
        }
        return new GuestImport(READY, monsters, skins, brains, balanceAfter, bonusDay);
    }

    private static GuestImport nothing(String status, Account a) {
        return new GuestImport(status, List.of(), List.of(), 0, a.brains(), a.bonusDay());
    }

    private static int brains(GuestBrains b, boolean fresh) {
        long own = b.balance() - b.testGranted();
        if (b.startBalance() == null || b.testUnknown()) {
            return fresh ? Math.clamp(own, 0, UNKNOWN_BRAINS_MAX) : 0;
        }
        return Math.clamp(fresh ? own : own - b.startBalance(), 0, BRAINS_MAX);
    }

    /** Скин за мозги: не бесплатный и не награда альбома. */
    private static boolean isSold(SkinRef skin) {
        return ProgressCatalog.skinPrice(skin).orElseThrow().orElse(0) > 0;
    }

    private static void checkDate(LocalDate date) {
        if (date != null && (date.getYear() < 1 || date.getYear() > 9999)) {
            throw invalid("Dates must be YYYY-MM-DD");
        }
    }

    private static ApiException invalid(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, "invalid_params", message);
    }
}
