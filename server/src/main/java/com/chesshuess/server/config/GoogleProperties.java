package com.chesshuess.server.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Вход через Google. {@code clientId} — OAuth client ID веба (не секрет); пустой — вход через Google выключен.
 * {@code jwksUri} — открытые ключи Google, меняется только в тестах.
 */
@ConfigurationProperties(prefix = "app.google")
public record GoogleProperties(String clientId, String jwksUri) {

    public boolean enabled() {
        return clientId != null && !clientId.isBlank();
    }
}
