package com.chesshuess.server.api;

import com.chesshuess.server.api.dto.SearchDtos;
import com.chesshuess.server.config.RatedProperties;
import com.chesshuess.server.service.SearchService;
import io.swagger.v3.oas.annotations.Operation;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
public class SearchController {

    private final SearchService searches;
    private final RatedProperties rated;

    public SearchController(SearchService searches, RatedProperties rated) {
        this.searches = searches;
        this.rated = rated;
    }

    @Operation(summary = "Что включено на сервере; доступно без токена")
    @GetMapping("/config")
    public SearchDtos.AppConfig config() {
        return new SearchDtos.AppConfig(rated.enabled());
    }

    @Operation(summary = "Мой поиск соперника и идущая рейтинговая партия")
    @GetMapping("/me/search")
    public SearchDtos.SearchState state() {
        return searches.state(CurrentUser.require());
    }

    @Operation(summary = "Начать поиск соперника для рейтинговой партии")
    @PostMapping("/me/search")
    public SearchDtos.SearchState start(@Valid @RequestBody SearchDtos.StartSearchRequest req) {
        return searches.start(CurrentUser.require(), req.timeControl());
    }

    @Operation(summary = "Отменить поиск")
    @DeleteMapping("/me/search")
    public SearchDtos.SearchState cancel() {
        return searches.cancel(CurrentUser.require());
    }
}
