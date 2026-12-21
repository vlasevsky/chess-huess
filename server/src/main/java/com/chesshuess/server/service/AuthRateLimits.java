package com.chesshuess.server.service;

import com.chesshuess.server.config.RateLimitProperties;
import java.util.Locale;
import org.springframework.stereotype.Component;

/**
 * Ограничения входа, регистрации и создания гостей (contract §3 «Ограничение попыток»).
 * У входа считаются только неудачи: по паре почта + адрес (обычный перебор), по почте (перебор с разных
 * адресов) и по адресу (перебор разных почт). Лимит по одной почте заметно выше, чтобы чужими
 * попытками нельзя было легко закрыть вход владельцу.
 */
@Component
public class AuthRateLimits {

    private final RateLimiter limiter;
    private final RateLimitProperties limits;

    public AuthRateLimits(RateLimiter limiter, RateLimitProperties limits) {
        this.limiter = limiter;
        this.limits = limits;
    }

    public void beforeLogin(String email, String ip) {
        String e = normalize(email);
        limiter.check(pair(e, ip), limits.loginPerEmailAndIp());
        limiter.check("login:email:" + e, limits.loginPerEmail());
        checkSignIn(ip);
    }

    public void loginFailed(String email, String ip) {
        String e = normalize(email);
        limiter.record(pair(e, ip), limits.loginPerEmailAndIp());
        limiter.record("login:email:" + e, limits.loginPerEmail());
        signInFailed(ip);
    }

    public void loginSucceeded(String email, String ip) {
        limiter.reset(pair(normalize(email), ip));
    }

    /** Общий счётчик неудач с адреса: пароль и неверные токены Google. */
    public void checkSignIn(String ip) {
        limiter.check("login:ip:" + ip, limits.loginPerIp());
    }

    public void signInFailed(String ip) {
        limiter.record("login:ip:" + ip, limits.loginPerIp());
    }

    public void register(String ip) {
        limiter.acquire("register:ip:" + ip, limits.registerPerIp());
    }

    public void guest(String ip) {
        limiter.acquire("guest:ip:" + ip, limits.guestPerIp());
    }

    private static String normalize(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }

    private static String pair(String email, String ip) {
        return "login:pair:" + ip + ":" + email;
    }
}
