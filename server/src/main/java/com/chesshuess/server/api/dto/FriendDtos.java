package com.chesshuess.server.api.dto;

import com.chesshuess.server.domain.Challenge;
import com.chesshuess.server.domain.User;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Друзья, вызовы и чужой профиль (contract §3). */
public final class FriendDtos {

    private FriendDtos() {
    }

    public record FriendActionRequest(
            @NotNull @Pattern(regexp = "request|accept|decline|cancel|remove|block|unblock") String action) {
    }

    public record CreateChallenge(
            @NotNull UUID playerId,
            @NotNull @Pattern(regexp = "w|b|random") String color,
            @Valid TimeControlDto timeControl) {
    }

    public record ChallengeActionRequest(@NotNull @Pattern(regexp = "accept|decline|cancel") String action) {
    }

    public record ChallengeResult(UUID gameId) {
    }

    public record PlayerCard(PlayerInfoDto player, String relation) {
    }

    public record PlayerList(List<PlayerCard> items) {
    }

    /** {@code stats} == null — игрок скрыл историю и счёт. */
    public record PublicProfile(PlayerInfoDto player, String relation, boolean requestsOpen,
                                GameResponses.PlayerStats stats) {
    }

    public record Friend(PlayerInfoDto player, boolean online, Instant since) {
    }

    public record FriendRequest(PlayerInfoDto player, Instant createdAt) {
    }

    public record ChallengeDto(UUID id, PlayerInfoDto from, PlayerInfoDto to, String color,
                               TimeControlDto timeControl, Instant createdAt, Instant expiresAt) {

        public static ChallengeDto from(Challenge c, Map<UUID, User> players) {
            return new ChallengeDto(c.id(), PlayerInfoDto.from(players.get(c.fromId())),
                    PlayerInfoDto.from(players.get(c.toId())), c.color(),
                    c.timeInitialSec() == null ? null : new TimeControlDto(c.timeInitialSec(), c.timeIncrementSec()),
                    c.createdAt(), c.expiresAt());
        }
    }

    public record FriendsState(List<Friend> friends, List<FriendRequest> incoming, List<FriendRequest> outgoing,
                               List<PlayerInfoDto> blocked, List<ChallengeDto> challenges) {
    }
}
