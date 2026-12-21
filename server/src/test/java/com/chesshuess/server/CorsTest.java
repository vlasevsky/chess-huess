package com.chesshuess.server;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

class CorsTest extends IntegrationTest {

    @Autowired
    MockMvc mvc;

    private ResultActions preflight(String origin) throws Exception {
        return mvc.perform(options("/api/v1/auth/guest")
                .header("Origin", origin)
                .header("Access-Control-Request-Method", "POST"));
    }

    @Test
    void allowsExactOrigin() throws Exception {
        preflight("http://localhost:3000")
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:3000"));
    }

    @Test
    void allowsVercelPreviewByPattern() throws Exception {
        String origin = "https://chess-huess-git-che-5-login-vlasevsky.vercel.app";
        preflight(origin)
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", origin));
    }

    @Test
    void exposesServerNowHeader() throws Exception {
        mvc.perform(post("/api/v1/auth/guest")
                        .header("Origin", "http://localhost:3000"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Expose-Headers", "X-Server-Now, Retry-After"))
                .andExpect(header().exists("X-Server-Now"));
    }

    @Test
    void allowsPatchForProfile() throws Exception {
        mvc.perform(options("/api/v1/me")
                        .header("Origin", "http://localhost:3000")
                        .header("Access-Control-Request-Method", "PATCH"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:3000"));
    }

    @Test
    void rejectsForeignOrigin() throws Exception {
        preflight("https://evil.example.com").andExpect(status().isForbidden());
    }
}
