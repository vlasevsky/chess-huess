package com.chesshuess.server.api.dto;

import com.chesshuess.server.service.ApiException;
import com.fasterxml.jackson.databind.JsonNode;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.Iterator;
import java.util.Set;
import org.springframework.http.HttpStatus;

/** contract §3 AccountSettings: настройки игры, кроме звука. */
public record AccountSettingsDto(
        boolean showMoves,
        boolean autoQueen,
        boolean premoves,
        @Schema(allowableValues = {"figurine", "ru"}) String notation,
        boolean showCoords,
        @Schema(allowableValues = {"master-hall", "cburnett"}) String pieceSet) {

    public static final AccountSettingsDto DEFAULTS =
            new AccountSettingsDto(true, false, true, "figurine", true, "master-hall");

    private static final Set<String> FIELDS =
            Set.of("showMoves", "autoQueen", "premoves", "notation", "showCoords", "pieceSet");

    /** Эти настройки с полями из {@code changes}; неизвестное поле или значение → {@code invalid_params}. */
    public AccountSettingsDto with(JsonNode changes) {
        if (changes == null || !changes.isObject()) {
            throw invalid("Body must be a JSON object");
        }
        for (Iterator<String> it = changes.fieldNames(); it.hasNext(); ) {
            String field = it.next();
            if (!FIELDS.contains(field)) {
                throw invalid("Unknown field: " + field);
            }
        }
        return new AccountSettingsDto(
                flag(changes, "showMoves", showMoves),
                flag(changes, "autoQueen", autoQueen),
                flag(changes, "premoves", premoves),
                oneOf(changes, "notation", Set.of("figurine", "ru"), notation),
                flag(changes, "showCoords", showCoords),
                oneOf(changes, "pieceSet", Set.of("master-hall", "cburnett"), pieceSet));
    }

    private static boolean flag(JsonNode body, String field, boolean current) {
        if (!body.has(field)) {
            return current;
        }
        if (!body.get(field).isBoolean()) {
            throw invalid(field + " must be true or false");
        }
        return body.get(field).booleanValue();
    }

    private static String oneOf(JsonNode body, String field, Set<String> allowed, String current) {
        if (!body.has(field)) {
            return current;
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
