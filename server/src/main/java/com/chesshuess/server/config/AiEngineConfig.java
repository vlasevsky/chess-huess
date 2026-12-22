package com.chesshuess.server.config;

import com.chesshuess.server.ai.ChessEngine;
import com.chesshuess.server.ai.MaterialEngine;
import com.chesshuess.server.ai.StockfishEngine;
import java.time.Duration;
import java.util.random.RandomGenerator;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Движок ИИ-игроков: Stockfish, если к нему указан путь, иначе тестовый. */
@Configuration
public class AiEngineConfig {

    private static final Logger log = LoggerFactory.getLogger(AiEngineConfig.class);

    /** Stockfish запускается при первом ходе ИИ-игрока; останавливает его Spring через {@code close}. */
    @Bean
    ChessEngine chessEngine(@Value("${app.ai-engine.path}") String path,
                            @Value("${app.ai-engine.timeout}") Duration timeout, RatedProperties rated) {
        if (!path.isBlank()) {
            return new StockfishEngine(path, timeout, RandomGenerator.getDefault());
        }
        if (rated.enabled() && rated.ai().enabled()) {
            log.warn("AI_ENGINE_PATH is not set: AI players use the test engine and do not play at their rating");
        }
        return new MaterialEngine();
    }
}
