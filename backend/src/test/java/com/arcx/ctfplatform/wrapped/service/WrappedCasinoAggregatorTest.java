package com.arcx.ctfplatform.wrapped.service;

import com.arcx.ctfplatform.wrapped.dto.WrappedCasinoDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedCasinoDto.CasinoGameCode;
import com.arcx.ctfplatform.wrapped.dto.WrappedCasinoDto.CasinoGameDetailDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedCasinoDto.CurrencySummary;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.Timestamp;
import java.sql.Types;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class WrappedCasinoAggregatorTest {

    @Mock
    private JdbcClient jdbcClient;

    private ObjectMapper objectMapper;
    private WrappedCasinoAggregator aggregator;

    private final Map<String, List<Map<String, Object>>> tableRows = new HashMap<>();
    private final List<CapturedQuery> capturedQueries = new ArrayList<>();
    private final AtomicInteger queryCount = new AtomicInteger();

    private record CapturedQuery(String sql, Map<String, Object> params, Map<String, Integer> paramTypes) {}

    @BeforeEach
    void setUp() {
        objectMapper = JsonMapper.builder().findAndAddModules().build();
        aggregator = new WrappedCasinoAggregator(jdbcClient, objectMapper);
        tableRows.clear();
        capturedQueries.clear();
        queryCount.set(0);

        lenient().when(jdbcClient.sql(anyString())).thenAnswer(invocation -> {
            String sql = invocation.getArgument(0);
            queryCount.incrementAndGet();
            Map<String, Object> params = new HashMap<>();
            Map<String, Integer> paramTypes = new HashMap<>();
            CapturedQuery query = new CapturedQuery(sql, params, paramTypes);
            capturedQueries.add(query);

            JdbcClient.StatementSpec spec = mock(JdbcClient.StatementSpec.class);
            lenient().when(spec.param(anyString(), any())).thenAnswer(inv -> {
                params.put(inv.getArgument(0), inv.getArgument(1));
                return spec;
            });
            lenient().when(spec.param(anyString(), any(), anyInt())).thenAnswer(inv -> {
                params.put(inv.getArgument(0), inv.getArgument(1));
                paramTypes.put(inv.getArgument(0), inv.getArgument(2));
                return spec;
            });
            lenient().when(spec.query(any(RowMapper.class))).thenAnswer(inv -> {
                @SuppressWarnings("unchecked")
                RowMapper<Object> mapper = inv.getArgument(0);
                List<Map<String, Object>> rows = rowsForSql(sql, params);
                List<Object> mapped = new ArrayList<>(rows.size());
                for (int i = 0; i < rows.size(); i++) {
                    mapped.add(mapper.mapRow(mockResultSet(rows.get(i)), i));
                }
                @SuppressWarnings("unchecked")
                JdbcClient.MappedQuerySpec<Object> mappedSpec = mock(JdbcClient.MappedQuerySpec.class);
                lenient().when(mappedSpec.list()).thenReturn(mapped);
                return mappedSpec;
            });
            return spec;
        });
    }

    @Test
    void aggregatesAllSevenGamesWithExactPerCurrencyTotalsAndGameHighlights() {
        UUID studentId = UUID.randomUUID();
        Instant t1 = Instant.parse("2026-10-01T10:00:00Z");
        Instant t2 = Instant.parse("2026-10-02T10:00:00Z");
        Instant t3 = Instant.parse("2026-10-03T10:00:00Z");
        Instant t4 = Instant.parse("2026-10-04T10:00:00Z");
        Instant t5 = Instant.parse("2026-10-05T10:00:00Z");
        Instant t6 = Instant.parse("2026-10-06T10:00:00Z");
        Instant t7 = Instant.parse("2026-10-07T10:00:00Z");
        Instant t8 = Instant.parse("2026-10-08T10:00:00Z");
        Instant t9 = Instant.parse("2026-10-09T10:00:00Z");
        Instant t10 = Instant.parse("2026-10-10T10:00:00Z");
        Instant t11 = Instant.parse("2026-10-11T10:00:00Z");
        Instant t12 = Instant.parse("2026-10-12T10:00:00Z");
        Instant t13 = Instant.parse("2026-10-13T10:00:00Z");
        Instant t14 = Instant.parse("2026-10-14T10:00:00Z");
        Instant t15 = Instant.parse("2026-10-15T10:00:00Z");
        Instant t16 = Instant.parse("2026-10-16T10:00:00Z");
        Instant t17 = Instant.parse("2026-10-17T10:00:00Z");

        // ROULETTE: 2 spins (1 hit pocket '0' loss, 1 win with overflow transfer to CTF)
        tableRows.put("roulette_spins", List.of(
                row(
                        "student_id", studentId,
                        "stake_source", "CTF",
                        "total_stake", bd("20.00"),
                        "pocket", "0",
                        "total_delta", bd("-20.00"),
                        "transfers", "[]",
                        "bets", "[{\"type\":\"RED\",\"stake\":10,\"won\":false,\"delta\":-10},{\"type\":\"EVEN\",\"stake\":10,\"won\":false,\"delta\":-10}]",
                        "created_at", ts(t1)
                ),
                row(
                        "student_id", studentId,
                        "stake_source", "LAB",
                        "total_stake", bd("2.00"),
                        "pocket", "00",
                        "total_delta", bd("15.00"),
                        "transfers", "[{\"source\":\"CTF\",\"slot\":null,\"delta\":10.0,\"previousValue\":0,\"newValue\":10}]",
                        "bets", "[{\"type\":\"STRAIGHT\",\"pocket\":\"00\",\"stake\":2,\"won\":true,\"delta\":70}]",
                        "created_at", ts(t2)
                )
        ));

        // DROP: 4 non-pending openings + 1 pending opening that must be ignored
        tableRows.put("ctf_drop_openings", List.of(
                // Paid in LAB (6.0), won ADD_CTF (20.0)
                row(
                        "student_id", studentId,
                        "opened_at", ts(t3),
                        "title", "Осенний кейс",
                        "source", "LAB",
                        "price", bd("6.00"),
                        "prize", "ADD_CTF",
                        "pending", false,
                        "lost", bd("0.00"),
                        "gained", bd("20.00"),
                        "old_grade", 3,
                        "new_grade", 3,
                        "allocations", "[]"
                ),
                // Paid in CTF (10.0), hit LAB_ONE extra lost=4.0 in LAB
                row(
                        "student_id", studentId,
                        "opened_at", ts(t4),
                        "title", "Осенний кейс",
                        "source", "CTF",
                        "price", bd("10.00"),
                        "prize", "LAB_ONE",
                        "pending", false,
                        "lost", bd("4.00"),
                        "gained", bd("0.00"),
                        "old_grade", null,
                        "new_grade", null,
                        "allocations", "[]"
                ),
                // Paid in KT (5.0), hit BOTH_ALL extra lost=7.0 attributed to source (KT)
                row(
                        "student_id", studentId,
                        "opened_at", ts(t5),
                        "title", "Хардкор кейс",
                        "source", "KT",
                        "price", bd("5.00"),
                        "prize", "BOTH_ALL",
                        "pending", false,
                        "lost", bd("7.00"),
                        "gained", bd("0.00"),
                        "old_grade", null,
                        "new_grade", null,
                        "allocations", "[]"
                ),
                // Paid in CTF (15.0), won LAB_MAX gained=8.0 in LAB
                row(
                        "student_id", studentId,
                        "opened_at", ts(t6),
                        "title", "Экзамен кейс",
                        "source", "CTF",
                        "price", bd("15.00"),
                        "prize", "LAB_MAX",
                        "pending", false,
                        "lost", bd("0.00"),
                        "gained", bd("8.00"),
                        "old_grade", null,
                        "new_grade", null,
                        "allocations", "[]"
                ),
                // Paid in CTF (30.0), won EXAM_5 (old=3 -> new=5)
                row(
                        "student_id", studentId,
                        "opened_at", ts(t7),
                        "title", "Экзамен кейс",
                        "source", "CTF",
                        "price", bd("30.00"),
                        "prize", "EXAM_5",
                        "pending", false,
                        "lost", bd("0.00"),
                        "gained", bd("0.00"),
                        "old_grade", 3,
                        "new_grade", 5,
                        "allocations", "[]"
                ),
                // Pending opening must be ignored completely (also via SQL filter, double-checked in mapper)
                row(
                        "student_id", studentId,
                        "opened_at", ts(t8),
                        "title", "Игнорируемый кейс",
                        "source", "CTF",
                        "price", bd("999.00"),
                        "prize", "ADD_CTF",
                        "pending", true,
                        "lost", bd("0.00"),
                        "gained", bd("500.00"),
                        "old_grade", 3,
                        "new_grade", 5,
                        "allocations", "[]"
                )
        ));

        // POKER: 2 HAND entries + DEPOSIT/RETURN/PROFIT exchanges (POKER_CHIPS never mixed with CTF/LAB/KT)
        tableRows.put("poker_ledger", List.of(
                row("student_id", studentId, "created_at", ts(t8), "event", "DEPOSIT", "delta", 500L),
                row("student_id", studentId, "created_at", ts(t9), "event", "HAND", "delta", 250L),
                row("student_id", studentId, "created_at", ts(t10), "event", "HAND", "delta", -100L),
                row("student_id", studentId, "created_at", ts(t11), "event", "RETURN", "delta", -300L),
                row("student_id", studentId, "created_at", ts(t12), "event", "PROFIT", "delta", -250L)
        ));

        // CRASH: MANUAL (2.5x), AUTO (4.2x), CRASH (9.9x must be ignored for maxMultiplier), CAP (3.0x)
        tableRows.put("crash_rounds", List.of(
                row(
                        "student_id", studentId,
                        "stake_source", "CTF",
                        "stake", bd("10.00"),
                        "finished_at", ts(t12),
                        "multiplier", bd("2.50"),
                        "outcome", "MANUAL",
                        "delta", bd("15.00"),
                        "transfers", "[]"
                ),
                row(
                        "student_id", studentId,
                        "stake_source", "KT",
                        "stake", bd("2.00"),
                        "finished_at", ts(t13),
                        "multiplier", bd("4.20"),
                        "outcome", "AUTO",
                        "delta", bd("6.40"),
                        "transfers", "[]"
                ),
                row(
                        "student_id", studentId,
                        "stake_source", "CTF",
                        "stake", bd("10.00"),
                        "finished_at", ts(t14),
                        "multiplier", bd("9.90"),
                        "outcome", "CRASH",
                        "delta", bd("-10.00"),
                        "transfers", "[]"
                )
        ));

        // BLACKJACK: 2 rounds (1 double-down win with multiplier==2, 1 push delta==0)
        tableRows.put("blackjack_rounds", List.of(
                row(
                        "student_id", studentId,
                        "stake_source", "LAB",
                        "stake", bd("3.00"),
                        "board", "{\"hands\":[{\"cards\":[1,2,3],\"multiplier\":2}]}",
                        "finished_at", ts(t14),
                        "delta", bd("6.00"),
                        "transfers", "[]"
                ),
                row(
                        "student_id", studentId,
                        "stake_source", "LAB",
                        "stake", bd("4.00"),
                        "board", "{\"hands\":[{\"cards\":[10,20],\"multiplier\":1}]}",
                        "finished_at", ts(t15),
                        "delta", bd("0.00"),
                        "transfers", "[]"
                )
        ));

        // SLOTS: 2 rounds (1 bonus hit 100x, 1 loss 0x)
        tableRows.put("slot_rounds", List.of(
                row(
                        "student_id", studentId,
                        "stake_source", "CTF",
                        "stake", bd("1.00"),
                        "finished_at", ts(t15),
                        "draw", "{\"multiplier\":100,\"bonus\":\"SEVENS\"}",
                        "delta", bd("99.00"),
                        "transfers", "[]"
                ),
                row(
                        "student_id", studentId,
                        "stake_source", "CTF",
                        "stake", bd("5.00"),
                        "finished_at", ts(t16),
                        "draw", "{\"multiplier\":0,\"bonus\":null}",
                        "delta", bd("-5.00"),
                        "transfers", "[]"
                )
        ));

        // WHEEL: 3 spins (allocations ADD_CTF, applied_delta SUB_LAB, EXAM_GRADE 4)
        tableRows.put("lottery_spins", List.of(
                row(
                        "student_id", studentId,
                        "stake_source", "CTF",
                        "stake_amount", bd("10.00"),
                        "reward_type", "ADD_CTF",
                        "reward_value", bd("25.00"),
                        "applied_delta", bd("25.00"),
                        "new_value", null,
                        "allocations", "[{\"source\":\"CTF\",\"slot\":null,\"delta\":25.0,\"previousValue\":0,\"newValue\":25}]",
                        "created_at", ts(t16)
                ),
                row(
                        "student_id", studentId,
                        "stake_source", "KT",
                        "stake_amount", bd("2.00"),
                        "reward_type", "SUB_LAB",
                        "reward_value", bd("3.00"),
                        "applied_delta", bd("-3.00"),
                        "new_value", null,
                        "allocations", "[]",
                        "created_at", ts(t17)
                ),
                row(
                        "student_id", studentId,
                        "stake_source", "LAB",
                        "stake_amount", bd("1.00"),
                        "reward_type", "EXAM_GRADE",
                        "reward_value", bd("4.00"),
                        "applied_delta", null,
                        "new_value", bd("4.00"),
                        "allocations", "[]",
                        "created_at", ts(t17)
                )
        ));

        WrappedCasinoDto result = aggregator.aggregateForStudent(studentId, null, null);

        assertThat(queryCount.get()).isEqualTo(7);
        assertThat(result.casesOpened()).isEqualTo(5);
        assertThat(result.examGradesWon()).isEqualTo(2); // 1 from DROP + 1 from WHEEL
        assertThat(result.maxCrashMultiplier()).isEqualTo(4.2);

        // Total rounds: ROULETTE(2) + DROP(5) + POKER(2) + CRASH(3) + BLACKJACK(2) + SLOTS(2) + WHEEL(3) = 19
        assertThat(result.totalRounds()).isEqualTo(19);
        assertThat(result.favoriteGame()).isNotNull();
        assertThat(result.favoriteGame().code()).isEqualTo(CasinoGameCode.DROP);
        assertThat(result.favoriteGame().rounds()).isEqualTo(5);
        assertThat(result.gamesBreakdown()).hasSize(7);
        assertThat(result.gamesBreakdown()).allSatisfy(g -> assertThat(g.quote()).isEmpty());

        // Per-currency totals:
        // CTF:
        //   ROULETTE: wagered=20, won=10 (overflow transfer), lost=20
        //   DROP: wagered=10+15+30=55, won=20 (ADD_CTF), lost=10+15+30=55
        //   CRASH: wagered=10+10=20, won=15, lost=10
        //   SLOTS: wagered=1+5=6, won=99, lost=5
        //   WHEEL: wagered=10, won=25, lost=10
        //   Total CTF: wagered=111, won=169, lost=100, net=69
        CurrencySummary ctf = result.byCurrency().get("CTF");
        assertThat(ctf.wagered()).isCloseTo(111.0, within(0.001));
        assertThat(ctf.won()).isCloseTo(169.0, within(0.001));
        assertThat(ctf.lost()).isCloseTo(100.0, within(0.001));
        assertThat(ctf.net()).isCloseTo(69.0, within(0.001));

        // LAB:
        //   ROULETTE: wagered=2, won=5 (15 total_delta - 10 CTF transfer), lost=0
        //   DROP: wagered=6, won=8 (LAB_MAX), lost=6 (price) + 4 (LAB_ONE) = 10
        //   BLACKJACK: wagered=3+4=7, won=6, lost=0
        //   WHEEL: wagered=1, won=0, lost=3 (SUB_LAB) + 1 (stake) = 4
        //   Total LAB: wagered=16, won=19, lost=14, net=5
        CurrencySummary lab = result.byCurrency().get("LAB");
        assertThat(lab.wagered()).isCloseTo(16.0, within(0.001));
        assertThat(lab.won()).isCloseTo(19.0, within(0.001));
        assertThat(lab.lost()).isCloseTo(14.0, within(0.001));
        assertThat(lab.net()).isCloseTo(5.0, within(0.001));

        // KT:
        //   DROP: wagered=5, won=0, lost=5 (price) + 7 (BOTH_ALL) = 12
        //   CRASH: wagered=2, won=6.4, lost=0
        //   WHEEL: wagered=2, won=0, lost=2
        //   Total KT: wagered=9, won=6.4, lost=14, net=-7.6
        CurrencySummary kt = result.byCurrency().get("KT");
        assertThat(kt.wagered()).isCloseTo(9.0, within(0.001));
        assertThat(kt.won()).isCloseTo(6.4, within(0.001));
        assertThat(kt.lost()).isCloseTo(14.0, within(0.001));
        assertThat(kt.net()).isCloseTo(-7.6, within(0.001));

        // POKER_CHIPS kept strictly isolated
        CurrencySummary pokerChips = result.byCurrency().get("POKER_CHIPS");
        assertThat(pokerChips.wagered()).isCloseTo(350.0, within(0.001));
        assertThat(pokerChips.won()).isCloseTo(250.0, within(0.001));
        assertThat(pokerChips.lost()).isCloseTo(100.0, within(0.001));
        assertThat(pokerChips.net()).isCloseTo(150.0, within(0.001));

        // scoreChangesCount: non-zero rating-point mutations excluding POKER_CHIPS HAND deltas
        // ROULETTE(2) + DROP(5) + POKER exchanges(DEPOSIT+RETURN+PROFIT=3) + CRASH(3) + BLACKJACK(1, push excluded) + SLOTS(2) + WHEEL(3) = 19
        assertThat(result.scoreChangesCount()).isEqualTo(19);

        // Verify game-specific highlights
        CasinoGameDetailDto roulette = findGame(result, CasinoGameCode.ROULETTE);
        assertThat(roulette.highlights().get("zeroHits")).isEqualTo(2);
        assertThat(roulette.highlights().get("totalBetsPlaced")).isEqualTo(3);
        assertThat(roulette.highlights().get("wonBetsCount")).isEqualTo(1);

        CasinoGameDetailDto drop = findGame(result, CasinoGameCode.DROP);
        assertThat(drop.highlights().get("favoriteCaseTitle")).isEqualTo("Осенний кейс");
        assertThat(drop.highlights().get("examGradesWon")).isEqualTo(1);
        assertThat(drop.highlights().get("maxRewardsWon")).isEqualTo(1);
        assertThat(drop.highlights().get("resetsHit")).isEqualTo(2);

        CasinoGameDetailDto poker = findGame(result, CasinoGameCode.POKER);
        assertThat(poker.byCurrency().keySet()).containsExactly("POKER_CHIPS");
        assertThat(poker.highlights().get("handsPlayed")).isEqualTo(2L);
        assertThat(poker.highlights().get("chipsWon")).isEqualTo(250L);
        assertThat(poker.highlights().get("chipsLost")).isEqualTo(100L);
        assertThat(poker.highlights().get("chipsNet")).isEqualTo(150L);
        assertThat(poker.highlights().get("biggestPotWin")).isEqualTo(250L);
        assertThat(poker.highlights().get("biggestPotLoss")).isEqualTo(100L);
        assertThat(poker.highlights().get("chipsDeposited")).isEqualTo(500L);
        assertThat(poker.highlights().get("chipsReturned")).isEqualTo(300L);
        assertThat(poker.highlights().get("chipsProfitWithdrawn")).isEqualTo(250L);

        CasinoGameDetailDto crash = findGame(result, CasinoGameCode.CRASH);
        assertThat(crash.highlights().get("maxMultiplier")).isEqualTo(4.2);
        assertThat(crash.highlights().get("crashesCount")).isEqualTo(1);
        assertThat(crash.highlights().get("cashoutsCount")).isEqualTo(2);

        CasinoGameDetailDto blackjack = findGame(result, CasinoGameCode.BLACKJACK);
        assertThat(blackjack.highlights().get("doubleDownsCount")).isEqualTo(1);
        assertThat(blackjack.highlights().get("pushesCount")).isEqualTo(1);
        assertThat(blackjack.pushesCount()).isEqualTo(1);

        CasinoGameDetailDto slots = findGame(result, CasinoGameCode.SLOTS);
        assertThat(slots.highlights().get("maxMultiplier")).isEqualTo(100);
        assertThat(slots.highlights().get("bonusHitsCount")).isEqualTo(1);

        CasinoGameDetailDto wheel = findGame(result, CasinoGameCode.WHEEL);
        assertThat(wheel.highlights().get("examGradesWon")).isEqualTo(1);
        assertThat(wheel.highlights().get("bestExamGrade")).isEqualTo(4);

        // Biggest loss highlights must not be polluted by winning DROP / WHEEL ticket prices
        assertThat(result.biggestLossByCurrency().get("CTF").gameCode()).isEqualTo("ROULETTE");
        assertThat(result.biggestLossByCurrency().get("CTF").amount()).isCloseTo(20.0, within(0.001));
        assertThat(result.biggestLossByCurrency().get("LAB").gameCode()).isEqualTo("DROP");
        assertThat(result.biggestLossByCurrency().get("LAB").amount()).isCloseTo(4.0, within(0.001));
        assertThat(result.biggestLossByCurrency().get("KT").gameCode()).isEqualTo("DROP");
        assertThat(result.biggestLossByCurrency().get("KT").amount()).isCloseTo(12.0, within(0.001));

        assertThat(drop.byCurrency().get("CTF").biggestLoss().amount()).isCloseTo(10.0, within(0.001));
        assertThat(drop.byCurrency().get("LAB").biggestLoss().amount()).isCloseTo(4.0, within(0.001));
        assertThat(wheel.byCurrency().get("CTF").biggestWin().amount()).isCloseTo(15.0, within(0.001));
        assertThat(wheel.byCurrency().get("CTF").biggestLoss()).isNull();
        assertThat(wheel.byCurrency().get("LAB").biggestLoss().amount()).isCloseTo(3.0, within(0.001));

        assertThat(result.activityTimestamps()).hasSize(19);
    }

    @Test
    void excludesWinningDropAndWheelTicketPricesFromLossHighlights() {
        UUID studentId = UUID.randomUUID();
        Instant t1 = Instant.parse("2026-10-02T10:00:00Z");
        Instant t2 = Instant.parse("2026-10-03T10:00:00Z");
        Instant t3 = Instant.parse("2026-10-04T10:00:00Z");

        tableRows.put("roulette_spins", List.of(
                row(
                        "student_id", studentId,
                        "stake_source", "CTF",
                        "total_stake", bd("10.00"),
                        "pocket", "0",
                        "total_delta", bd("-10.00"),
                        "transfers", "[]",
                        "bets", "[]",
                        "created_at", ts(t1)
                )
        ));
        tableRows.put("blackjack_rounds", List.of(
                row(
                        "student_id", studentId,
                        "stake_source", "LAB",
                        "stake", bd("2.00"),
                        "board", "{\"hands\":[{\"cards\":[1,2],\"multiplier\":1}]}",
                        "finished_at", ts(t1),
                        "delta", bd("-2.00"),
                        "transfers", "[]"
                )
        ));
        tableRows.put("ctf_drop_openings", List.of(
                row(
                        "student_id", studentId,
                        "opened_at", ts(t2),
                        "title", "Экзамен кейс",
                        "source", "CTF",
                        "price", bd("30.00"),
                        "prize", "EXAM_5",
                        "pending", false,
                        "lost", bd("0.00"),
                        "gained", bd("0.00"),
                        "old_grade", 3,
                        "new_grade", 5,
                        "allocations", "[]"
                ),
                row(
                        "student_id", studentId,
                        "opened_at", ts(t2),
                        "title", "CTF кейс",
                        "source", "CTF",
                        "price", bd("20.00"),
                        "prize", "ADD_CTF",
                        "pending", false,
                        "lost", bd("0.00"),
                        "gained", bd("50.00"),
                        "old_grade", null,
                        "new_grade", null,
                        "allocations", "[]"
                ),
                row(
                        "student_id", studentId,
                        "opened_at", ts(t2),
                        "title", "Кросс кейс",
                        "source", "LAB",
                        "price", bd("12.00"),
                        "prize", "ADD_CTF",
                        "pending", false,
                        "lost", bd("0.00"),
                        "gained", bd("25.00"),
                        "old_grade", null,
                        "new_grade", null,
                        "allocations", "[]"
                )
        ));
        tableRows.put("lottery_spins", List.of(
                row(
                        "student_id", studentId,
                        "stake_source", "CTF",
                        "stake_amount", bd("18.00"),
                        "reward_type", "ADD_CTF",
                        "reward_value", bd("40.00"),
                        "applied_delta", bd("40.00"),
                        "new_value", null,
                        "allocations", "[]",
                        "created_at", ts(t3)
                ),
                row(
                        "student_id", studentId,
                        "stake_source", "CTF",
                        "stake_amount", bd("25.00"),
                        "reward_type", "EXAM_GRADE",
                        "reward_value", bd("5.00"),
                        "applied_delta", null,
                        "new_value", bd("5.00"),
                        "allocations", "[]",
                        "created_at", ts(t3)
                )
        ));

        WrappedCasinoDto result = aggregator.aggregateForStudent(studentId, null, null);

        // Accounting totals remain unchanged (ticket price/stake still counted in wagered/lost)
        assertThat(result.byCurrency().get("CTF").wagered()).isCloseTo(103.0, within(0.001));
        assertThat(result.byCurrency().get("CTF").won()).isCloseTo(115.0, within(0.001));
        assertThat(result.byCurrency().get("CTF").lost()).isCloseTo(103.0, within(0.001));
        assertThat(result.byCurrency().get("CTF").net()).isCloseTo(12.0, within(0.001));

        // Genuine losses are preserved without being overwritten by winning DROP/WHEEL ticket prices
        assertThat(result.biggestLossByCurrency().get("CTF").gameCode()).isEqualTo("ROULETTE");
        assertThat(result.biggestLossByCurrency().get("CTF").amount()).isCloseTo(10.0, within(0.001));
        assertThat(result.biggestLossByCurrency().get("LAB").gameCode()).isEqualTo("BLACKJACK");
        assertThat(result.biggestLossByCurrency().get("LAB").amount()).isCloseTo(2.0, within(0.001));

        CasinoGameDetailDto drop = findGame(result, CasinoGameCode.DROP);
        assertThat(drop.byCurrency().get("CTF").biggestLoss()).isNull();
        assertThat(drop.byCurrency().get("LAB").biggestLoss()).isNull();
        assertThat(drop.byCurrency().get("CTF").biggestWin().amount()).isCloseTo(30.0, within(0.001));

        CasinoGameDetailDto wheel = findGame(result, CasinoGameCode.WHEEL);
        assertThat(wheel.byCurrency().get("CTF").biggestLoss()).isNull();
        assertThat(wheel.byCurrency().get("CTF").biggestWin().amount()).isCloseTo(22.0, within(0.001));
    }

    @Test
    void returnsEmptyZeroedSummaryWhenStudentHasNoGames() {
        UUID studentId = UUID.randomUUID();
        WrappedCasinoDto result = aggregator.aggregateForStudent(studentId, null, null);

        assertThat(result.totalRounds()).isZero();
        assertThat(result.totalWins()).isZero();
        assertThat(result.totalLosses()).isZero();
        assertThat(result.overallWinRatePercent()).isZero();
        assertThat(result.favoriteGame()).isNull();
        assertThat(result.byCurrency()).isEmpty();
        assertThat(result.biggestWinByCurrency()).isEmpty();
        assertThat(result.biggestLossByCurrency()).isEmpty();
        assertThat(result.gamesBreakdown()).isEmpty();
        assertThat(result.maxCrashMultiplier()).isNull();
        assertThat(result.casesOpened()).isZero();
        assertThat(result.examGradesWon()).isZero();
        assertThat(result.scoreChangesCount()).isZero();
        assertThat(result.activityTimestamps()).isEmpty();

        assertThat(aggregator.aggregateForStudents(List.of(), null, null)).isEmpty();
    }

    @Test
    void respectsPeriodFromAndPeriodToBoundaries() {
        UUID studentId = UUID.randomUUID();
        Instant from = Instant.parse("2026-10-01T00:00:00Z");
        Instant to = Instant.parse("2026-10-31T23:59:59Z");

        tableRows.put("roulette_spins", List.of(
                row(
                        "student_id", studentId,
                        "stake_source", "CTF",
                        "total_stake", bd("10.00"),
                        "pocket", "7",
                        "total_delta", bd("10.00"),
                        "transfers", "[]",
                        "bets", "[]",
                        "created_at", ts(Instant.parse("2026-09-30T23:59:59Z"))
                ),
                row(
                        "student_id", studentId,
                        "stake_source", "CTF",
                        "total_stake", bd("15.00"),
                        "pocket", "14",
                        "total_delta", bd("15.00"),
                        "transfers", "[]",
                        "bets", "[]",
                        "created_at", ts(Instant.parse("2026-10-15T12:00:00Z"))
                ),
                row(
                        "student_id", studentId,
                        "stake_source", "CTF",
                        "total_stake", bd("25.00"),
                        "pocket", "21",
                        "total_delta", bd("-25.00"),
                        "transfers", "[]",
                        "bets", "[]",
                        "created_at", ts(Instant.parse("2026-11-01T00:00:00Z"))
                )
        ));

        WrappedCasinoDto result = aggregator.aggregateForStudent(studentId, from, to);

        assertThat(capturedQueries).hasSize(7);
        assertThat(capturedQueries).allSatisfy(q -> {
            assertThat(q.sql()).contains(">= :from").contains("<= :to");
            assertThat(q.params().get("from")).isEqualTo(OffsetDateTime.ofInstant(from, ZoneOffset.UTC));
            assertThat(q.paramTypes().get("from")).isEqualTo(Types.TIMESTAMP_WITH_TIMEZONE);
            assertThat(q.params().get("to")).isEqualTo(OffsetDateTime.ofInstant(to, ZoneOffset.UTC));
            assertThat(q.paramTypes().get("to")).isEqualTo(Types.TIMESTAMP_WITH_TIMEZONE);
        });
        assertThat(result.totalRounds()).isEqualTo(1);
        assertThat(result.byCurrency().get("CTF").wagered()).isCloseTo(15.0, within(0.001));
    }

    @Test
    void aggregatesMultipleStudentsInSevenQueriesAndHandlesEdgeCases() {
        UUID studentA = UUID.randomUUID();
        UUID studentB = UUID.randomUUID();
        Instant t1 = Instant.parse("2026-10-10T10:00:00Z");

        tableRows.put("ctf_drop_openings", List.of(
                // Allocations match gained -> must not double count gained
                row(
                        "student_id", studentA,
                        "opened_at", ts(t1),
                        "title", "Лаб кейс",
                        "source", "LAB",
                        "price", bd("2.00"),
                        "prize", "ADD_LAB",
                        "pending", false,
                        "lost", bd("0.00"),
                        "gained", bd("5.00"),
                        "old_grade", null,
                        "new_grade", null,
                        "allocations", "[{\"slot\":1,\"delta\":5.0}]"
                ),
                // Only allocations populated -> credit from allocations
                row(
                        "student_id", studentA,
                        "opened_at", ts(t1),
                        "title", "Лаб кейс",
                        "source", "CTF",
                        "price", bd("5.00"),
                        "prize", "LAB_ALL",
                        "pending", false,
                        "lost", bd("9.00"),
                        "gained", bd("0.00"),
                        "old_grade", null,
                        "new_grade", null,
                        "allocations", "[]"
                ),
                row(
                        "student_id", studentB,
                        "opened_at", ts(t1),
                        "title", "КТ кейс",
                        "source", "CTF",
                        "price", bd("4.00"),
                        "prize", "ADD_KT",
                        "pending", false,
                        "lost", bd("0.00"),
                        "gained", bd("0.00"),
                        "old_grade", null,
                        "new_grade", null,
                        "allocations", "[{\"slot\":1,\"delta\":3.5}]"
                )
        ));
        tableRows.put("crash_rounds", List.of(
                row(
                        "student_id", studentB,
                        "stake_source", "CTF",
                        "stake", bd("5.00"),
                        "finished_at", ts(t1),
                        "multiplier", bd("10.00"),
                        "outcome", "CAP",
                        "delta", bd("45.00"),
                        "transfers", "[]"
                )
        ));
        tableRows.put("lottery_spins", List.of(
                // EXAM_GRADE with null new_value falls back to reward_value
                row(
                        "student_id", studentB,
                        "stake_source", "CTF",
                        "stake_amount", bd("5.00"),
                        "reward_type", "EXAM_GRADE",
                        "reward_value", bd("5.00"),
                        "applied_delta", null,
                        "new_value", null,
                        "allocations", "[]",
                        "created_at", ts(t1)
                )
        ));
        tableRows.put("poker_ledger", List.of(
                row("student_id", studentA, "created_at", ts(t1), "event", "HAND", "delta", 0L),
                row("student_id", studentA, "created_at", ts(t1), "event", "PRACTICE", "delta", 9999L)
        ));

        Map<UUID, WrappedCasinoDto> byStudent = aggregator.aggregateForStudents(List.of(studentA, studentB), null, null);

        assertThat(queryCount.get()).isEqualTo(7);
        assertThat(capturedQueries)
                .filteredOn(q -> q.sql().contains("FROM ctf_drop_openings"))
                .singleElement()
                .satisfies(q -> assertThat(q.sql()).contains("pending = false"));
        assertThat(capturedQueries)
                .filteredOn(q -> q.sql().contains("FROM poker_ledger"))
                .singleElement()
                .satisfies(q -> assertThat(q.sql()).contains("event IN ('HAND', 'DEPOSIT', 'RETURN', 'PROFIT')"));
        assertThat(byStudent).containsKeys(studentA, studentB);

        WrappedCasinoDto dtoA = byStudent.get(studentA);
        // LAB: wagered=2, won=5 (no double count), lost=2 (price) + 9 (LAB_ALL) = 11
        assertThat(dtoA.byCurrency().get("LAB").wagered()).isCloseTo(2.0, within(0.001));
        assertThat(dtoA.byCurrency().get("LAB").won()).isCloseTo(5.0, within(0.001));
        assertThat(dtoA.byCurrency().get("LAB").lost()).isCloseTo(11.0, within(0.001));
        assertThat(findGame(dtoA, CasinoGameCode.POKER).pushesCount()).isEqualTo(1);
        assertThat(findGame(dtoA, CasinoGameCode.POKER).roundsCount()).isEqualTo(1); // PRACTICE ignored

        WrappedCasinoDto dtoB = byStudent.get(studentB);
        assertThat(dtoB.byCurrency().get("KT").won()).isCloseTo(3.5, within(0.001));
        assertThat(dtoB.maxCrashMultiplier()).isEqualTo(10.0);
        assertThat(findGame(dtoB, CasinoGameCode.WHEEL).highlights().get("bestExamGrade")).isEqualTo(5);
        assertThat(dtoB.examGradesWon()).isEqualTo(1);
    }

    @Test
    void keepsBiggestWinAndLossSeparatedByCurrencyAndExcludesPokerChipsFromRatingHighlights() {
        UUID studentId = UUID.randomUUID();
        Instant t1 = Instant.parse("2026-10-05T12:00:00Z");
        Instant t2 = Instant.parse("2026-10-06T12:00:00Z");

        tableRows.put("poker_ledger", List.of(
                row("student_id", studentId, "created_at", ts(t1), "event", "HAND", "delta", 50000L),
                row("student_id", studentId, "created_at", ts(t2), "event", "HAND", "delta", -30000L)
        ));
        tableRows.put("slot_rounds", List.of(
                row(
                        "student_id", studentId,
                        "stake_source", "CTF",
                        "stake", bd("5.00"),
                        "finished_at", ts(t1),
                        "draw", "{\"multiplier\":10,\"bonus\":null}",
                        "delta", bd("45.00"),
                        "transfers", "[]"
                ),
                row(
                        "student_id", studentId,
                        "stake_source", "LAB",
                        "stake", bd("3.00"),
                        "finished_at", ts(t2),
                        "draw", "{\"multiplier\":0,\"bonus\":null}",
                        "delta", bd("-3.00"),
                        "transfers", "[]"
                )
        ));
        tableRows.put("crash_rounds", List.of(
                row(
                        "student_id", studentId,
                        "stake_source", "KT",
                        "stake", bd("4.00"),
                        "finished_at", ts(t1),
                        "multiplier", bd("2.00"),
                        "outcome", "MANUAL",
                        "delta", bd("4.00"),
                        "transfers", "[]"
                )
        ));

        WrappedCasinoDto result = aggregator.aggregateForStudent(studentId, null, null);

        assertThat(result.biggestWinByCurrency().keySet()).containsExactlyInAnyOrder("CTF", "KT");
        assertThat(result.biggestWinByCurrency()).doesNotContainKey("POKER_CHIPS");
        assertThat(result.biggestWinByCurrency().get("CTF").amount()).isCloseTo(45.0, within(0.001));
        assertThat(result.biggestWinByCurrency().get("KT").amount()).isCloseTo(4.0, within(0.001));

        assertThat(result.biggestLossByCurrency().keySet()).containsExactly("LAB");
        assertThat(result.biggestLossByCurrency()).doesNotContainKey("POKER_CHIPS");
        assertThat(result.biggestLossByCurrency().get("LAB").amount()).isCloseTo(3.0, within(0.001));

        // Poker game itself still tracks POKER_CHIPS biggest win/loss
        CurrencySummary pokerSummary = result.byCurrency().get("POKER_CHIPS");
        assertThat(pokerSummary.biggestWin().amount()).isCloseTo(50000.0, within(0.001));
        assertThat(pokerSummary.biggestWin().unit()).isEqualTo("POKER_CHIPS");
        assertThat(pokerSummary.biggestLoss().amount()).isCloseTo(30000.0, within(0.001));
        assertThat(pokerSummary.biggestLoss().unit()).isEqualTo("POKER_CHIPS");
    }

    private CasinoGameDetailDto findGame(WrappedCasinoDto dto, CasinoGameCode code) {
        return dto.gamesBreakdown().stream()
                .filter(g -> g.code() == code)
                .findFirst()
                .orElseThrow();
    }

    private List<Map<String, Object>> rowsForSql(String sql, Map<String, Object> params) {
        String table = null;
        for (String candidate : tableRows.keySet()) {
            if (sql.contains("FROM " + candidate)) {
                table = candidate;
                break;
            }
        }
        if (table == null) {
            return List.of();
        }
        @SuppressWarnings("unchecked")
        List<UUID> studentIds = (List<UUID>) params.get("studentIds");
        OffsetDateTime from = (OffsetDateTime) params.get("from");
        OffsetDateTime to = (OffsetDateTime) params.get("to");
        String tsColumn = switch (table) {
            case "blackjack_rounds", "crash_rounds", "slot_rounds" -> "finished_at";
            case "ctf_drop_openings" -> "opened_at";
            default -> "created_at";
        };
        final String matchedTable = table;
        return tableRows.get(matchedTable).stream()
                .filter(row -> studentIds == null || studentIds.contains(row.get("student_id")))
                .filter(row -> !("ctf_drop_openings".equals(matchedTable) && Boolean.TRUE.equals(row.get("pending"))))
                .filter(row -> !"poker_ledger".equals(matchedTable) || List.of("HAND", "DEPOSIT", "RETURN", "PROFIT").contains(row.get("event")))
                .filter(row -> {
                    Timestamp ts = (Timestamp) row.get(tsColumn);
                    if (from != null && (ts == null || ts.toInstant().isBefore(from.toInstant()))) {
                        return false;
                    }
                    if (to != null && (ts == null || ts.toInstant().isAfter(to.toInstant()))) {
                        return false;
                    }
                    return true;
                })
                .toList();
    }

    private static ResultSet mockResultSet(Map<String, Object> values) {
        ResultSet rs = mock(ResultSet.class);
        try {
            lenient().when(rs.getObject(anyString(), any(Class.class))).thenAnswer(inv -> {
                String col = inv.getArgument(0);
                Class<?> type = inv.getArgument(1);
                Object v = values.get(col);
                if (v == null) return null;
                return type.cast(v);
            });
            lenient().when(rs.getString(anyString())).thenAnswer(inv -> {
                Object v = values.get(inv.getArgument(0));
                return v != null ? v.toString() : null;
            });
            lenient().when(rs.getBigDecimal(anyString())).thenAnswer(inv -> {
                Object v = values.get(inv.getArgument(0));
                if (v == null) return null;
                if (v instanceof BigDecimal bd) return bd;
                return new BigDecimal(v.toString());
            });
            lenient().when(rs.getTimestamp(anyString())).thenAnswer(inv -> (Timestamp) values.get(inv.getArgument(0)));
            lenient().when(rs.getBoolean(anyString())).thenAnswer(inv -> Boolean.TRUE.equals(values.get(inv.getArgument(0))));
            lenient().when(rs.getLong(anyString())).thenAnswer(inv -> {
                Object v = values.get(inv.getArgument(0));
                return v instanceof Number n ? n.longValue() : 0L;
            });
            lenient().when(rs.getInt(anyString())).thenAnswer(inv -> {
                Object v = values.get(inv.getArgument(0));
                return v instanceof Number n ? n.intValue() : 0;
            });
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
        return rs;
    }

    private static Map<String, Object> row(Object... kv) {
        Map<String, Object> map = new HashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            map.put((String) kv[i], kv[i + 1]);
        }
        return map;
    }

    private static BigDecimal bd(String value) {
        return new BigDecimal(value);
    }

    private static Timestamp ts(Instant instant) {
        return Timestamp.from(instant);
    }
}
