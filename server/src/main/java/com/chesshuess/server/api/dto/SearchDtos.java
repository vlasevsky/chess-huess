package com.chesshuess.server.api.dto;

import com.chesshuess.server.config.RatedProperties;
import com.chesshuess.server.domain.MatchSearch;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.util.UUID;

/** contract §3 «Рейтинговая игра»: конфиг и поиск соперника. */
public final class SearchDtos {

    private SearchDtos() {
    }

    /** {@code rated} — рейтинговый режим включён, {@code searchWindow} — правило окна, по которому сводит подбор. */
    public record AppConfig(boolean rated, SearchWindow searchWindow) {
        public static AppConfig of(RatedProperties p) {
            RatedProperties.Window w = p.window();
            return new AppConfig(p.enabled(), new SearchWindow(w.start(), w.step(), w.every().toMillis(), w.max()));
        }
    }

    public record SearchWindow(int start, int step, long everyMs, int max) {
    }

    public record StartSearchRequest(@NotNull @Valid TimeControlDto timeControl) {
    }

    public record SearchInfo(TimeControlDto timeControl, Instant startedAt) {
    }

    /** {@code gameId} — моя идущая рейтинговая партия. */
    public record SearchState(SearchInfo search, UUID gameId) {
        public static SearchState of(MatchSearch s, UUID gameId) {
            return new SearchState(s == null ? null : new SearchInfo(
                    new TimeControlDto(s.timeInitialSec(), s.timeIncrementSec()), s.startedAt()), gameId);
        }
    }
}
