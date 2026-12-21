package com.chesshuess.server.repository;

import com.chesshuess.server.domain.GameMove;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface GameMoveRepository extends JpaRepository<GameMove, GameMove.Key> {

    List<GameMove> findByGameIdOrderByPlyAsc(UUID gameId);

    void deleteByGameIdAndPlyGreaterThan(UUID gameId, int ply);
}
