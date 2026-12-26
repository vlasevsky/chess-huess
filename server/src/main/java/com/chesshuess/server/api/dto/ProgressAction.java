package com.chesshuess.server.api.dto;

import com.chesshuess.server.domain.SkinRef;
import com.fasterxml.jackson.annotation.JsonSubTypes;
import com.fasterxml.jackson.annotation.JsonTypeInfo;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;

/** contract §3 ProgressAction. {@code price} — цена, которую видел игрок. */
@JsonTypeInfo(use = JsonTypeInfo.Id.NAME, property = "type")
@JsonSubTypes({
        @JsonSubTypes.Type(value = ProgressAction.ClaimBonus.class, name = "claim_bonus"),
        @JsonSubTypes.Type(value = ProgressAction.ClaimQuest.class, name = "claim_quest"),
        @JsonSubTypes.Type(value = ProgressAction.ClaimAlbumReward.class, name = "claim_album_reward"),
        @JsonSubTypes.Type(value = ProgressAction.ChoosePuzzle.class, name = "choose_puzzle"),
        @JsonSubTypes.Type(value = ProgressAction.UsePuzzleHint.class, name = "use_puzzle_hint"),
        @JsonSubTypes.Type(value = ProgressAction.SolvePuzzle.class, name = "solve_puzzle"),
        @JsonSubTypes.Type(value = ProgressAction.BuySkin.class, name = "buy_skin"),
        @JsonSubTypes.Type(value = ProgressAction.EquipSkin.class, name = "equip_skin"),
        @JsonSubTypes.Type(value = ProgressAction.BuyMonster.class, name = "buy_monster"),
        @JsonSubTypes.Type(value = ProgressAction.PayCheck.class, name = "pay_check"),
        @JsonSubTypes.Type(value = ProgressAction.BrilliantMove.class, name = "brilliant_move"),
        @JsonSubTypes.Type(value = ProgressAction.MarkSeen.class, name = "mark_seen"),
})
public sealed interface ProgressAction {

    record ClaimBonus() implements ProgressAction {
    }

    record ClaimQuest(@NotNull @Pattern(regexp = "win|friend") String quest) implements ProgressAction {
    }

    record ClaimAlbumReward(@NotNull Integer step) implements ProgressAction {
    }

    record ChoosePuzzle(@NotNull @Pattern(regexp = "easy|medium|hard") String difficulty) implements ProgressAction {
    }

    record UsePuzzleHint() implements ProgressAction {
    }

    record SolvePuzzle() implements ProgressAction {
    }

    record BuySkin(@NotNull @Valid SkinRef skin, @NotNull Integer price) implements ProgressAction {
    }

    record EquipSkin(@NotNull @Valid SkinRef skin) implements ProgressAction {
    }

    record BuyMonster(@NotNull Integer price) implements ProgressAction {
    }

    record PayCheck(
            @NotNull UUID gameId,
            @NotNull @Min(1) Integer ply,
            @NotBlank @Size(max = 100) String fenBefore,
            @NotNull @Pattern(regexp = "[a-h][1-8][a-h][1-8][qrbn]?") String uci,
            @NotNull @Pattern(regexp = "brilliant|great|best|excellent|good|book|inaccuracy|mistake|miss|blunder|forced")
            String classification,
            @NotNull Integer price) implements ProgressAction {
    }

    record BrilliantMove(@NotNull UUID gameId) implements ProgressAction {
    }

    record MarkSeen(
            @NotNull @Size(max = 20) List<@NotNull @Min(1) @Max(20) Integer> monsters,
            @NotNull @Size(max = 4) List<@NotNull Integer> albumRewards) implements ProgressAction {
    }
}
