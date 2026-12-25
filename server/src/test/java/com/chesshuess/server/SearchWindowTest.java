package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;

import com.chesshuess.server.config.RatedProperties;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

/** Окно поиска на границах шагов и на потолке: примеры общие с вебом, он показывает то же, что считает подбор. */
class SearchWindowTest {

    static List<Arguments> cases() throws Exception {
        List<Arguments> out = new ArrayList<>();
        for (JsonNode rule : new ObjectMapper()
                .readTree(Files.readString(Path.of("..", "fixtures", "search-window.json"))).path("rules")) {
            JsonNode w = rule.path("window");
            var window = new RatedProperties.Window(w.path("start").asInt(), w.path("step").asInt(),
                    Duration.ofMillis(w.path("everyMs").asLong()), w.path("max").asInt());
            rule.path("cases").forEach(c -> out.add(
                    Arguments.of(rule.path("name").asText(), window, c.get(0).asLong(), c.get(1).asInt())));
        }
        return out;
    }

    @ParameterizedTest(name = "{0}: {2} мс → {3}")
    @MethodSource("cases")
    void windowAfterWaiting(String name, RatedProperties.Window window, long waitedMs, int expected) {
        assertThat(window.after(Duration.ofMillis(waitedMs))).isEqualTo(expected);
    }
}
