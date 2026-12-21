package com.chesshuess.server.api;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Адрес клиента для ограничения попыток. За прокси Railway {@code getRemoteAddr()} — адрес прокси,
 * настоящий адрес прокси кладёт в {@code X-Real-IP}. Заголовку верим, только если он назван в
 * {@code app.client-ip-header}: без прокси его мог бы прислать сам клиент.
 */
@Component
public class ClientIp {

    private final String header;

    public ClientIp(@Value("${app.client-ip-header:}") String header) {
        this.header = header.trim();
    }

    public String of(HttpServletRequest req) {
        String value = header.isEmpty() ? null : req.getHeader(header);
        return value == null || value.isBlank() ? req.getRemoteAddr() : value.trim();
    }
}
