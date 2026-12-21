package com.chesshuess.server.api;

import com.chesshuess.server.api.dto.FriendDtos;
import com.chesshuess.server.api.dto.GameResponses;
import com.chesshuess.server.service.PlayerService;
import io.swagger.v3.oas.annotations.Operation;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/players")
public class PlayerController {

    private final PlayerService players;

    public PlayerController(PlayerService players) {
        this.players = players;
    }

    @Operation(summary = "Поиск игроков по началу username")
    @GetMapping
    public FriendDtos.PlayerList search(@RequestParam(defaultValue = "") String q) {
        return players.search(CurrentUser.require(), q);
    }

    @Operation(summary = "Публичный профиль игрока")
    @GetMapping("/{id}")
    public FriendDtos.PublicProfile profile(@PathVariable UUID id) {
        return players.profile(CurrentUser.require(), id);
    }

    @Operation(summary = "Законченные партии игрока, если он их показывает")
    @GetMapping("/{id}/games")
    public GameResponses.GamePage games(@PathVariable UUID id,
                                        @RequestParam(required = false) String mode,
                                        @RequestParam(required = false) String result,
                                        @RequestParam(required = false) UUID opponent,
                                        @RequestParam(defaultValue = "20") int limit,
                                        @RequestParam(required = false) String cursor) {
        return players.games(CurrentUser.require(), id, mode, result, opponent, limit, cursor);
    }
}
