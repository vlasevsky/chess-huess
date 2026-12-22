package com.chesshuess.server.api.dto;

import com.chesshuess.server.domain.User;
import com.chesshuess.server.service.ApiException;
import com.fasterxml.jackson.databind.JsonNode;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.Iterator;
import java.util.Set;
import org.springframework.http.HttpStatus;

/** contract §3 PrivacySettings. В {@code PATCH /me/privacy} отсутствующее поле ({@code null}) не меняется. */
public record PrivacyDto(
        @Schema(allowableValues = {"all", "friends", "nobody"}) String history,
        @Schema(allowableValues = {"all", "nobody"}) String friendRequests) {

    private static final Set<String> FIELDS = Set.of("history", "friendRequests");

    public static PrivacyDto from(User u) {
        return new PrivacyDto(u.getHistoryVisibility(), u.getFriendRequests());
    }

    public static PrivacyDto parse(JsonNode body) {
        if (body == null || !body.isObject()) {
            throw invalid("Body must be a JSON object");
        }
        for (Iterator<String> it = body.fieldNames(); it.hasNext(); ) {
            String field = it.next();
            if (!FIELDS.contains(field)) {
                throw invalid("Unknown field: " + field);
            }
        }
        return new PrivacyDto(oneOf(body, "history", Set.of("all", "friends", "nobody")),
                oneOf(body, "friendRequests", Set.of("all", "nobody")));
    }

    private static String oneOf(JsonNode body, String field, Set<String> allowed) {
        if (!body.has(field)) {
            return null;
        }
        String value = body.get(field).textValue();
        if (value == null || !allowed.contains(value)) {
            throw invalid(field + " must be one of " + allowed.stream().sorted().toList());
        }
        return value;
    }

    private static ApiException invalid(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, "invalid_params", message);
    }
}
