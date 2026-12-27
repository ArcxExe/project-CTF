package com.arcx.ctfplatform.wrapped.service;

import com.arcx.ctfplatform.lottery.dto.DropDto;
import com.arcx.ctfplatform.lottery.entity.LotteryAllocation;
import com.arcx.ctfplatform.lottery.entity.LotteryRewardType;
import com.arcx.ctfplatform.lottery.entity.LotteryStakeSource;
import com.arcx.ctfplatform.wrapped.dto.WrappedCasinoDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedCasinoDto.CasinoGameCode;
import com.arcx.ctfplatform.wrapped.dto.WrappedCasinoDto.CasinoGameDetailDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedCasinoDto.CasinoHighlight;
import com.arcx.ctfplatform.wrapped.dto.WrappedCasinoDto.CurrencySummary;
import com.arcx.ctfplatform.wrapped.dto.WrappedCasinoDto.FavoriteGame;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.JacksonException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.sql.Types;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * Batched aggregator across all 7 casino games ("Додеп"):
 * ROULETTE, DROP, POKER, CRASH, BLACKJACK, SLOTS, and WHEEL.
 * Runs in constant query count (7 SQL queries max) for both single-student and Hall of Fame modes.
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class WrappedCasinoAggregator {

    public static final String UNIT_CTF = "CTF";
    public static final String UNIT_LAB = "LAB";
    public static final String UNIT_KT = "KT";
    public static final String UNIT_POKER_CHIPS = "POKER_CHIPS";

    private static final List<String> RATING_UNITS = List.of(UNIT_CTF, UNIT_LAB, UNIT_KT);
    private static final List<String> ALL_UNITS = List.of(UNIT_CTF, UNIT_LAB, UNIT_KT, UNIT_POKER_CHIPS);
    private static final double EPSILON = 1e-9;

    private static final Map<CasinoGameCode, String> GAME_TITLES = Map.of(
            CasinoGameCode.ROULETTE, "Рулетка",
            CasinoGameCode.DROP, "Кейсы",
            CasinoGameCode.POKER, "Покер",
            CasinoGameCode.CRASH, "Краш",
            CasinoGameCode.BLACKJACK, "Блэкджек",
            CasinoGameCode.SLOTS, "Слоты",
            CasinoGameCode.WHEEL, "Колесо"
    );

    private static final Set<String> CRASH_CASHOUT_OUTCOMES = Set.of("MANUAL", "AUTO", "CAP");
    private static final Set<DropDto.Prize> DROP_RESET_PRIZES = Set.of(
            DropDto.Prize.LAB_ONE,
            DropDto.Prize.KT_ONE,
            DropDto.Prize.LAB_ALL,
            DropDto.Prize.KT_ALL,
            DropDto.Prize.BOTH_ALL
    );

    private static final TypeReference<List<LotteryAllocation>> ALLOCATION_LIST_TYPE = new TypeReference<>() {};
    private static final TypeReference<List<RouletteBetJson>> ROULETTE_BETS_TYPE = new TypeReference<>() {};
    private static final TypeReference<List<DropAllocationJson>> DROP_ALLOCATIONS_TYPE = new TypeReference<>() {};

    private final JdbcClient db;
    private final ObjectMapper objectMapper;

    public WrappedCasinoDto aggregateForStudent(UUID studentId, Instant from, Instant to) {
        if (studentId == null) {
            return emptyDto();
        }
        return aggregateForStudents(List.of(studentId), from, to)
                .getOrDefault(studentId, emptyDto());
    }

    public Map<UUID, WrappedCasinoDto> aggregateForStudents(Collection<UUID> studentIds, Instant from, Instant to) {
        if (studentIds == null || studentIds.isEmpty()) {
            return Map.of();
        }
        List<UUID> distinctIds = studentIds.stream()
                .filter(Objects::nonNull)
                .distinct()
                .toList();
        if (distinctIds.isEmpty()) {
            return Map.of();
        }

        Map<UUID, StudentCasinoAcc> accByStudent = new LinkedHashMap<>();
        for (UUID id : distinctIds) {
            accByStudent.put(id, new StudentCasinoAcc());
        }

        loadWheelSpins(distinctIds, from, to, accByStudent);
        loadBlackjackRounds(distinctIds, from, to, accByStudent);
        loadCrashRounds(distinctIds, from, to, accByStudent);
        loadSlotRounds(distinctIds, from, to, accByStudent);
        loadRouletteSpins(distinctIds, from, to, accByStudent);
        loadDropOpenings(distinctIds, from, to, accByStudent);
        loadPokerLedger(distinctIds, from, to, accByStudent);

        Map<UUID, WrappedCasinoDto> result = new LinkedHashMap<>(accByStudent.size());
        for (var entry : accByStudent.entrySet()) {
            result.put(entry.getKey(), entry.getValue().toDto());
        }
        return result;
    }

    private void loadWheelSpins(List<UUID> studentIds, Instant from, Instant to, Map<UUID, StudentCasinoAcc> accs) {
        String sql = """
                SELECT student_id, stake_source, stake_amount, reward_type, reward_value,
                       applied_delta, new_value, allocations::text AS allocations, created_at
                FROM lottery_spins
                WHERE student_id IN (:studentIds)
                """ + timeClause("created_at", from, to);

        queryWithBounds(sql, studentIds, from, to, (rs, rowNum) -> {
            UUID studentId = rs.getObject("student_id", UUID.class);
            StudentCasinoAcc acc = accs.get(studentId);
            if (acc == null) {
                return null;
            }
            Instant at = toInstant(rs.getTimestamp("created_at"));
            LotteryStakeSource stakeSource = parseStakeSource(rs.getString("stake_source"));
            BigDecimal stakeAmount = rs.getBigDecimal("stake_amount");
            LotteryRewardType rewardType = parseRewardType(rs.getString("reward_type"));
            BigDecimal rewardValue = rs.getBigDecimal("reward_value");
            BigDecimal appliedDelta = rs.getBigDecimal("applied_delta");
            BigDecimal newValue = rs.getBigDecimal("new_value");
            List<LotteryAllocation> allocations = readJsonList(rs.getString("allocations"), ALLOCATION_LIST_TYPE);

            acc.addWheelSpin(stakeSource, stakeAmount, rewardType, rewardValue, appliedDelta, newValue, allocations, at);
            return null;
        });
    }

    private void loadBlackjackRounds(List<UUID> studentIds, Instant from, Instant to, Map<UUID, StudentCasinoAcc> accs) {
        String sql = """
                SELECT student_id, stake_source, stake, board::text AS board, finished_at, delta,
                       transfers::text AS transfers
                FROM blackjack_rounds
                WHERE student_id IN (:studentIds)
                  AND finished_at IS NOT NULL
                """ + timeClause("finished_at", from, to);

        queryWithBounds(sql, studentIds, from, to, (rs, rowNum) -> {
            UUID studentId = rs.getObject("student_id", UUID.class);
            StudentCasinoAcc acc = accs.get(studentId);
            if (acc == null) {
                return null;
            }
            Instant at = toInstant(rs.getTimestamp("finished_at"));
            LotteryStakeSource stakeSource = parseStakeSource(rs.getString("stake_source"));
            BigDecimal stake = rs.getBigDecimal("stake");
            BigDecimal delta = rs.getBigDecimal("delta");
            List<LotteryAllocation> transfers = readJsonList(rs.getString("transfers"), ALLOCATION_LIST_TYPE);
            BlackjackBoardJson board = readJson(rs.getString("board"), BlackjackBoardJson.class);

            acc.addBlackjackRound(stakeSource, stake, delta, transfers, board, at);
            return null;
        });
    }

    private void loadCrashRounds(List<UUID> studentIds, Instant from, Instant to, Map<UUID, StudentCasinoAcc> accs) {
        String sql = """
                SELECT student_id, stake_source, stake, finished_at, multiplier, outcome, delta,
                       transfers::text AS transfers
                FROM crash_rounds
                WHERE student_id IN (:studentIds)
                  AND finished_at IS NOT NULL
                """ + timeClause("finished_at", from, to);

        queryWithBounds(sql, studentIds, from, to, (rs, rowNum) -> {
            UUID studentId = rs.getObject("student_id", UUID.class);
            StudentCasinoAcc acc = accs.get(studentId);
            if (acc == null) {
                return null;
            }
            Instant at = toInstant(rs.getTimestamp("finished_at"));
            LotteryStakeSource stakeSource = parseStakeSource(rs.getString("stake_source"));
            BigDecimal stake = rs.getBigDecimal("stake");
            BigDecimal multiplier = rs.getBigDecimal("multiplier");
            String outcome = rs.getString("outcome");
            BigDecimal delta = rs.getBigDecimal("delta");
            List<LotteryAllocation> transfers = readJsonList(rs.getString("transfers"), ALLOCATION_LIST_TYPE);

            acc.addCrashRound(stakeSource, stake, multiplier, outcome, delta, transfers, at);
            return null;
        });
    }

    private void loadSlotRounds(List<UUID> studentIds, Instant from, Instant to, Map<UUID, StudentCasinoAcc> accs) {
        String sql = """
                SELECT student_id, stake_source, stake, finished_at, draw::text AS draw, delta,
                       transfers::text AS transfers
                FROM slot_rounds
                WHERE student_id IN (:studentIds)
                  AND finished_at IS NOT NULL
                """ + timeClause("finished_at", from, to);

        queryWithBounds(sql, studentIds, from, to, (rs, rowNum) -> {
            UUID studentId = rs.getObject("student_id", UUID.class);
            StudentCasinoAcc acc = accs.get(studentId);
            if (acc == null) {
                return null;
            }
            Instant at = toInstant(rs.getTimestamp("finished_at"));
            LotteryStakeSource stakeSource = parseStakeSource(rs.getString("stake_source"));
            BigDecimal stake = rs.getBigDecimal("stake");
            BigDecimal delta = rs.getBigDecimal("delta");
            List<LotteryAllocation> transfers = readJsonList(rs.getString("transfers"), ALLOCATION_LIST_TYPE);
            SlotDrawJson draw = readJson(rs.getString("draw"), SlotDrawJson.class);

            acc.addSlotRound(stakeSource, stake, delta, transfers, draw, at);
            return null;
        });
    }

    private void loadRouletteSpins(List<UUID> studentIds, Instant from, Instant to, Map<UUID, StudentCasinoAcc> accs) {
        String sql = """
                SELECT student_id, stake_source, total_stake, pocket, total_delta,
                       transfers::text AS transfers, bets::text AS bets, created_at
                FROM roulette_spins
                WHERE student_id IN (:studentIds)
                """ + timeClause("created_at", from, to);

        queryWithBounds(sql, studentIds, from, to, (rs, rowNum) -> {
            UUID studentId = rs.getObject("student_id", UUID.class);
            StudentCasinoAcc acc = accs.get(studentId);
            if (acc == null) {
                return null;
            }
            Instant at = toInstant(rs.getTimestamp("created_at"));
            LotteryStakeSource stakeSource = parseStakeSource(rs.getString("stake_source"));
            BigDecimal totalStake = rs.getBigDecimal("total_stake");
            String pocket = rs.getString("pocket");
            BigDecimal totalDelta = rs.getBigDecimal("total_delta");
            List<LotteryAllocation> transfers = readJsonList(rs.getString("transfers"), ALLOCATION_LIST_TYPE);
            List<RouletteBetJson> bets = readJsonList(rs.getString("bets"), ROULETTE_BETS_TYPE);

            acc.addRouletteSpin(stakeSource, totalStake, pocket, totalDelta, transfers, bets, at);
            return null;
        });
    }

    private void loadDropOpenings(List<UUID> studentIds, Instant from, Instant to, Map<UUID, StudentCasinoAcc> accs) {
        String sql = """
                SELECT student_id, opened_at, title, source, price, prize, pending,
                       lost, gained, old_grade, new_grade, allocations::text AS allocations
                FROM ctf_drop_openings
                WHERE student_id IN (:studentIds)
                  AND pending = false
                """ + timeClause("opened_at", from, to);

        queryWithBounds(sql, studentIds, from, to, (rs, rowNum) -> {
            if (rs.getBoolean("pending")) {
                return null;
            }
            UUID studentId = rs.getObject("student_id", UUID.class);
            StudentCasinoAcc acc = accs.get(studentId);
            if (acc == null) {
                return null;
            }
            Instant at = toInstant(rs.getTimestamp("opened_at"));
            String title = rs.getString("title");
            LotteryStakeSource source = parseStakeSource(rs.getString("source"));
            BigDecimal price = rs.getBigDecimal("price");
            DropDto.Prize prize = parseDropPrize(rs.getString("prize"));
            BigDecimal lost = rs.getBigDecimal("lost");
            BigDecimal gained = rs.getBigDecimal("gained");
            Integer oldGrade = rs.getObject("old_grade", Integer.class);
            Integer newGrade = rs.getObject("new_grade", Integer.class);
            List<DropAllocationJson> allocations = readJsonList(rs.getString("allocations"), DROP_ALLOCATIONS_TYPE);

            acc.addDropOpening(title, source, price, prize, lost, gained, oldGrade, newGrade, allocations, at);
            return null;
        });
    }

    private void loadPokerLedger(List<UUID> studentIds, Instant from, Instant to, Map<UUID, StudentCasinoAcc> accs) {
        String sql = """
                SELECT student_id, created_at, event, delta
                FROM poker_ledger
                WHERE student_id IN (:studentIds)
                  AND event IN ('HAND', 'DEPOSIT', 'RETURN', 'PROFIT')
                """ + timeClause("created_at", from, to);

        queryWithBounds(sql, studentIds, from, to, (rs, rowNum) -> {
            UUID studentId = rs.getObject("student_id", UUID.class);
            StudentCasinoAcc acc = accs.get(studentId);
            if (acc == null) {
                return null;
            }
            Instant at = toInstant(rs.getTimestamp("created_at"));
            String event = rs.getString("event");
            long delta = rs.getLong("delta");

            acc.addPokerEntry(event, delta, at);
            return null;
        });
    }

    private void queryWithBounds(
            String sql,
            List<UUID> studentIds,
            Instant from,
            Instant to,
            org.springframework.jdbc.core.RowMapper<Void> mapper
    ) {
        JdbcClient.StatementSpec spec = db.sql(sql).param("studentIds", studentIds);
        if (from != null) {
            spec = spec.param("from", toUtcOffsetDateTime(from), Types.TIMESTAMP_WITH_TIMEZONE);
        }
        if (to != null) {
            spec = spec.param("to", toUtcOffsetDateTime(to), Types.TIMESTAMP_WITH_TIMEZONE);
        }
        spec.query(mapper).list();
    }

    private static String timeClause(String column, Instant from, Instant to) {
        StringBuilder sb = new StringBuilder();
        if (from != null) {
            sb.append(" AND ").append(column).append(" >= :from");
        }
        if (to != null) {
            sb.append(" AND ").append(column).append(" <= :to");
        }
        return sb.toString();
    }

    private static OffsetDateTime toUtcOffsetDateTime(Instant instant) {
        return instant != null ? instant.atOffset(ZoneOffset.UTC) : null;
    }

    private static Instant toInstant(Timestamp timestamp) {
        return timestamp != null ? timestamp.toInstant() : null;
    }

    private static LotteryStakeSource parseStakeSource(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return LotteryStakeSource.valueOf(value.trim());
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static LotteryRewardType parseRewardType(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return LotteryRewardType.valueOf(value.trim());
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static DropDto.Prize parseDropPrize(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return DropDto.Prize.valueOf(value.trim());
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private <T> List<T> readJsonList(String json, TypeReference<List<T>> type) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        try {
            List<T> parsed = objectMapper.readValue(json, type);
            return parsed != null ? parsed : List.of();
        } catch (JacksonException e) {
            throw new IllegalStateException("Ошибка чтения JSON-массива статистики казино", e);
        }
    }

    private <T> T readJson(String json, Class<T> type) {
        if (json == null || json.isBlank()) {
            return null;
        }
        try {
            return objectMapper.readValue(json, type);
        } catch (JacksonException e) {
            throw new IllegalStateException("Ошибка чтения JSON-объекта статистики казино", e);
        }
    }

    private static WrappedCasinoDto emptyDto() {
        return new WrappedCasinoDto(
                0, 0, 0, 0.0, null,
                Map.of(), Map.of(), Map.of(),
                List.of(), null, 0, 0, 0, List.of()
        );
    }

    private static double round(BigDecimal val, int scale) {
        return val.setScale(scale, RoundingMode.HALF_UP).doubleValue();
    }

    private static double round(double val, int scale) {
        return BigDecimal.valueOf(val).setScale(scale, RoundingMode.HALF_UP).doubleValue();
    }

    private static LotteryStakeSource nativeSourceFor(LotteryRewardType type) {
        if (type == null) {
            return null;
        }
        return switch (type) {
            case ADD_LAB, SUB_LAB -> LotteryStakeSource.LAB;
            case ADD_KT, SUB_KT -> LotteryStakeSource.KT;
            case ADD_CTF, SUB_CTF -> LotteryStakeSource.CTF;
            case EXAM_GRADE -> null;
        };
    }

    private static LotteryStakeSource dropCategoryFor(DropDto.Prize prize, LotteryStakeSource source) {
        if (prize == null) {
            return source;
        }
        if (prize == DropDto.Prize.BOTH_ALL) {
            return source;
        }
        if (prize == DropDto.Prize.LAB_ALL) {
            return LotteryStakeSource.LAB;
        }
        if (prize == DropDto.Prize.KT_ALL) {
            return LotteryStakeSource.KT;
        }
        LotteryStakeSource category = prize.category();
        return category != null ? category : source;
    }

    private static String unitOf(LotteryStakeSource source) {
        return source != null ? source.name() : null;
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record BlackjackBoardJson(List<BlackjackHandJson> hands) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record BlackjackHandJson(int multiplier) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record SlotDrawJson(int multiplier, String bonus) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record RouletteBetJson(boolean won) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record DropAllocationJson(BigDecimal delta) {}

    private static final class CurrencyAcc {
        private BigDecimal wagered = BigDecimal.ZERO;
        private BigDecimal won = BigDecimal.ZERO;
        private BigDecimal lost = BigDecimal.ZERO;
        private CasinoHighlight biggestWin;
        private CasinoHighlight biggestLoss;

        boolean hasActivity() {
            return wagered.signum() > 0 || won.signum() > 0 || lost.signum() > 0
                    || biggestWin != null || biggestLoss != null;
        }

        void addWagered(BigDecimal amount) {
            if (amount != null && amount.signum() > 0) {
                wagered = wagered.add(amount);
            }
        }

        void addWon(BigDecimal amount) {
            if (amount != null && amount.signum() > 0) {
                won = won.add(amount);
            }
        }

        void addLost(BigDecimal amount) {
            if (amount != null && amount.signum() > 0) {
                lost = lost.add(amount);
            }
        }

        void recordWinHighlight(CasinoGameCode code, String unit, BigDecimal amount, Instant at) {
            if (amount == null || amount.signum() <= 0) {
                return;
            }
            double amt = round(amount, 2);
            if (biggestWin == null || amt > biggestWin.amount()) {
                biggestWin = new CasinoHighlight(code.name(), GAME_TITLES.get(code), amt, unit, at);
            }
        }

        void recordLossHighlight(CasinoGameCode code, String unit, BigDecimal amount, Instant at) {
            if (amount == null || amount.signum() <= 0) {
                return;
            }
            double amt = round(amount, 2);
            if (biggestLoss == null || amt > biggestLoss.amount()) {
                biggestLoss = new CasinoHighlight(code.name(), GAME_TITLES.get(code), amt, unit, at);
            }
        }

        CurrencySummary toSummary() {
            BigDecimal net = won.subtract(lost);
            return new CurrencySummary(
                    round(wagered, 2),
                    round(won, 2),
                    round(lost, 2),
                    round(net, 2),
                    biggestWin,
                    biggestLoss
            );
        }
    }

    private static final class GameAcc {
        private final CasinoGameCode code;
        private int roundsCount;
        private int winsCount;
        private int lossesCount;
        private int pushesCount;
        private final Map<String, CurrencyAcc> currencies = new HashMap<>();

        GameAcc(CasinoGameCode code) {
            this.code = code;
        }

        CurrencyAcc currency(String unit) {
            return currencies.computeIfAbsent(unit, k -> new CurrencyAcc());
        }

        CasinoGameDetailDto toDto(Map<String, Object> highlights) {
            Map<String, CurrencySummary> byCurrency = new LinkedHashMap<>();
            for (String unit : ALL_UNITS) {
                CurrencyAcc acc = currencies.get(unit);
                if (acc != null && acc.hasActivity()) {
                    byCurrency.put(unit, acc.toSummary());
                }
            }
            double winRate = roundsCount > 0 ? round(winsCount * 100.0 / roundsCount, 1) : 0.0;
            return new CasinoGameDetailDto(
                    code,
                    GAME_TITLES.get(code),
                    roundsCount,
                    winsCount,
                    lossesCount,
                    pushesCount,
                    winRate,
                    byCurrency,
                    highlights,
                    ""
            );
        }
    }

    private static final class StudentCasinoAcc {
        private final EnumMap<CasinoGameCode, GameAcc> games = new EnumMap<>(CasinoGameCode.class);
        private final Map<String, CurrencyAcc> overallCurrencies = new HashMap<>();
        private final List<Instant> activityTimestamps = new ArrayList<>();
        private int scoreChangesCount;

        // ROULETTE highlights
        private int rouletteZeroHits;
        private int rouletteTotalBetsPlaced;
        private int rouletteWonBetsCount;

        // DROP highlights
        private int casesOpened;
        private int dropExamGradesWon;
        private int dropMaxRewardsWon;
        private int dropResetsHit;
        private final Map<String, Integer> dropCaseCounts = new HashMap<>();

        // POKER highlights
        private long pokerHandsPlayed;
        private long pokerChipsWon;
        private long pokerChipsLost;
        private long pokerBiggestPotWin;
        private long pokerBiggestPotLoss;
        private long pokerChipsDeposited;
        private long pokerChipsReturned;
        private long pokerChipsProfitWithdrawn;

        // CRASH highlights
        private Double maxCrashMultiplier;
        private int crashCrashesCount;
        private int crashCashoutsCount;

        // BLACKJACK highlights
        private int blackjackDoubleDownsCount;

        // SLOTS highlights
        private int slotsMaxMultiplier;
        private int slotsBonusHitsCount;

        // WHEEL highlights
        private int wheelExamGradesWon;
        private Integer wheelBestExamGrade;

        private GameAcc game(CasinoGameCode code) {
            return games.computeIfAbsent(code, GameAcc::new);
        }

        private void recordWagered(CasinoGameCode code, String unit, BigDecimal amount) {
            if (unit == null || amount == null || amount.signum() <= 0) {
                return;
            }
            game(code).currency(unit).addWagered(amount);
            overallCurrencies.computeIfAbsent(unit, k -> new CurrencyAcc()).addWagered(amount);
        }

        private void recordRoundOutcome(
                CasinoGameCode code,
                Map<String, BigDecimal> roundWon,
                Map<String, BigDecimal> roundLost,
                Instant at
        ) {
            recordRoundOutcome(code, roundWon, roundLost, roundWon, roundLost, at);
        }

        private void recordRoundOutcome(
                CasinoGameCode code,
                Map<String, BigDecimal> roundWon,
                Map<String, BigDecimal> roundLost,
                Map<String, BigDecimal> highlightWon,
                Map<String, BigDecimal> highlightLost,
                Instant at
        ) {
            for (var entry : roundWon.entrySet()) {
                String unit = entry.getKey();
                BigDecimal amount = entry.getValue();
                if (amount == null || amount.signum() <= 0) {
                    continue;
                }
                game(code).currency(unit).addWon(amount);
                overallCurrencies.computeIfAbsent(unit, k -> new CurrencyAcc()).addWon(amount);
            }
            for (var entry : roundLost.entrySet()) {
                String unit = entry.getKey();
                BigDecimal amount = entry.getValue();
                if (amount == null || amount.signum() <= 0) {
                    continue;
                }
                game(code).currency(unit).addLost(amount);
                overallCurrencies.computeIfAbsent(unit, k -> new CurrencyAcc()).addLost(amount);
            }
            for (var entry : highlightWon.entrySet()) {
                String unit = entry.getKey();
                BigDecimal amount = entry.getValue();
                if (amount == null || amount.signum() <= 0) {
                    continue;
                }
                game(code).currency(unit).recordWinHighlight(code, unit, amount, at);
                overallCurrencies.computeIfAbsent(unit, k -> new CurrencyAcc()).recordWinHighlight(code, unit, amount, at);
            }
            for (var entry : highlightLost.entrySet()) {
                String unit = entry.getKey();
                BigDecimal amount = entry.getValue();
                if (amount == null || amount.signum() <= 0) {
                    continue;
                }
                game(code).currency(unit).recordLossHighlight(code, unit, amount, at);
                overallCurrencies.computeIfAbsent(unit, k -> new CurrencyAcc()).recordLossHighlight(code, unit, amount, at);
            }
        }

        private void addTimestamp(Instant at) {
            if (at != null) {
                activityTimestamps.add(at);
            }
        }

        private static void addToMap(Map<String, BigDecimal> map, String unit, BigDecimal amount) {
            if (unit == null || amount == null || amount.signum() <= 0) {
                return;
            }
            map.merge(unit, amount, BigDecimal::add);
        }

        private void applyAddRound(
                LotteryStakeSource source,
                BigDecimal delta,
                List<LotteryAllocation> transfers,
                Map<String, BigDecimal> roundWon,
                Map<String, BigDecimal> roundLost
        ) {
            if (delta == null) {
                return;
            }
            BigDecimal remaining = delta;
            if (transfers != null) {
                for (LotteryAllocation transfer : transfers) {
                    if (transfer == null || Math.abs(transfer.delta()) <= EPSILON) {
                        continue;
                    }
                    BigDecimal amount = BigDecimal.valueOf(transfer.delta());
                    LotteryStakeSource target = transfer.source() != null ? transfer.source() : source;
                    String targetUnit = unitOf(target);
                    if (amount.signum() > 0) {
                        addToMap(roundWon, targetUnit, amount);
                    } else {
                        addToMap(roundLost, targetUnit, amount.abs());
                    }
                    remaining = remaining.subtract(amount);
                }
            }
            if (remaining.signum() == 0 || source == null) {
                return;
            }
            String sourceUnit = unitOf(source);
            if (remaining.signum() > 0) {
                addToMap(roundWon, sourceUnit, remaining);
            } else {
                addToMap(roundLost, sourceUnit, remaining.abs());
            }
        }

        private static boolean hasAnyMutation(Map<String, BigDecimal> roundWon, Map<String, BigDecimal> roundLost) {
            return roundWon.values().stream().anyMatch(v -> v.signum() > 0)
                    || roundLost.values().stream().anyMatch(v -> v.signum() > 0);
        }

        void addWheelSpin(
                LotteryStakeSource stakeSource,
                BigDecimal stakeAmount,
                LotteryRewardType rewardType,
                BigDecimal rewardValue,
                BigDecimal appliedDelta,
                BigDecimal newValue,
                List<LotteryAllocation> allocations,
                Instant at
        ) {
            GameAcc g = game(CasinoGameCode.WHEEL);
            g.roundsCount++;
            addTimestamp(at);

            Map<String, BigDecimal> roundWon = new HashMap<>();
            Map<String, BigDecimal> roundLost = new HashMap<>();
            Map<String, BigDecimal> penaltyLost = new HashMap<>();
            String stakeUnit = unitOf(stakeSource);
            if (stakeUnit != null && stakeAmount != null && stakeAmount.signum() > 0) {
                recordWagered(CasinoGameCode.WHEEL, stakeUnit, stakeAmount);
                addToMap(roundLost, stakeUnit, stakeAmount);
            }

            boolean examWon = false;
            boolean rewardPositive = false;
            if (rewardType == LotteryRewardType.EXAM_GRADE) {
                examWon = true;
                wheelExamGradesWon++;
                BigDecimal gradeSource = newValue != null ? newValue : rewardValue;
                if (gradeSource != null) {
                    int grade = gradeSource.intValue();
                    if (grade > 0 && (wheelBestExamGrade == null || grade > wheelBestExamGrade)) {
                        wheelBestExamGrade = grade;
                    }
                }
            } else if (rewardType != null) {
                if (allocations != null && !allocations.isEmpty()) {
                    for (LotteryAllocation a : allocations) {
                        if (a == null || Math.abs(a.delta()) <= EPSILON) {
                            continue;
                        }
                        LotteryStakeSource src = a.source() != null ? a.source() : nativeSourceFor(rewardType);
                        String unit = unitOf(src);
                        if (unit == null) {
                            continue;
                        }
                        if (a.delta() > 0) {
                            addToMap(roundWon, unit, BigDecimal.valueOf(a.delta()));
                            rewardPositive = true;
                        } else {
                            BigDecimal absDelta = BigDecimal.valueOf(Math.abs(a.delta()));
                            addToMap(roundLost, unit, absDelta);
                            addToMap(penaltyLost, unit, absDelta);
                        }
                    }
                } else if (appliedDelta != null && appliedDelta.signum() != 0) {
                    if (rewardType == LotteryRewardType.ADD_LAB && appliedDelta.signum() > 0) {
                        addToMap(roundWon, UNIT_LAB, appliedDelta);
                        rewardPositive = true;
                    } else if (rewardType == LotteryRewardType.ADD_CTF && appliedDelta.signum() > 0) {
                        addToMap(roundWon, UNIT_CTF, appliedDelta);
                        rewardPositive = true;
                    } else if (rewardType == LotteryRewardType.ADD_KT && appliedDelta.signum() > 0) {
                        addToMap(roundWon, UNIT_KT, appliedDelta);
                        rewardPositive = true;
                    } else if (rewardType == LotteryRewardType.SUB_LAB && appliedDelta.signum() < 0) {
                        BigDecimal absDelta = appliedDelta.abs();
                        addToMap(roundLost, UNIT_LAB, absDelta);
                        addToMap(penaltyLost, UNIT_LAB, absDelta);
                    } else if (rewardType == LotteryRewardType.SUB_CTF && appliedDelta.signum() < 0) {
                        BigDecimal absDelta = appliedDelta.abs();
                        addToMap(roundLost, UNIT_CTF, absDelta);
                        addToMap(penaltyLost, UNIT_CTF, absDelta);
                    } else if (rewardType == LotteryRewardType.SUB_KT && appliedDelta.signum() < 0) {
                        BigDecimal absDelta = appliedDelta.abs();
                        addToMap(roundLost, UNIT_KT, absDelta);
                        addToMap(penaltyLost, UNIT_KT, absDelta);
                    }
                }
            }

            boolean singleCurrency = stakeUnit != null
                    && roundWon.keySet().stream().allMatch(stakeUnit::equals)
                    && roundLost.keySet().stream().allMatch(stakeUnit::equals);
            Map<String, BigDecimal> highlightWon = new HashMap<>();
            Map<String, BigDecimal> highlightLost = new HashMap<>();
            if (!examWon) {
                if (singleCurrency) {
                    BigDecimal net = roundWon.getOrDefault(stakeUnit, BigDecimal.ZERO)
                            .subtract(roundLost.getOrDefault(stakeUnit, BigDecimal.ZERO));
                    if (net.signum() > 0) {
                        highlightWon.put(stakeUnit, net);
                    } else if (net.signum() < 0) {
                        highlightLost.put(stakeUnit, net.abs());
                    }
                } else if (rewardPositive) {
                    highlightWon.putAll(roundWon);
                    highlightLost.putAll(penaltyLost);
                } else {
                    highlightLost.putAll(roundLost);
                }
            }

            recordRoundOutcome(CasinoGameCode.WHEEL, roundWon, roundLost, highlightWon, highlightLost, at);
            if (examWon || hasAnyMutation(roundWon, roundLost)) {
                scoreChangesCount++;
            }

            if (examWon) {
                g.winsCount++;
            } else if (singleCurrency) {
                BigDecimal net = roundWon.getOrDefault(stakeUnit, BigDecimal.ZERO)
                        .subtract(roundLost.getOrDefault(stakeUnit, BigDecimal.ZERO));
                if (net.signum() > 0) {
                    g.winsCount++;
                } else if (net.signum() < 0) {
                    g.lossesCount++;
                } else {
                    g.pushesCount++;
                }
            } else if (rewardPositive) {
                g.winsCount++;
            } else {
                g.lossesCount++;
            }
        }

        void addBlackjackRound(
                LotteryStakeSource stakeSource,
                BigDecimal stake,
                BigDecimal delta,
                List<LotteryAllocation> transfers,
                BlackjackBoardJson board,
                Instant at
        ) {
            GameAcc g = game(CasinoGameCode.BLACKJACK);
            g.roundsCount++;
            addTimestamp(at);

            if (board != null && board.hands() != null) {
                for (BlackjackHandJson hand : board.hands()) {
                    if (hand != null && hand.multiplier() == 2) {
                        blackjackDoubleDownsCount++;
                    }
                }
            }

            recordWagered(CasinoGameCode.BLACKJACK, unitOf(stakeSource), stake);
            Map<String, BigDecimal> roundWon = new HashMap<>();
            Map<String, BigDecimal> roundLost = new HashMap<>();
            applyAddRound(stakeSource, delta, transfers, roundWon, roundLost);
            recordRoundOutcome(CasinoGameCode.BLACKJACK, roundWon, roundLost, at);
            if (hasAnyMutation(roundWon, roundLost)) {
                scoreChangesCount++;
            }

            classifyByDelta(g, delta);
        }

        void addCrashRound(
                LotteryStakeSource stakeSource,
                BigDecimal stake,
                BigDecimal multiplier,
                String outcome,
                BigDecimal delta,
                List<LotteryAllocation> transfers,
                Instant at
        ) {
            GameAcc g = game(CasinoGameCode.CRASH);
            g.roundsCount++;
            addTimestamp(at);

            if (outcome != null && CRASH_CASHOUT_OUTCOMES.contains(outcome)) {
                crashCashoutsCount++;
                if (multiplier != null) {
                    double m = multiplier.doubleValue();
                    if (maxCrashMultiplier == null || m > maxCrashMultiplier) {
                        maxCrashMultiplier = m;
                    }
                }
            } else if ("CRASH".equals(outcome)) {
                crashCrashesCount++;
            }

            recordWagered(CasinoGameCode.CRASH, unitOf(stakeSource), stake);
            Map<String, BigDecimal> roundWon = new HashMap<>();
            Map<String, BigDecimal> roundLost = new HashMap<>();
            applyAddRound(stakeSource, delta, transfers, roundWon, roundLost);
            recordRoundOutcome(CasinoGameCode.CRASH, roundWon, roundLost, at);
            if (hasAnyMutation(roundWon, roundLost)) {
                scoreChangesCount++;
            }

            classifyByDelta(g, delta);
        }

        void addSlotRound(
                LotteryStakeSource stakeSource,
                BigDecimal stake,
                BigDecimal delta,
                List<LotteryAllocation> transfers,
                SlotDrawJson draw,
                Instant at
        ) {
            GameAcc g = game(CasinoGameCode.SLOTS);
            g.roundsCount++;
            addTimestamp(at);

            if (draw != null) {
                if (draw.multiplier() > slotsMaxMultiplier) {
                    slotsMaxMultiplier = draw.multiplier();
                }
                if (draw.bonus() != null && !draw.bonus().isBlank()) {
                    slotsBonusHitsCount++;
                }
            }

            recordWagered(CasinoGameCode.SLOTS, unitOf(stakeSource), stake);
            Map<String, BigDecimal> roundWon = new HashMap<>();
            Map<String, BigDecimal> roundLost = new HashMap<>();
            applyAddRound(stakeSource, delta, transfers, roundWon, roundLost);
            recordRoundOutcome(CasinoGameCode.SLOTS, roundWon, roundLost, at);
            if (hasAnyMutation(roundWon, roundLost)) {
                scoreChangesCount++;
            }

            classifyByDelta(g, delta);
        }

        void addRouletteSpin(
                LotteryStakeSource stakeSource,
                BigDecimal totalStake,
                String pocket,
                BigDecimal totalDelta,
                List<LotteryAllocation> transfers,
                List<RouletteBetJson> bets,
                Instant at
        ) {
            GameAcc g = game(CasinoGameCode.ROULETTE);
            g.roundsCount++;
            addTimestamp(at);

            if ("0".equals(pocket) || "00".equals(pocket)) {
                rouletteZeroHits++;
            }
            if (bets != null) {
                rouletteTotalBetsPlaced += bets.size();
                for (RouletteBetJson bet : bets) {
                    if (bet != null && bet.won()) {
                        rouletteWonBetsCount++;
                    }
                }
            }

            recordWagered(CasinoGameCode.ROULETTE, unitOf(stakeSource), totalStake);
            Map<String, BigDecimal> roundWon = new HashMap<>();
            Map<String, BigDecimal> roundLost = new HashMap<>();
            applyAddRound(stakeSource, totalDelta, transfers, roundWon, roundLost);
            recordRoundOutcome(CasinoGameCode.ROULETTE, roundWon, roundLost, at);
            if (hasAnyMutation(roundWon, roundLost)) {
                scoreChangesCount++;
            }

            classifyByDelta(g, totalDelta);
        }

        void addDropOpening(
                String title,
                LotteryStakeSource source,
                BigDecimal price,
                DropDto.Prize prize,
                BigDecimal lost,
                BigDecimal gained,
                Integer oldGrade,
                Integer newGrade,
                List<DropAllocationJson> allocations,
                Instant at
        ) {
            GameAcc g = game(CasinoGameCode.DROP);
            g.roundsCount++;
            casesOpened++;
            addTimestamp(at);

            if (title != null && !title.isBlank()) {
                dropCaseCounts.merge(title, 1, Integer::sum);
            }
            if (prize != null) {
                if (prize.maximum()) {
                    dropMaxRewardsWon++;
                }
                if (DROP_RESET_PRIZES.contains(prize)) {
                    dropResetsHit++;
                }
            }
            int prevGrade = oldGrade != null ? oldGrade : 0;
            boolean gradeImproved = newGrade != null && newGrade > prevGrade;
            if (gradeImproved) {
                dropExamGradesWon++;
            }

            Map<String, BigDecimal> roundWon = new HashMap<>();
            Map<String, BigDecimal> roundLost = new HashMap<>();
            String sourceUnit = unitOf(source);
            if (sourceUnit != null && price != null && price.signum() > 0) {
                recordWagered(CasinoGameCode.DROP, sourceUnit, price);
                addToMap(roundLost, sourceUnit, price);
            }

            // Sum allocations only when summary gained/lost columns are zero to avoid double counting
            // (DropService accumulates allocation deltas into gained/lost on each choice).
            BigDecimal allocGained = BigDecimal.ZERO;
            BigDecimal allocLost = BigDecimal.ZERO;
            if (allocations != null) {
                for (DropAllocationJson alloc : allocations) {
                    if (alloc == null || alloc.delta() == null || alloc.delta().signum() == 0) {
                        continue;
                    }
                    if (alloc.delta().signum() > 0) {
                        allocGained = allocGained.add(alloc.delta());
                    } else {
                        allocLost = allocLost.add(alloc.delta().abs());
                    }
                }
            }

            BigDecimal effectiveLost = (lost != null && lost.signum() > 0) ? lost : allocLost;
            BigDecimal effectiveGained = (gained != null && gained.signum() > 0) ? gained : allocGained;
            String prizeUnit = unitOf(dropCategoryFor(prize, source));

            if (effectiveLost.signum() > 0) {
                addToMap(roundLost, prizeUnit, effectiveLost);
            }
            if (effectiveGained.signum() > 0) {
                addToMap(roundWon, prizeUnit, effectiveGained);
            }

            Map<String, BigDecimal> highlightWon = new HashMap<>();
            Map<String, BigDecimal> highlightLost = new HashMap<>();
            if (!gradeImproved) {
                if (effectiveLost.signum() > 0) {
                    highlightWon.putAll(roundWon);
                    highlightLost.putAll(roundLost);
                } else if (effectiveGained.signum() > 0) {
                    if (Objects.equals(prizeUnit, sourceUnit) && price != null) {
                        BigDecimal net = effectiveGained.subtract(price);
                        if (net.signum() > 0) {
                            highlightWon.put(prizeUnit, net);
                        } else if (net.signum() < 0) {
                            highlightLost.put(sourceUnit, net.abs());
                        }
                    } else {
                        highlightWon.putAll(roundWon);
                    }
                } else {
                    highlightLost.putAll(roundLost);
                }
            }

            recordRoundOutcome(CasinoGameCode.DROP, roundWon, roundLost, highlightWon, highlightLost, at);
            if (gradeImproved || hasAnyMutation(roundWon, roundLost)) {
                scoreChangesCount++;
            }

            if (gradeImproved) {
                g.winsCount++;
            } else if (effectiveLost.signum() > 0) {
                g.lossesCount++;
            } else if (effectiveGained.signum() > 0) {
                if (Objects.equals(prizeUnit, sourceUnit) && price != null) {
                    int cmp = effectiveGained.compareTo(price);
                    if (cmp > 0) {
                        g.winsCount++;
                    } else if (cmp < 0) {
                        g.lossesCount++;
                    } else {
                        g.pushesCount++;
                    }
                } else {
                    g.winsCount++;
                }
            } else {
                g.lossesCount++;
            }
        }

        void addPokerEntry(String event, long delta, Instant at) {
            if (event == null) {
                return;
            }
            switch (event) {
                case "HAND" -> {
                    GameAcc g = game(CasinoGameCode.POKER);
                    g.roundsCount++;
                    pokerHandsPlayed++;
                    addTimestamp(at);

                    long abs = Math.abs(delta);
                    if (abs > 0) {
                        recordWagered(CasinoGameCode.POKER, UNIT_POKER_CHIPS, BigDecimal.valueOf(abs));
                    }
                    Map<String, BigDecimal> roundWon = new HashMap<>();
                    Map<String, BigDecimal> roundLost = new HashMap<>();
                    if (delta > 0) {
                        pokerChipsWon += delta;
                        if (delta > pokerBiggestPotWin) {
                            pokerBiggestPotWin = delta;
                        }
                        roundWon.put(UNIT_POKER_CHIPS, BigDecimal.valueOf(delta));
                        g.winsCount++;
                    } else if (delta < 0) {
                        pokerChipsLost += abs;
                        if (abs > pokerBiggestPotLoss) {
                            pokerBiggestPotLoss = abs;
                        }
                        roundLost.put(UNIT_POKER_CHIPS, BigDecimal.valueOf(abs));
                        g.lossesCount++;
                    } else {
                        g.pushesCount++;
                    }
                    recordRoundOutcome(CasinoGameCode.POKER, roundWon, roundLost, at);
                }
                case "DEPOSIT" -> {
                    pokerChipsDeposited += Math.abs(delta);
                    if (delta != 0) {
                        scoreChangesCount++;
                    }
                }
                case "RETURN" -> {
                    pokerChipsReturned += Math.abs(delta);
                    if (delta != 0) {
                        scoreChangesCount++;
                    }
                }
                case "PROFIT" -> {
                    pokerChipsProfitWithdrawn += Math.abs(delta);
                    if (delta != 0) {
                        scoreChangesCount++;
                    }
                }
                default -> {
                    // Ignore unknown/practice poker events.
                }
            }
        }

        private static void classifyByDelta(GameAcc g, BigDecimal delta) {
            if (delta == null || delta.signum() == 0) {
                g.pushesCount++;
            } else if (delta.signum() > 0) {
                g.winsCount++;
            } else {
                g.lossesCount++;
            }
        }

        private Map<String, Object> highlightsFor(CasinoGameCode code) {
            Map<String, Object> map = new LinkedHashMap<>();
            switch (code) {
                case ROULETTE -> {
                    map.put("zeroHits", rouletteZeroHits);
                    map.put("totalBetsPlaced", rouletteTotalBetsPlaced);
                    map.put("wonBetsCount", rouletteWonBetsCount);
                }
                case DROP -> {
                    map.put("favoriteCaseTitle", resolveFavoriteCaseTitle());
                    map.put("examGradesWon", dropExamGradesWon);
                    map.put("maxRewardsWon", dropMaxRewardsWon);
                    map.put("resetsHit", dropResetsHit);
                }
                case POKER -> {
                    map.put("handsPlayed", pokerHandsPlayed);
                    map.put("chipsWon", pokerChipsWon);
                    map.put("chipsLost", pokerChipsLost);
                    map.put("chipsNet", pokerChipsWon - pokerChipsLost);
                    map.put("biggestPotWin", pokerBiggestPotWin);
                    map.put("biggestPotLoss", pokerBiggestPotLoss);
                    map.put("chipsDeposited", pokerChipsDeposited);
                    map.put("chipsReturned", pokerChipsReturned);
                    map.put("chipsProfitWithdrawn", pokerChipsProfitWithdrawn);
                }
                case CRASH -> {
                    map.put("maxMultiplier", maxCrashMultiplier);
                    map.put("crashesCount", crashCrashesCount);
                    map.put("cashoutsCount", crashCashoutsCount);
                }
                case BLACKJACK -> {
                    map.put("doubleDownsCount", blackjackDoubleDownsCount);
                    map.put("pushesCount", game(CasinoGameCode.BLACKJACK).pushesCount);
                }
                case SLOTS -> {
                    map.put("maxMultiplier", slotsMaxMultiplier);
                    map.put("bonusHitsCount", slotsBonusHitsCount);
                }
                case WHEEL -> {
                    map.put("examGradesWon", wheelExamGradesWon);
                    map.put("bestExamGrade", wheelBestExamGrade);
                }
            }
            return map;
        }

        private String resolveFavoriteCaseTitle() {
            return dropCaseCounts.entrySet().stream()
                    .max(Comparator.<Map.Entry<String, Integer>>comparingInt(Map.Entry::getValue)
                            .thenComparing(Map.Entry::getKey, String.CASE_INSENSITIVE_ORDER.reversed()))
                    .map(Map.Entry::getKey)
                    .orElse(null);
        }

        WrappedCasinoDto toDto() {
            List<CasinoGameDetailDto> breakdown = games.values().stream()
                    .filter(g -> g.roundsCount > 0)
                    .sorted(Comparator.comparingInt((GameAcc g) -> g.roundsCount).reversed()
                            .thenComparingInt(g -> g.code.ordinal()))
                    .map(g -> g.toDto(highlightsFor(g.code)))
                    .toList();

            int totalRounds = breakdown.stream().mapToInt(CasinoGameDetailDto::roundsCount).sum();
            int totalWins = breakdown.stream().mapToInt(CasinoGameDetailDto::winsCount).sum();
            int totalLosses = breakdown.stream().mapToInt(CasinoGameDetailDto::lossesCount).sum();
            double overallWinRate = totalRounds > 0 ? round(totalWins * 100.0 / totalRounds, 1) : 0.0;

            FavoriteGame favoriteGame = breakdown.isEmpty()
                    ? null
                    : new FavoriteGame(
                            breakdown.getFirst().code(),
                            breakdown.getFirst().title(),
                            breakdown.getFirst().roundsCount()
                    );

            Map<String, CurrencySummary> byCurrency = new LinkedHashMap<>();
            for (String unit : ALL_UNITS) {
                CurrencyAcc acc = overallCurrencies.get(unit);
                if (acc != null && acc.hasActivity()) {
                    byCurrency.put(unit, acc.toSummary());
                }
            }

            Map<String, CasinoHighlight> biggestWinByCurrency = new LinkedHashMap<>();
            Map<String, CasinoHighlight> biggestLossByCurrency = new LinkedHashMap<>();
            for (String unit : RATING_UNITS) {
                CurrencyAcc acc = overallCurrencies.get(unit);
                if (acc == null) {
                    continue;
                }
                if (acc.biggestWin != null) {
                    biggestWinByCurrency.put(unit, acc.biggestWin);
                }
                if (acc.biggestLoss != null) {
                    biggestLossByCurrency.put(unit, acc.biggestLoss);
                }
            }

            List<Instant> sortedTimestamps = activityTimestamps.stream()
                    .sorted()
                    .toList();

            return new WrappedCasinoDto(
                    totalRounds,
                    totalWins,
                    totalLosses,
                    overallWinRate,
                    favoriteGame,
                    byCurrency,
                    biggestWinByCurrency,
                    biggestLossByCurrency,
                    breakdown,
                    maxCrashMultiplier,
                    casesOpened,
                    dropExamGradesWon + wheelExamGradesWon,
                    scoreChangesCount,
                    sortedTimestamps
            );
        }
    }
}
