package com.chesshuess.server.repository;

import com.chesshuess.server.domain.Game;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface GameRepository extends JpaRepository<Game, UUID>, JpaSpecificationExecutor<Game> {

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

    /** Счёт игрока в одном режиме; поражения — всё остальное. */
    interface ModeScore {
        String getMode();

        long getWins();

        long getDraws();

        long getTotal();
    }

    @Query(nativeQuery = true, value = """
            select g.mode as mode,
                   count(*) filter (where (g.result = '1-0' and g.white_id = :userId)
                                       or (g.result = '0-1' and g.black_id = :userId)) as wins,
                   count(*) filter (where g.result = '1/2-1/2') as draws,
                   count(*) as total
            from games g
            where g.status = 'finished' and g.mode in ('online', 'vs_ai')
              and (g.white_id = :userId or g.black_id = :userId)
            group by g.mode
            """)
    List<ModeScore> scoreOf(@Param("userId") UUID userId);
}
