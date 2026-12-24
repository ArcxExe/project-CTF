package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.lottery.dto.BlackjackDto.Target;
import com.arcx.ctfplatform.lottery.dto.BlackjackDto.Transfer;
import com.arcx.ctfplatform.lottery.dto.RouletteDto.BetRequest;
import com.arcx.ctfplatform.lottery.dto.RouletteDto.SpinRequest;
import com.arcx.ctfplatform.lottery.dto.RouletteDto.State;
import com.arcx.ctfplatform.lottery.dto.StudentLotteryBalancesDto;
import com.arcx.ctfplatform.lottery.entity.BlackjackConfig.Limit;
import com.arcx.ctfplatform.lottery.entity.LotterySpinStatus;
import com.arcx.ctfplatform.lottery.entity.LotteryStakeSource;
import com.arcx.ctfplatform.lottery.entity.RouletteConfig;
import com.arcx.ctfplatform.lottery.entity.RouletteSpin;
import com.arcx.ctfplatform.lottery.repository.LotterySpinRepository;
import com.arcx.ctfplatform.lottery.repository.RouletteConfigRepository;
import com.arcx.ctfplatform.lottery.repository.RouletteSpinRepository;
import com.arcx.ctfplatform.modifiers.entity.ScoreAdjustment;
import com.arcx.ctfplatform.modifiers.repository.ScoreAdjustmentRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Random;
import java.util.UUID;

import static com.arcx.ctfplatform.lottery.entity.LotteryStakeSource.CTF;
import static com.arcx.ctfplatform.lottery.entity.LotteryStakeSource.KT;
import static com.arcx.ctfplatform.lottery.entity.LotteryStakeSource.LAB;
import static com.arcx.ctfplatform.lottery.service.RouletteEngine.AMERICAN_WHEEL_ORDER;
import static com.arcx.ctfplatform.lottery.service.RouletteEngine.BetType;
import static com.arcx.ctfplatform.lottery.service.RouletteEngine.color;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class RouletteServiceTest {

    @Mock private LotteryService lottery;
    @Mock private RouletteConfigRepository configs;
    @Mock private RouletteSpinRepository spins;
    @Mock private LotterySpinRepository wheelSpins;
    @Mock private StudentRepository students;
    @Mock private ScoreAdjustmentRepository adjustments;

    private final Instant now = Instant.parse("2026-12-20T16:00:00Z");
    private RouletteService service;
    private Student student;
    private Authentication auth;
    private List<RouletteSpin> savedSpins;

    @Test
    void lobbyDoesNotLoadHistoryOrLockTheStudentAndKeepsUnclaimedPayoutsVisible() {
        when(lottery.resolveEligibleStudent(auth)).thenReturn(student);
        assertThat(service.access(auth).enabled()).isTrue();
        verify(spins, never()).existsByStudentIdAndRemainingGreaterThan(any(), any());
        configs.findById((short) 1).orElseThrow().setEnabled(false);
        assertThat(service.access(auth).pending()).isFalse();
        when(spins.existsByStudentIdAndRemainingGreaterThan(student.getId(), BigDecimal.ZERO)).thenReturn(true);
        var access = service.access(auth);
        assertThat(access.enabled()).isFalse();
        assertThat(access.pending()).isTrue();
        verify(spins, never()).findTop30ByStudentIdOrderByCreatedAtDesc(any());
        verify(lottery, never()).resolveEligibleStudentWithLock(any());
        verify(lottery, never()).buildBalances(any());
    }

    @BeforeEach
    void setUp() {
        TimeProvider clock = new TimeProvider(Clock.fixed(now, ZoneOffset.UTC));
        service = new RouletteService(lottery, configs, spins, wheelSpins, students, adjustments, clock);

        RouletteConfig config = new RouletteConfig();
        config.setId((short) 1);
        config.setEnabled(true);
        config.setHouseEdge(0);
        Map<LotteryStakeSource, Limit> limits = new EnumMap<>(LotteryStakeSource.class);
        limits.put(CTF, new Limit(true, BigDecimal.TEN, BigDecimal.valueOf(100)));
        limits.put(LAB, new Limit(true, BigDecimal.ONE, BigDecimal.TEN));
        limits.put(KT, new Limit(true, BigDecimal.ONE, BigDecimal.TEN));
        config.setLimits(limits);
        lenient().when(configs.findById((short) 1)).thenReturn(Optional.of(config));

        student = Student.builder()
                .id(UUID.randomUUID())
                .userId(UUID.randomUUID())
                .studentCode("STU-RL")
                .firstName("Иван")
                .lastName("Петров")
                .build();
        auth = new UsernamePasswordAuthenticationToken("student", "unused");
        savedSpins = new ArrayList<>();

        lenient().when(lottery.resolveEligibleStudentWithLock(auth)).thenReturn(student);
        lenient().when(lottery.computeCtfContext(student)).thenReturn(null);
        lenient().when(wheelSpins.findFirstByStudentIdAndStatusOrderByCreatedAtDesc(
                student.getId(), LotterySpinStatus.PENDING_TARGET)).thenReturn(Optional.empty());
        lenient().when(spins.historyCutoff(any(), anyBoolean())).thenReturn(Optional.empty());
        lenient().when(spins.findTop30ByStudentIdOrderByCreatedAtDesc(student.getId())).thenAnswer(inv -> savedSpins);
        lenient().when(spins.saveAndFlush(any(RouletteSpin.class))).thenAnswer(inv -> {
            RouletteSpin row = inv.getArgument(0);
            if (row.getId() == null) row.setId(UUID.randomUUID());
            savedSpins.removeIf(s -> s.getId().equals(row.getId()));
            savedSpins.add(0, row);
            return row;
        });

        int redIndex = -1;
        for (int i = 0; i < AMERICAN_WHEEL_ORDER.size(); i++) {
            if (color(AMERICAN_WHEEL_ORDER.get(i)) == RouletteEngine.Color.RED) {
                redIndex = i;
                break;
            }
        }
        final int fixedRedIndex = redIndex;
        service.setRandom(new Random() {
            @Override
            public int nextInt(int bound) {
                return bound == AMERICAN_WHEEL_ORDER.size() ? fixedRedIndex : 0;
            }
        });
    }

    @Test
    void winOnFullLabCreatesOverflowTargetingOtherLabsAndBlocksNewSpin() {
        var balances = new StudentLotteryBalancesDto(
                20,
                List.of(
                        new StudentLotteryBalancesDto.LabBalanceDto(1, "ЛР 1", 10, 10, true),
                        new StudentLotteryBalancesDto.LabBalanceDto(2, "ЛР 2", 8, 12, true)
                ),
                List.of(new StudentLotteryBalancesDto.KtBalanceDto(1, "КТ 1", 5, 10, true)),
                null
        );
        when(lottery.buildBalances(eqOrAny(student), any())).thenReturn(balances);

        SpinRequest request = new SpinRequest(LAB, 1, List.of(new BetRequest(BetType.RED, null, BigDecimal.valueOf(5))), 0);
        State state = service.spin(auth, request);

        assertThat(state.history()).hasSize(1);
        assertThat(state.history().getFirst().totalDelta()).isEqualByComparingTo("0");
        assertThat(state.history().getFirst().remaining()).isEqualByComparingTo("5");
        assertThat(state.overflow()).isNotNull();
        assertThat(state.overflow().remaining()).isEqualByComparingTo("5");
        assertThat(state.overflow().targets())
                .containsExactly(new Target(LAB, 2, new BigDecimal("4.00")));
        verify(lottery, never()).applyLabMutation(any(), any(Integer.class), any(Double.class), anyBoolean());

        assertThatThrownBy(() -> service.spin(auth, request))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("распределите");
    }

    @Test
    void winOnPartiallyFullLabCreditsAvailableRoomAndTransfersOverflowThroughKtToCtf() {
        UUID compId = UUID.randomUUID();
        when(lottery.computeCtfContext(student)).thenReturn(new LotteryService.CtfContext(20, compId));
        var before = new StudentLotteryBalancesDto(
                20,
                List.of(new StudentLotteryBalancesDto.LabBalanceDto(1, "ЛР 1", 8, 10, true)),
                List.of(new StudentLotteryBalancesDto.KtBalanceDto(1, "КТ 1", 8, 10, true)),
                null
        );
        var afterFirstCredit = new StudentLotteryBalancesDto(
                20,
                List.of(new StudentLotteryBalancesDto.LabBalanceDto(1, "ЛР 1", 10, 10, true)),
                List.of(new StudentLotteryBalancesDto.KtBalanceDto(1, "КТ 1", 8, 10, true)),
                null
        );
        var afterKtTransfer = new StudentLotteryBalancesDto(
                20,
                List.of(new StudentLotteryBalancesDto.LabBalanceDto(1, "ЛР 1", 10, 10, true)),
                List.of(new StudentLotteryBalancesDto.KtBalanceDto(1, "КТ 1", 10, 10, true)),
                null
        );
        var afterCtfTransfer = new StudentLotteryBalancesDto(
                21,
                List.of(new StudentLotteryBalancesDto.LabBalanceDto(1, "ЛР 1", 10, 10, true)),
                List.of(new StudentLotteryBalancesDto.KtBalanceDto(1, "КТ 1", 10, 10, true)),
                null
        );
        when(lottery.buildBalances(any(Student.class), any()))
                .thenReturn(before, afterFirstCredit, afterKtTransfer);
        when(lottery.buildBalances(student))
                .thenReturn(afterFirstCredit, afterKtTransfer, afterCtfTransfer);

        State spun = service.spin(auth, new SpinRequest(LAB, 1,
                List.of(new BetRequest(BetType.RED, null, BigDecimal.valueOf(5))), 0));

        assertThat(spun.history().getFirst().totalDelta()).isEqualByComparingTo("2");
        assertThat(spun.history().getFirst().remaining()).isEqualByComparingTo("3");
        assertThat(spun.overflow().targets()).containsExactly(
                new Target(KT, 1, new BigDecimal("2.00")),
                new Target(CTF, null, new BigDecimal("3"))
        );
        verify(lottery).applyLabMutation(student, 1, 10.0, false,
                com.arcx.ctfplatform.students.entity.lab.LabHistorySource.ROULETTE, "Рулетка «Додеп»");

        RouletteSpin row = savedSpins.getFirst();
        State afterKt = service.transfer(auth, new Transfer(row.getId(), row.getVersion(), KT, 1));
        assertThat(afterKt.history().getFirst().totalDelta()).isEqualByComparingTo("4");
        assertThat(afterKt.history().getFirst().remaining()).isEqualByComparingTo("1");
        assertThat(afterKt.overflow().targets()).containsExactly(
                new Target(CTF, null, new BigDecimal("1"))
        );
        verify(lottery).applyKtMutation(student, 1, 10.0);

        State done = service.transfer(auth, new Transfer(row.getId(), row.getVersion(), CTF, null));
        assertThat(done.overflow()).isNull();
        assertThat(done.history().getFirst().totalDelta()).isEqualByComparingTo("5");
        assertThat(done.history().getFirst().remaining()).isEqualByComparingTo("0");
        assertThat(done.history().getFirst().transfers()).hasSize(2);

        ArgumentCaptor<ScoreAdjustment> adj = ArgumentCaptor.forClass(ScoreAdjustment.class);
        verify(adjustments).save(adj.capture());
        assertThat(adj.getValue().getPoints()).isEqualTo(1);
        assertThat(adj.getValue().getCompetitionId()).isEqualTo(compId);
        assertThat(adj.getValue().getReason()).isEqualTo("Рулетка «Додеп» (перенос остатка)");
    }

    @Test
    void transferRejectsStaleVersion() {
        RouletteSpin row = new RouletteSpin();
        row.setId(UUID.randomUUID());
        row.setVersion(2);
        row.setStakeSource(LAB);
        row.setStakeSlot(1);
        row.setTotalDelta(BigDecimal.ZERO);
        row.setRemaining(BigDecimal.valueOf(5));
        row.setTransfers(List.of());
        row.setBets(List.of());
        row.setCreatedAt(now);
        savedSpins.add(row);

        assertThatThrownBy(() -> service.transfer(auth, new Transfer(row.getId(), 1, KT, 1)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Остаток уже изменился");
    }

    private static Student eqOrAny(Student student) {
        return org.mockito.ArgumentMatchers.eq(student);
    }
}
