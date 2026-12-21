package com.chesshuess.server.api;

import com.chesshuess.server.api.dto.GameResponses;
import com.chesshuess.server.api.dto.GoogleTokenRequest;
import com.chesshuess.server.api.dto.ProfileDto;
import com.chesshuess.server.api.dto.UpdateProfileRequest;
import com.chesshuess.server.service.AuthService;
import com.chesshuess.server.service.HistoryService;
import com.chesshuess.server.service.ProfileService;
import com.fasterxml.jackson.databind.JsonNode;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/me")
public class MeController {

    private final AuthService auth;
    private final ProfileService profiles;
    private final HistoryService history;

    public MeController(AuthService auth, ProfileService profiles, HistoryService history) {
        this.auth = auth;
        this.profiles = profiles;
        this.history = history;
    }

    @GetMapping
    public ProfileDto me() {
        return ProfileDto.from(auth.currentUser(CurrentUser.require()));
    }

    @Operation(summary = "Сменить ник, аватар и/или username; меняет только переданные поля",
            requestBody = @io.swagger.v3.oas.annotations.parameters.RequestBody(required = true,
                    content = @Content(schema = @Schema(implementation = UpdateProfileRequest.class))))
    @PatchMapping
    public ProfileDto update(@RequestBody JsonNode body) {
        var userId = CurrentUser.require();
        UpdateProfileRequest req = UpdateProfileRequest.parse(body);
        return ProfileDto.from(profiles.update(userId, req.displayName(), req.avatar(), req.username()));
    }

    @Operation(summary = "Привязать вход через Google к аккаунту")
    @PostMapping("/google")
    public ProfileDto linkGoogle(@Valid @RequestBody GoogleTokenRequest req) {
        return ProfileDto.from(auth.linkGoogle(CurrentUser.require(), req.idToken()));
    }

    @Operation(summary = "Законченные партии игрока, новые сверху")
    @GetMapping("/games")
    public GameResponses.GamePage games(@RequestParam(required = false) String mode,
                                        @RequestParam(required = false) String result,
                                        @RequestParam(required = false) UUID opponent,
                                        @RequestParam(defaultValue = "20") int limit,
                                        @RequestParam(required = false) String cursor) {
        return history.list(CurrentUser.require(), mode, result, opponent, limit, cursor);
    }

    @Operation(summary = "Счёт игрока: онлайн и против ИИ раздельно")
    @GetMapping("/stats")
    public GameResponses.PlayerStats stats() {
        return history.stats(CurrentUser.require());
    }
}
