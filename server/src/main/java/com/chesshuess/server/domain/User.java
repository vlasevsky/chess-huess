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
    public static final int DEFAULT_AVATAR = 1;

    @Id
    private UUID id;

    private String email;

    @Column(name = "password_hash")
    private String passwordHash;

    /** {@code sub} из ID-токена Google; {@code null} — вход через Google не привязан. */
    @Column(name = "google_sub")
    private String googleSub;

    @Column(nullable = false)
    private String username;

    @Column(name = "is_guest", nullable = false)
    private boolean guest;

    @Column(name = "display_name", nullable = false)
    private String displayName;

    @Column(nullable = false)
    private short avatar;

    @Column(name = "avatar_url")
    private String avatarUrl;

    @Column(nullable = false)
    private int rating;

    /** Кто видит историю и счёт: {@code all}, {@code friends}, {@code nobody} (contract §3 PrivacySettings). */
    @Column(name = "history_visibility", nullable = false)
    private String historyVisibility = "friends";

    /** Кто может прислать заявку в друзья: {@code all}, {@code nobody}. */
    @Column(name = "friend_requests", nullable = false)
    private String friendRequests = "all";

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    /** Аккаунт удалён: строка безымянна и нужна только партиям соперников. */
    @Column(name = "deleted_at")
    private Instant deletedAt;

    protected User() {
    }

    public static User guest(String username, String displayName, Instant now) {
        User u = new User();
        u.id = UUID.randomUUID();
        u.username = username;
        u.displayName = displayName;
        u.avatar = (short) DEFAULT_AVATAR;
        u.guest = true;
        u.rating = DEFAULT_RATING;
        u.createdAt = now;
        u.updatedAt = now;
        return u;
    }

    public static User registered(String email, String passwordHash, String username, String displayName,
            Instant now) {
        User u = guest(username, displayName, now);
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

    /** Новый аккаунт через Google, без пароля. */
    public static User registeredWithGoogle(String email, String googleSub, String username, String displayName,
            Instant now) {
        User u = guest(username, displayName, now);
        u.upgradeWithGoogle(email, googleSub, username, now);
        return u;
    }

    /** Превращает гостя в аккаунт через Google; id и партии сохраняются. */
    public void upgradeWithGoogle(String email, String googleSub, String username, Instant now) {
        this.email = email;
        this.googleSub = googleSub;
        this.username = username;
        this.guest = false;
        this.updatedAt = now;
    }

    /** Привязывает вход через Google к аккаунту; почта аккаунта не меняется. */
    public void linkGoogle(String googleSub, Instant now) {
        this.googleSub = googleSub;
        this.updatedAt = now;
    }

    public void rename(String username, Instant now) {
        this.username = username;
        this.updatedAt = now;
    }

    /** Меняет ник и/или аватар; {@code null} — поле не трогаем. Значения уже проверены сервисом. */
    public void updateProfile(String displayName, Integer avatar, Instant now) {
        if (displayName != null) this.displayName = displayName;
        if (avatar != null) this.avatar = avatar.shortValue();
        this.updatedAt = now;
    }

    /** {@code null} — поле не трогаем. Значения уже проверены. */
    public void updatePrivacy(String historyVisibility, String friendRequests, Instant now) {
        if (historyVisibility != null) this.historyVisibility = historyVisibility;
        if (friendRequests != null) this.friendRequests = friendRequests;
        this.updatedAt = now;
    }

    /** Стирает всё личное. Для остальных это гость без профиля (contract §3 {@code DELETE /me}). */
    public void anonymize(Instant now) {
        this.email = null;
        this.passwordHash = null;
        this.googleSub = null;
        this.avatarUrl = null;
        this.username = "deleted_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        this.displayName = "Удалённый игрок";
        this.avatar = (short) DEFAULT_AVATAR;
        this.rating = DEFAULT_RATING;
        this.guest = true;
        this.deletedAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public String getEmail() { return email; }
    public String getPasswordHash() { return passwordHash; }
    public String getGoogleSub() { return googleSub; }
    public String getUsername() { return username; }
    public boolean isGuest() { return guest; }
    public String getDisplayName() { return displayName; }
    public int getAvatar() { return avatar; }
    public String getAvatarUrl() { return avatarUrl; }
    public int getRating() { return rating; }
    public String getHistoryVisibility() { return historyVisibility; }
    public String getFriendRequests() { return friendRequests; }
    public boolean acceptsFriendRequests() { return "all".equals(friendRequests); }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
