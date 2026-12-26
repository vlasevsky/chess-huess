package com.chesshuess.server.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Правила прогресса, которые ждут решения Бориса (contract §3 «Победы над ИИ», «За что засчитываются партии»).
 *
 * @param aiWins              победы над ИИ открывают монстров 4–8 и Огонька и закрывают задачу {@code win}
 * @param puzzlesFromBrowser  решение задачи дня принимается со слов браузера; {@code false} — награды за неё нет
 */
@ConfigurationProperties(prefix = "app.progress")
public record ProgressProperties(boolean aiWins, boolean puzzlesFromBrowser) {
}
