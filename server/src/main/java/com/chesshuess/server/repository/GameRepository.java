package com.chesshuess.server.repository;

import com.chesshuess.server.domain.Game;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface GameRepository extends JpaRepository<Game, UUID> {

    /** Партию видят только её участники: создатель, белые или чёрные. */
    @Query("""
            select g from Game g
            where g.id = :id
              and (g.createdBy = :userId or g.whiteId = :userId or g.blackId = :userId)
            """)
    Optional<Game> findVisibleTo(@Param("id") UUID id, @Param("userId") UUID userId);

    /** Блокировка строки партии на время хода/входа: защита от гонок двух запросов. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select g from Game g where g.id = :id")
    Optional<Game> findForUpdate(@Param("id") UUID id);

    boolean existsByInviteCode(String inviteCode);

    /** Партии, чей срок (флаг, 30 с на первый ход, 24 ч в waiting) уже наступил. */
    @Query("""
            select g.id from Game g
            where g.deadlineAt <= :now and g.status in ('waiting', 'active')
            order by g.deadlineAt
            """)
    List<UUID> findDueIds(@Param("now") Instant now);
}
