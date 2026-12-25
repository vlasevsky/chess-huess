package com.chesshuess.server;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

/** Правило окна поменяли настройками сервера: {@code GET /config} отдаёт новые числа, а не те, что в application.yml. */
@TestPropertySource(properties = {"app.rated.window.start=80", "app.rated.window.step=40",
        "app.rated.window.every=1500ms", "app.rated.window.max=210"})
class SearchWindowConfigTest extends IntegrationTest {

    @Autowired
    MockMvc mvc;

    @Test
    void configShowsTheRuleInUse() throws Exception {
        mvc.perform(get("/api/v1/config")).andExpect(status().isOk()).andExpect(content().json(
                "{\"rated\":false,\"searchWindow\":{\"start\":80,\"step\":40,\"everyMs\":1500,\"max\":210}}", true));
    }
}
