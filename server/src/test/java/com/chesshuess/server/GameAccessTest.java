package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.chesshuess.server.domain.Game;
import com.chesshuess.server.domain.User;
import com.chesshuess.server.repository.GameRepository;
import com.chesshuess.server.repository.UserRepository;
import com.chesshuess.server.service.ApiException;
import com.chesshuess.server.service.GameAccessService;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class GameAccessTest extends IntegrationTest {

    @Autowired
    UserRepository users;

    @Autowired
    GameRepository games;

    @Autowired
    GameAccessService access;

    @Test
    void onlyParticipantsCanReadGame() {
        Instant now = Instant.now();
        User creator = users.save(User.guest("g_" + suffix(), "Игрок #100", now));
        User black = users.save(User.guest("g_" + suffix(), "Игрок #100", now));
        User stranger = users.save(User.guest("g_" + suffix(), "Игрок #100", now));

        Game online = games.save(Game.create(creator.getId(), "online", creator.getId(), black.getId(), null, now));
        Game vsAi = games.save(Game.create(creator.getId(), "vs_ai", creator.getId(), null, (short) 3, now));

        assertThat(access.requireVisible(online.getId(), creator.getId()).getId()).isEqualTo(online.getId());
        assertThat(access.requireVisible(online.getId(), black.getId()).getId()).isEqualTo(online.getId());
        assertThat(access.requireVisible(vsAi.getId(), creator.getId()).getId()).isEqualTo(vsAi.getId());

        assertThatThrownBy(() -> access.requireVisible(online.getId(), stranger.getId()))
                .isInstanceOf(ApiException.class)
                .extracting(e -> ((ApiException) e).code()).isEqualTo("not_found");
        assertThatThrownBy(() -> access.requireVisible(vsAi.getId(), black.getId()))
                .isInstanceOf(ApiException.class);
    }

    private static String suffix() {
        return UUID.randomUUID().toString().substring(0, 8);
    }
}
