package com.chesshuess.server.service;

import com.chesshuess.server.domain.Game;
import com.chesshuess.server.repository.GameRepository;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Единая точка проверки доступа к партиям. Чужую партию отдаём как {@code not_found},
 * чтобы не раскрывать её существование. Использовать во всех эндпоинтах /games (CHE-13).
 */
@Service
public class GameAccessService {

    private final GameRepository games;

    public GameAccessService(GameRepository games) {
        this.games = games;
    }

    @Transactional(readOnly = true)
    public Game requireVisible(UUID gameId, UUID userId) {
        return games.findVisibleTo(gameId, userId).orElseThrow(ApiException::notFound);
    }
}
