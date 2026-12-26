package com.chesshuess.server.api.dto;

import com.chesshuess.server.domain.SkinRef;
import com.fasterxml.jackson.annotation.JsonProperty;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * contract §3 «Перенос прогресса гостя». Здесь проверяется форма запроса, каталог — в
 * {@code service.GuestImportRules}. Списки ограничены с запасом: повторы допустимы, огромные запросы — нет.
 */
public final class GuestImportDtos {

    private static final int MAX_ITEMS = 100;
    /** {@code Number.MAX_SAFE_INTEGER}: больше браузер точно не посчитает. */
    private static final long MAX_NUMBER = 9_007_199_254_740_991L;

    private GuestImportDtos() {
    }

    /** Прогресс из браузера, как он есть. */
    public record GuestProgress(
            @NotNull @Valid GuestBrains brains,
            @NotNull @Size(max = MAX_ITEMS) List<@NotNull @Min(1) @Max(20) Integer> monsters,
            @NotNull @Size(max = MAX_ITEMS) List<@NotNull Integer> albumRewards,
            @NotNull @Valid GuestSkins skins,
            @NotNull @Valid GuestBonus dailyBonus,
            @NotNull @Valid GuestQuests quests,
            @NotNull @Valid GuestPuzzle dailyPuzzle) {
    }

    /** {@code startBalance}: 50, 100 или null — старт неизвестен. */
    public record GuestBrains(
            @NotNull @Min(0) @Max(MAX_NUMBER) Long balance,
            @Schema(nullable = true, allowableValues = {"50", "100"}) Integer startBalance,
            @NotNull @Min(0) @Max(MAX_NUMBER) Long testGranted,
            @NotNull Boolean testUnknown) {
    }

    public record GuestSkins(
            @NotNull @Size(max = MAX_ITEMS) List<@NotNull @Valid SkinRef> owned,
            @NotNull ProgressDtos.EquippedSkins equipped) {
    }

    public record GuestBonus(@NotNull @Min(1) @Max(7) Integer day, LocalDate lastClaimDate) {
    }

    public record GuestQuests(
            LocalDate date,
            @NotNull @Size(max = MAX_ITEMS) List<@NotNull @Pattern(regexp = "win|friend") String> done,
            @NotNull @Size(max = MAX_ITEMS) List<@NotNull @Pattern(regexp = "win|friend") String> claimed) {
    }

    public record GuestPuzzle(
            LocalDate date,
            @Pattern(regexp = "easy|medium|hard") String difficulty,
            @NotNull Boolean hintUsed,
            @NotNull Boolean solved) {
    }

    public record GuestImport(
            @Schema(allowableValues = {"ready", "empty", "used"}) String status,
            List<Integer> monsters,
            List<SkinRef> skins,
            int brains,
            int balanceAfter,
            int bonusDay) {
    }

    /** {@code expectedBrains} — {@code brains} из предрасчёта, который видел игрок. */
    public record GuestImportRequest(
            @NotNull UUID opId,
            @NotNull @Valid GuestProgress guest,
            @NotNull Integer expectedBrains) {
    }

    public record GuestImportResult(@JsonProperty("import") GuestImport result, ProgressDtos.Progress progress) {
    }
}
