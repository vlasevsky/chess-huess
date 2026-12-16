package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;

import com.chesshuess.server.service.ChessRules;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

/** Те же фикстуры, что у packages/chess-core: правила сервера и клиента не должны расходиться. */
class RulesFixturesTest {

    static JsonNode fixtures() throws Exception {
        return new ObjectMapper().readTree(Files.readString(Path.of("..", "fixtures", "positions.json")));
    }

    static Stream<Arguments> section(String name) throws Exception {
        List<Arguments> out = new ArrayList<>();
        fixtures().path(name).forEach(n -> out.add(Arguments.of(n.path("name").asText(), n)));
        return out.stream();
    }

    static Stream<Arguments> positions() throws Exception { return section("positions"); }
    static Stream<Arguments> games() throws Exception { return section("games"); }
    static Stream<Arguments> illegal() throws Exception { return section("illegal"); }

    @ParameterizedTest(name = "позиция: {0}")
    @MethodSource("positions")
    void position(String name, JsonNode p) {
        ChessRules r = ChessRules.fromFen(p.path("fen").asText());
        List<String> expected = new ArrayList<>();
        p.path("legalMoves").forEach(m -> expected.add(m.asText()));
        assertThat(r.legalMoves()).isEqualTo(expected);
        assertStatus(r.status(), p.path("status"));
    }

    @ParameterizedTest(name = "партия: {0}")
    @MethodSource("games")
    void game(String name, JsonNode g) {
        ChessRules r = ChessRules.fromFen(ChessRulesStart.FEN);
        List<String> sans = new ArrayList<>();
        g.path("moves").forEach(m -> sans.add(r.apply(m.asText()).orElseThrow().san()));
        List<String> expected = new ArrayList<>();
        g.path("san").forEach(s -> expected.add(s.asText()));
        assertThat(sans).isEqualTo(expected);
        assertThat(r.fen()).isEqualTo(g.path("finalFen").asText());
        assertStatus(r.status(), g.path("status"));
    }

    @ParameterizedTest(name = "нелегальный ход: {0}")
    @MethodSource("illegal")
    void illegalMove(String name, JsonNode x) {
        ChessRules r = ChessRules.fromFen(x.path("fen").asText());
        assertThat(r.apply(x.path("uci").asText())).isEmpty();
    }

    @Test
    void movetext() {
        assertThat(ChessRules.movetext(ChessRulesStart.FEN, List.of("e4", "e5", "Nf3"))).isEqualTo("1. e4 e5 2. Nf3");
        assertThat(ChessRules.movetext("8/8/8/8/8/8/8/8 b - - 0 7", List.of("Kd7", "Kd2"))).isEqualTo("7... Kd7 8. Kd2");
    }

    private static void assertStatus(ChessRules.Status s, JsonNode exp) {
        assertThat(s.over()).as("over").isEqualTo(exp.path("over").asBoolean());
        assertThat(s.result()).as("result").isEqualTo(exp.path("result").asText());
        assertThat(s.reason()).as("reason").isEqualTo(exp.path("reason").isNull() ? null : exp.path("reason").asText());
        assertThat(s.inCheck()).as("inCheck").isEqualTo(exp.path("inCheck").asBoolean());
    }

    private static final class ChessRulesStart {
        static final String FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    }
}
