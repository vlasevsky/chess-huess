package com.chesshuess.server.api;

import com.chesshuess.server.api.dto.GameDto;
import com.chesshuess.server.api.dto.GameRequests;
import com.chesshuess.server.api.dto.GameResponses;
import com.chesshuess.server.service.GameService;
import com.chesshuess.server.service.HistoryService;
import io.swagger.v3.oas.annotations.Operation;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Партии (contract §3). Анализ на сервере зарезервирован на v1.0.5+. */
@RestController
@RequestMapping("/api/v1/games")
public class GameController {

    private final GameService games;
    private final HistoryService history;

    public GameController(GameService games, HistoryService history) {
        this.games = games;
        this.history = history;
    }

    @PostMapping
    public GameDto create(@Valid @RequestBody GameRequests.Create req) {
        return games.create(CurrentUser.require(), req);
    }

    @Operation(summary = "Сохранить законченную партию с ИИ; повтор с тем же id ничего не меняет")
    @PutMapping("/{id}")
    public GameDto save(@PathVariable UUID id, @Valid @RequestBody GameRequests.Save req) {
        return history.saveVsAi(id, CurrentUser.require(), req);
    }

    @GetMapping("/{id}")
    public GameResponses.WithMoves get(@PathVariable UUID id) {
        return games.get(id, CurrentUser.require());
    }

    @GetMapping("/{id}/invite")
    public GameResponses.InvitePreview invite(@PathVariable UUID id, @RequestParam String code) {
        CurrentUser.require();
        return games.invite(id, code);
    }

    @PostMapping("/{id}/join")
    public GameDto join(@PathVariable UUID id, @Valid @RequestBody GameRequests.Join req) {
        return games.join(id, CurrentUser.require(), req.inviteCode());
    }

    @PostMapping("/{id}/abort")
    public GameDto abort(@PathVariable UUID id) {
        return games.abort(id, CurrentUser.require());
    }

    @PostMapping("/{id}/moves")
    public GameResponses.MakeMove move(@PathVariable UUID id, @Valid @RequestBody GameRequests.MakeMove req) {
        return games.move(id, CurrentUser.require(), req.uci(), req.ply());
    }

    @PostMapping("/{id}/resign")
    public GameDto resign(@PathVariable UUID id) {
        return games.resign(id, CurrentUser.require());
    }

    @PostMapping("/{id}/draw")
    public GameDto draw(@PathVariable UUID id, @Valid @RequestBody GameRequests.Draw req) {
        return games.draw(id, CurrentUser.require(), req.action());
    }

    @PostMapping("/{id}/takeback")
    public GameResponses.WithMoves takeback(@PathVariable UUID id, @Valid @RequestBody GameRequests.Takeback req) {
        return games.takeback(id, CurrentUser.require(), req.action());
    }

    @PostMapping("/{id}/rematch")
    public GameDto rematch(@PathVariable UUID id, @Valid @RequestBody GameRequests.Rematch req) {
        return games.rematch(id, CurrentUser.require(), req.action());
    }
}
