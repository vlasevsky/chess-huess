package com.chesshuess.server.api.dto;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.JsonToken;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.deser.std.StdDeserializer;
import java.io.IOException;

/** Только целое число JSON: Jackson сам молча отбрасывает дробную часть и принимает строки. */
class WholeNumber extends StdDeserializer<Integer> {

    WholeNumber() {
        super(Integer.class);
    }

    @Override
    public Integer deserialize(JsonParser p, DeserializationContext ctx) throws IOException {
        if (!p.hasToken(JsonToken.VALUE_NUMBER_INT)) {
            return (Integer) ctx.handleUnexpectedToken(Integer.class, p);
        }
        return p.getIntValue();
    }
}
