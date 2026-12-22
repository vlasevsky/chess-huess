package com.chesshuess.server.repository;

import com.chesshuess.server.domain.User;
import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface UserRepository extends JpaRepository<User, UUID> {

    @Query("select u from User u where lower(u.email) = lower(:email)")
    Optional<User> findByEmail(@Param("email") String email);

    /** Блокирует строки игроков в порядке id: встречные пересчёты рейтинга не блокируют друг друга намертво. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from User u where u.id in :ids order by u.id")
    List<User> findAllForUpdate(@Param("ids") Collection<UUID> ids);

    Optional<User> findByGoogleSub(String googleSub);

    @Query("select count(u) > 0 from User u where lower(u.email) = lower(:email)")
    boolean existsByEmail(@Param("email") String email);

    @Query("select count(u) > 0 from User u where lower(u.username) = lower(:username) and u.id <> :exceptId")
    boolean existsByUsernameExcept(@Param("username") String username, @Param("exceptId") UUID exceptId);
}
