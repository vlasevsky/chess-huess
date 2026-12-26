package com.chesshuess.server.api.dto;

import java.util.UUID;

/** События личного канала /topic/players/{id} (contract §4 «Личный канал»). */
public sealed interface PlayerEventDto {

    String type();

    /** Друзья, заявки, блокировки или вызовы изменились: клиент перечитывает {@code GET /me/friends}. */
    record FriendsChanged(String type) implements PlayerEventDto {
        public FriendsChanged() {
            this("friends_changed");
        }
    }

    record FriendOnline(String type, UUID playerId, boolean online) implements PlayerEventDto {
        public FriendOnline(UUID playerId, boolean online) {
            this("friend_online", playerId, online);
        }
    }

    /** {@code playerId} — второй игрок вызова; {@code gameId} — только у {@code accepted}. */
    record ChallengeClosed(String type, UUID challengeId, UUID playerId, String reason, UUID gameId)
            implements PlayerEventDto {
        public ChallengeClosed(UUID challengeId, UUID playerId, String reason, UUID gameId) {
            this("challenge_closed", challengeId, playerId, reason, gameId);
        }
    }

    /** Поиск соперника начат или снят: клиент перечитывает {@code GET /me/search}. */
    record SearchChanged(String type) implements PlayerEventDto {
        public SearchChanged() {
            this("search_changed");
        }
    }

    /** Прогресс изменился: клиент перечитывает {@code GET /me/progress}. */
    record ProgressChanged(String type) implements PlayerEventDto {
        public ProgressChanged() {
            this("progress_changed");
        }
    }

    /** Общие настройки изменились: клиент перечитывает {@code GET /me/settings}. */
    record SettingsChanged(String type) implements PlayerEventDto {
        public SettingsChanged() {
            this("settings_changed");
        }
    }

    record MatchFound(String type, UUID gameId) implements PlayerEventDto {
        public MatchFound(UUID gameId) {
            this("match_found", gameId);
        }
    }
}
