package com.chesshuess.server.api;

import com.chesshuess.server.api.dto.AccountSettingsDto;
import com.chesshuess.server.api.dto.GuestImportDtos;
import com.chesshuess.server.api.dto.ProgressDtos;
import com.chesshuess.server.service.ProgressService;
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

/** Прогресс и общие настройки аккаунта (contract §3 «Прогресс игрока»). */
@RestController
@RequestMapping("/api/v1/me")
public class ProgressController {

    private final ProgressService progress;

    public ProgressController(ProgressService progress) {
        this.progress = progress;
    }

    @Operation(summary = "Мозги, альбом, скины и награды; timeZone — пояс IANA игрока")
    @GetMapping("/progress")
    public ProgressDtos.Progress progress(@RequestParam(required = false) String timeZone) {
        return progress.get(CurrentUser.require(), timeZone);
    }

    @Operation(summary = "Покупка, награда или отметка; повтор с тем же opId ничего не меняет")
    @PostMapping("/progress/actions")
    public ProgressDtos.ActionResult act(@Valid @RequestBody ProgressDtos.ActionRequest req) {
        return progress.act(CurrentUser.require(), req.opId(), req.action());
    }

    @Operation(summary = "Что даст перенос прогресса гостя; ничего не меняет")
    @PostMapping("/progress/import/preview")
    public GuestImportDtos.GuestImport previewImport(@Valid @RequestBody GuestImportDtos.GuestProgress guest) {
        return progress.previewImport(CurrentUser.require(), guest);
    }

    @Operation(summary = "Перенос прогресса гостя, один на аккаунт; повтор с тем же opId ничего не меняет")
    @PostMapping("/progress/import")
    public GuestImportDtos.GuestImportResult importGuest(@Valid @RequestBody GuestImportDtos.GuestImportRequest req) {
        return progress.importGuest(CurrentUser.require(), req);
    }

    @Operation(summary = "Оплаченные проверки хода в партии, по порядку оплаты")
    @GetMapping("/checks")
    public ProgressDtos.Checks checks(@RequestParam UUID gameId) {
        return progress.checks(CurrentUser.require(), gameId);
    }

    @Operation(summary = "Общие настройки игры; null — ещё не сохраняли")
    @GetMapping("/settings")
    public ProgressDtos.Settings settings() {
        return progress.settings(CurrentUser.require());
    }

    @Operation(summary = "Меняет только переданные настройки",
            requestBody = @io.swagger.v3.oas.annotations.parameters.RequestBody(required = true,
                    content = @Content(schema = @Schema(implementation = AccountSettingsDto.class))))
    @PatchMapping("/settings")
    public ProgressDtos.Settings updateSettings(@RequestBody JsonNode body) {
        return progress.updateSettings(CurrentUser.require(), body);
    }
}
