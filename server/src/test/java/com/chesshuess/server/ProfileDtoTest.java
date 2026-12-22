package com.chesshuess.server;

import static org.assertj.core.api.Assertions.assertThat;

import com.chesshuess.server.api.dto.ProfileDto;
import com.chesshuess.server.domain.User;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.json.JsonTest;

/** Имена полей JSON совпадают с типом Profile в docs/contract.md. */
@JsonTest
class ProfileDtoTest {

    @Autowired
    ObjectMapper mapper;

    @Test
    void serializesWithContractFieldNames() throws Exception {
        User u = User.registered("a@b.c", "hash", "alice", "Игрок #123", Instant.parse("2026-12-10T12:00:00Z"));
        JsonNode node = mapper.valueToTree(ProfileDto.from(u));
        assertThat(node.fieldNames()).toIterable()
                .containsExactlyInAnyOrder("id", "username", "isGuest", "displayName", "avatar", "avatarUrl", "rating", "ratingProvisional",
                        "createdAt", "email", "hasPassword", "hasGoogle");
        assertThat(node.path("displayName").asText()).isEqualTo("Игрок #123");
        assertThat(node.path("avatar").asInt()).isEqualTo(1);
        assertThat(node.path("createdAt").asText()).isEqualTo("2026-12-10T12:00:00Z");
    }
}
