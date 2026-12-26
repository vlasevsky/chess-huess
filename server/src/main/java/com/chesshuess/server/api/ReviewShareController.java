package com.chesshuess.server.api;

import com.chesshuess.server.api.dto.ReviewShareDtos;
import com.chesshuess.server.service.ReviewShareService;
import io.swagger.v3.oas.annotations.Operation;
import java.util.UUID;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Публичная ссылка на разбор партии (CHE-248). */
@RestController
@RequestMapping("/api/v1")
public class ReviewShareController {

    private final ReviewShareService shares;

    public ReviewShareController(ReviewShareService shares) {
        this.shares = shares;
    }

    @Operation(summary = "Статус публичной ссылки на разбор партии (только для участника)")
    @GetMapping("/games/{id}/share")
    public ReviewShareDtos.ReviewShare status(@PathVariable UUID id) {
        return shares.getShare(id, CurrentUser.require());
    }

    @Operation(summary = "Включить публичную ссылку на разбор законченной партии")
    @PostMapping("/games/{id}/share")
    public ReviewShareDtos.ReviewShare enable(@PathVariable UUID id) {
        return shares.enableShare(id, CurrentUser.require());
    }

    @Operation(summary = "Отозвать публичную ссылку на разбор партии")
    @DeleteMapping("/games/{id}/share")
    public ReviewShareDtos.ReviewShare revoke(@PathVariable UUID id) {
        return shares.revokeShare(id, CurrentUser.require());
    }

    @Operation(summary = "Получить публичную партию для разбора по токену (без авторизации)")
    @GetMapping("/review/{token}")
    public ReviewShareDtos.SharedGameReview publicReview(@PathVariable String token) {
        return shares.getPublicReview(token);
    }
}
