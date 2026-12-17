package com.chesshuess.server.api;

import com.chesshuess.server.service.ServerTime;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Clock;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * {@code X-Server-Now} на каждом ответе, в том числе на ошибках и 401 (contract §3): по нему
 * клиент считает сдвиг своих часов от серверных. Стоит раньше фильтров безопасности.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class ServerTimeFilter extends OncePerRequestFilter {

    public static final String HEADER = "X-Server-Now";

    private final Clock clock;

    public ServerTimeFilter(Clock clock) {
        this.clock = clock;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        response.setHeader(HEADER, ServerTime.format(ServerTime.now(clock)));
        chain.doFilter(request, response);
    }
}
