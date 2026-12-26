package com.chesshuess.server.api.dto;

import com.chesshuess.server.domain.AlbumReward;
import com.chesshuess.server.domain.MoveCheck;
import com.chesshuess.server.domain.OwnedMonster;
import com.chesshuess.server.domain.SkinRef;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** contract §3 «Прогресс игрока». */
public final class ProgressDtos {

    private ProgressDtos() {
    }

    public record Progress(
            long revision,
            int brains,
            List<OwnedMonster> monsters,
            List<AlbumReward> albumRewards,
            Skins skins,
            DailyBonus dailyBonus,
            Quests quests,
            DailyPuzzle dailyPuzzle,
            LocalDate today,
            Instant nextDayAt,
            String timeZone,
            boolean importAvailable) {
    }

    public record Skins(List<SkinRef> owned, EquippedSkins equipped) {
    }

    public record EquippedSkins(String board, String pieces, String background) {
    }

    public record DailyBonus(int day, boolean claimedToday) {
    }

    public record Quests(List<String> done, List<String> claimed, int carried) {
    }

    public record DailyPuzzle(String difficulty, boolean hintUsed, boolean solved) {
    }

    public record ActionRequest(@NotNull UUID opId, @NotNull @Valid ProgressAction action) {
    }

    public record ActionResult(Progress progress, int brains, Integer monster) {
    }

    public record Checks(List<MoveCheck> items) {
    }

    public record Settings(AccountSettingsDto settings) {
    }
}
