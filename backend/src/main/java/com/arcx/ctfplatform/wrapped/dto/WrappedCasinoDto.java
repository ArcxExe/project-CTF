package com.arcx.ctfplatform.wrapped.dto;

import com.fasterxml.jackson.annotation.JsonIgnore;

import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * Aggregated statistics across all 7 games of the "Додеп" casino for CTF Wrapped.
 */
public record WrappedCasinoDto(
        int totalRounds,
        int totalWins,
        int totalLosses,
        double overallWinRatePercent,
        FavoriteGame favoriteGame,
        Map<String, CurrencySummary> byCurrency,
        Map<String, CasinoHighlight> biggestWinByCurrency,
        Map<String, CasinoHighlight> biggestLossByCurrency,
        List<CasinoGameDetailDto> gamesBreakdown,
        Double maxCrashMultiplier,
        int casesOpened,
        int examGradesWon,
        int scoreChangesCount,
        @JsonIgnore List<Instant> activityTimestamps
) {
    public enum CasinoGameCode {
        ROULETTE,
        DROP,
        POKER,
        CRASH,
        BLACKJACK,
        SLOTS,
        WHEEL
    }

    public record FavoriteGame(
            CasinoGameCode code,
            String title,
            int rounds
    ) {}

    public record CasinoHighlight(
            String gameCode,
            String gameTitle,
            double amount,
            String unit,
            Instant at
    ) {}

    public record CurrencySummary(
            double wagered,
            double won,
            double lost,
            double net,
            CasinoHighlight biggestWin,
            CasinoHighlight biggestLoss
    ) {}

    public record CasinoGameDetailDto(
            CasinoGameCode code,
            String title,
            int roundsCount,
            int winsCount,
            int lossesCount,
            int pushesCount,
            double winRatePercent,
            Map<String, CurrencySummary> byCurrency,
            Map<String, Object> highlights,
            String quote
    ) {}
}
