package com.chesshuess.server.api.dto;

import com.chesshuess.server.service.ApiException;
import com.chesshuess.server.service.ProfileService;
import com.fasterxml.jackson.databind.JsonNode;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.Iterator;
import java.util.Set;
import org.springframework.http.HttpStatus;

/**
 * contract §3 {@code PATCH /me { displayName?, avatar?, username? }}. Отсутствующее поле ({@code null}) не меняется.
 * Разбирается вручную из JSON: неизвестное поле, {@code null} или неверный тип → {@code invalid_params}.
 */
public record UpdateProfileRequest(
        @Schema(minLength = 1, maxLength = 16) String displayName,
        @Schema(minimum = "" + ProfileService.AVATAR_MIN, maximum = "" + ProfileService.AVATAR_MAX) Integer avatar,
        @Schema(pattern = ProfileService.USERNAME_PATTERN) String username) {

    private static final Set<String> FIELDS = Set.of("displayName", "avatar", "username");

    public static UpdateProfileRequest parse(JsonNode body) {
        if (body == null || !body.isObject()) {
            throw invalid("Body must be a JSON object");
        }
        for (Iterator<String> it = body.fieldNames(); it.hasNext(); ) {
            String field = it.next();
            if (!FIELDS.contains(field)) {
                throw invalid("Unknown field: " + field);
            }
        }
        String displayName = null;
        if (body.has("displayName")) {
            JsonNode n = body.get("displayName");
            if (!n.isTextual()) {
                throw invalid("displayName must be a string");
            }
            displayName = n.textValue();
        }
        Integer avatar = null;
        if (body.has("avatar")) {
            JsonNode n = body.get("avatar");
            if (!n.isIntegralNumber() || !n.canConvertToInt()) {
                throw invalid(ProfileService.AVATAR_ERROR);
            }
            avatar = n.intValue();
        }
        String username = null;
        if (body.has("username")) {
            JsonNode n = body.get("username");
            if (!n.isTextual()) {
                throw invalid("username must be a string");
            }
            username = n.textValue();
        }
        return new UpdateProfileRequest(displayName, avatar, username);
    }

    private static ApiException invalid(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, "invalid_params", message);
    }
}
