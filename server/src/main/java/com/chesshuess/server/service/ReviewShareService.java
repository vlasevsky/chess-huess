package com.chesshuess.server.service;

import com.chesshuess.server.api.dto.ReviewShareDtos;
import com.chesshuess.server.domain.Game;
import com.chesshuess.server.domain.GameMove;
import com.chesshuess.server.domain.User;
import com.chesshuess.server.repository.GameMoveRepository;
import com.chesshuess.server.repository.GameRepository;
import com.chesshuess.server.repository.UserRepository;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Публичная ссылка на разбор партии (CHE-248):
 * ничего не публикуется по умолчанию, включает и отзывает только участник законченной партии,
 * публичная выдача возвращает минимум данных и работает без авторизации.
 */
@Service
public class ReviewShareService {

    private static final String TOKEN_ALPHABET = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    private static final int TOKEN_LENGTH = 16;

    private final GameRepository games;
    private final GameMoveRepository moves;
    private final UserRepository users;
    private final GameAccessService access;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    public ReviewShareService(GameRepository games, GameMoveRepository moves, UserRepository users,
                              GameAccessService access, Clock clock) {
        this.games = games;
        this.moves = moves;
        this.users = users;
        this.access = access;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public ReviewShareDtos.ReviewShare getShare(UUID gameId, UUID userId) {
        Game g = access.requireVisible(gameId, userId);
        return ReviewShareDtos.ReviewShare.from(g);
    }

    @Transactional
    public ReviewShareDtos.ReviewShare enableShare(UUID gameId, UUID userId) {
        Game g = lockVisible(gameId, userId);
        if (!"finished".equals(g.getStatus())) {
            throw new ApiException(HttpStatus.CONFLICT, "game_not_finished",
                    "Only finished games can be shared for review");
        }
        if (g.getReviewShareToken() == null) {
            Instant now = ServerTime.now(clock);
            g.enableReviewShare(newShareToken(), now);
            games.save(g);
        }
        return ReviewShareDtos.ReviewShare.from(g);
    }

    @Transactional
    public ReviewShareDtos.ReviewShare revokeShare(UUID gameId, UUID userId) {
        Game g = lockVisible(gameId, userId);
        if (g.getReviewShareToken() != null) {
            g.revokeReviewShare(ServerTime.now(clock));
            games.save(g);
        }
        return ReviewShareDtos.ReviewShare.from(g);
    }

    @Transactional(readOnly = true)
    public ReviewShareDtos.SharedGameReview getPublicReview(String token) {
        if (token == null || token.isBlank() || token.length() > 32) {
            throw ApiException.notFound();
        }
        Game g = games.findByReviewShareToken(token).orElseThrow(ApiException::notFound);
        if (!"finished".equals(g.getStatus())) {
            throw ApiException.notFound();
        }
        List<GameMove> gameMoves = moves.findByGameIdOrderByPlyAsc(g.getId());
        List<UUID> ids = Stream.of(g.getWhiteId(), g.getBlackId()).filter(Objects::nonNull).toList();
        Map<UUID, User> players = users.findAllById(ids).stream()
                .collect(Collectors.toMap(User::getId, Function.identity()));
        return ReviewShareDtos.SharedGameReview.from(g, players, gameMoves);
    }

    private Game lockVisible(UUID gameId, UUID userId) {
        Game g = games.findForUpdate(gameId).orElseThrow(ApiException::notFound);
        if (!g.isParticipant(userId)) {
            throw ApiException.notFound();
        }
        return g;
    }

    private String newShareToken() {
        for (int attempt = 0; attempt < 10; attempt++) {
            StringBuilder sb = new StringBuilder(TOKEN_LENGTH);
            for (int i = 0; i < TOKEN_LENGTH; i++) {
                sb.append(TOKEN_ALPHABET.charAt(random.nextInt(TOKEN_ALPHABET.length())));
            }
            String token = sb.toString();
            if (!games.existsByReviewShareToken(token)) {
                return token;
            }
        }
        throw new IllegalStateException("Could not generate a unique review share token");
    }
}
