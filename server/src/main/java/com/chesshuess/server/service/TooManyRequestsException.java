package com.chesshuess.server.service;

import org.springframework.http.HttpStatus;

/** HTTP 429 {@code too_many_requests} с {@code Retry-After}. */
public class TooManyRequestsException extends ApiException {

    private final long retryAfterSec;

    public TooManyRequestsException(long retryAfterSec) {
        super(HttpStatus.TOO_MANY_REQUESTS, "too_many_requests", "Too many attempts, try again later");
        this.retryAfterSec = retryAfterSec;
    }

    public long retryAfterSec() { return retryAfterSec; }
}
