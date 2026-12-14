package com.chesshuess.server.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "users")
public class User {

    public static final int DEFAULT_RATING = 1200;

    @Id
    private UUID id;

    private String email;

    @Column(name = "password_hash")
    private String passwordHash;

    @Column(nullable = false)
    private String username;

    @Column(name = "is_guest", nullable = false)
    private boolean guest;

    @Column(name = "avatar_url")
    private String avatarUrl;

    @Column(nullable = false)
    private int rating;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected User() {
    }

    public static User guest(String username, Instant now) {
        User u = new User();
        u.id = UUID.randomUUID();
        u.username = username;
        u.guest = true;
        u.rating = DEFAULT_RATING;
        u.createdAt = now;
        u.updatedAt = now;
        return u;
    }

    public static User registered(String email, String passwordHash, String username, Instant now) {
        User u = guest(username, now);
        u.upgrade(email, passwordHash, username, now);
        return u;
    }

    /** Превращает гостя в обычный аккаунт; id и партии сохраняются. */
    public void upgrade(String email, String passwordHash, String username, Instant now) {
        this.email = email;
        this.passwordHash = passwordHash;
        this.username = username;
        this.guest = false;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public String getEmail() { return email; }
    public String getPasswordHash() { return passwordHash; }
    public String getUsername() { return username; }
    public boolean isGuest() { return guest; }
    public String getAvatarUrl() { return avatarUrl; }
    public int getRating() { return rating; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
