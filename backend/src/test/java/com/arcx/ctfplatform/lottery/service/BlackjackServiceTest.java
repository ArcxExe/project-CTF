package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.lottery.dto.BlackjackDto.AdminState;
import com.arcx.ctfplatform.lottery.dto.BlackjackDto.Deal;
import com.arcx.ctfplatform.lottery.dto.BlackjackDto.Move;
import com.arcx.ctfplatform.lottery.dto.BlackjackDto.Settings;
import com.arcx.ctfplatform.lottery.dto.BlackjackDto.State;
import com.arcx.ctfplatform.lottery.dto.BlackjackDto.Transfer;
import com.arcx.ctfplatform.lottery.dto.StudentLotteryBalancesDto;
import com.arcx.ctfplatform.lottery.entity.BlackjackConfig;
import com.arcx.ctfplatform.lottery.entity.BlackjackConfig.Limit;
import com.arcx.ctfplatform.lottery.entity.BlackjackRound;
import com.arcx.ctfplatform.lottery.entity.LotterySpin;
import com.arcx.ctfplatform.lottery.entity.LotterySpinStatus;
import com.arcx.ctfplatform.lottery.entity.LotteryStakeSource;
import com.arcx.ctfplatform.lottery.repository.BlackjackConfigRepository;
import com.arcx.ctfplatform.lottery.repository.BlackjackRoundRepository;
import com.arcx.ctfplatform.lottery.repository.LotterySpinRepository;
import com.arcx.ctfplatform.modifiers.repository.ScoreAdjustmentRepository;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentMatchers;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.security.core.Authentication;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static com.arcx.ctfplatform.lottery.entity.LotteryStakeSource.CTF;
import static com.arcx.ctfplatform.lottery.entity.LotteryStakeSource.KT;
import static com.arcx.ctfplatform.lottery.entity.LotteryStakeSource.LAB;
import static com.arcx.ctfplatform.lottery.service.BlackjackEngine.Action.HIT;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class BlackjackServiceTest {

    @Mock private LotteryService lottery;
    @Mock private BlackjackConfigRepository configs;
    @Mock private BlackjackRoundRepository rounds;
    @Mock private LotterySpinRepository spins;
    @Mock private StudentRepository students;
    @Mock private ScoreAdjustmentRepository adjustments;

    private final Instant now = Instant.parse("2026-12-13T16:00:00Z");
    private BlackjackService service;
    private BlackjackConfig config;
    private User admin;
    private Student student;
    private Authentication auth;

    @BeforeEach
    void setUp() {
        TimeProvider clock = new TimeProvider(Clock.fixed(now, ZoneOffset.UTC));
        service = new BlackjackService(lottery, configs, rounds, spins, students, adjustments, clock);

        config = new BlackjackConfig();
        config.setId((short) 1);
        config.setEnabled(true);
        config.setDealerEdge(0);
        config.setLimits(defaultLimits());
        lenient().when(configs.findById((short) 1)).thenReturn(Optional.of(config));

        admin = User.builder().id(UUID.randomUUID()).username("admin").role(Role.ADMIN).build();
        student = Student.builder()
                .id(UUID.randomUUID())
                .userId(UUID.randomUUID())
                .studentCode("STU-1")
                .firstName("Иван")
                .lastName("Иванов")
                .build();
        auth = new UsernamePasswordAuthenticationToken("student", "unused");
        lenient().when(lottery.resolveEligibleStudentWithLock(auth)).thenReturn(student);
        lenient().when(rounds.historyCutoff(any(), anyBoolean())).thenReturn(Optional.empty());
        lenient().when(rounds.findAll(ArgumentMatchers.<Specification<BlackjackRound>>any(), any(Pageable.class)))
                .thenReturn(Page.empty());
        lenient().when(spins.findFirstByStudentIdAndStatusOrderByCreatedAtDesc(
                student.getId(), LotterySpinStatus.PENDING_TARGET)).thenReturn(Optional.empty());
    }

    private static Map<LotteryStakeSource, Limit> defaultLimits() {
        Map<LotteryStakeSource, Limit> limits = new EnumMap<>(LotteryStakeSource.class);
        limits.put(CTF, new Limit(true, BigDecimal.TEN, BigDecimal.valueOf(100)));
        limits.put(LAB, new Limit(true, BigDecimal.TWO, BigDecimal.TEN));
        limits.put(KT, new Limit(true, BigDecimal.TWO, BigDecimal.TEN));
        return limits;
    }

    @Test
    void transferValidatesVersionAndSourceBeforeCreditingKt() {
        BlackjackRound win = new BlackjackRound();
        win.setId(UUID.randomUUID());
        win.setVersion(3);
        win.setFinishedAt(now);
        win.setStakeSource(LAB);
        win.setStakeSlot(1);
        win.setDelta(BigDecimal.ZERO);
        win.setRemaining(BigDecimal.TWO);
        win.setStake(BigDecimal.TWO);
        win.setBoard(BlackjackEngine.initial(List.of(), List.of(9, 6), List.of(0, 10)));
        when(rounds.findTop30ByStudentIdOrderByCreatedAtDesc(student.getId())).thenReturn(List.of(win));
        var balances = new StudentLotteryBalancesDto(0, List.of(),
                List.of(new StudentLotteryBalancesDto.KtBalanceDto(1, "КТ 1", 9.5, 10, true)), null);
        when(lottery.buildBalances(eq(student), any())).thenReturn(balances);
        when(lottery.buildBalances(student)).thenReturn(balances);
        assertThatThrownBy(() -> service.deal(auth, new Deal(LAB, 1, BigDecimal.TWO, win.getId(), false)))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("остаток");
        assertThatThrownBy(() -> service.transfer(auth, new Transfer(win.getId(), 2, KT, 1)))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> service.transfer(auth, new Transfer(win.getId(), 3, KT, 2)))
                .isInstanceOf(IllegalArgumentException.class);
        var result = service.transfer(auth, new Transfer(win.getId(), 3, KT, 1));
        verify(lottery).applyKtMutation(student, 1, 10);
        assertThat(result.overflow().remaining()).isEqualByComparingTo("1.50");
        assertThat(win.getDelta()).isEqualByComparingTo("0.50");
    }

    @Test
    void configureValidatesLimitsAndNormalizesMap() {
        Map<LotteryStakeSource, Limit> missing = Map.of(CTF, new Limit(true, BigDecimal.TEN, BigDecimal.valueOf(100)));
        assertThatThrownBy(() -> service.configure(admin, new Settings(true, 0, missing)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("LAB");

        Map<LotteryStakeSource, Limit> badStep = new EnumMap<>(defaultLimits());
        badStep.put(CTF, new Limit(true, BigDecimal.valueOf(11), BigDecimal.valueOf(100)));
        assertThatThrownBy(() -> service.configure(admin, new Settings(true, 0, badStep)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("CTF");

        Map<LotteryStakeSource, Limit> allDisabled = new EnumMap<>(LotteryStakeSource.class);
        allDisabled.put(CTF, new Limit(false, BigDecimal.TEN, BigDecimal.valueOf(100)));
        allDisabled.put(LAB, new Limit(false, BigDecimal.TWO, BigDecimal.TEN));
        allDisabled.put(KT, new Limit(false, BigDecimal.TWO, BigDecimal.TEN));
        assertThatThrownBy(() -> service.configure(admin, new Settings(true, 0, allDisabled)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("источник");

        Map<LotteryStakeSource, Limit> trailingZeros = new EnumMap<>(defaultLimits());
        trailingZeros.put(LAB, new Limit(true, new BigDecimal("2.000"), new BigDecimal("10.000")));
        AdminState result = service.configure(admin, new Settings(true, 25, trailingZeros));
        assertThat(result.settings().dealerEdge()).isEqualTo(25);
        assertThat(config.getLimits()).isInstanceOf(EnumMap.class);
        verify(lottery).logAdminAudit(eq(admin), eq("BLACKJACK_CONFIG"), eq("BLACKJACK:1"), any());
    }

    @Test
    void dealRejectsDisabledMismatchPendingStaleAndInsufficientBalance() {
        config.setEnabled(false);
        assertThatThrownBy(() -> service.deal(auth, new Deal(CTF, null, BigDecimal.TEN, null, false)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("отключён");

        config.setEnabled(true);
        config.setDealerEdge(100);
        assertThatThrownBy(() -> service.deal(auth, new Deal(CTF, null, BigDecimal.TEN, null, false)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Условия");

        config.setDealerEdge(0);
        when(spins.findFirstByStudentIdAndStatusOrderByCreatedAtDesc(student.getId(), LotterySpinStatus.PENDING_TARGET))
                .thenReturn(Optional.of(new LotterySpin()));
        assertThatThrownBy(() -> service.deal(auth, new Deal(CTF, null, BigDecimal.TEN, null, false)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("колеса");

        when(spins.findFirstByStudentIdAndStatusOrderByCreatedAtDesc(student.getId(), LotterySpinStatus.PENDING_TARGET))
                .thenReturn(Optional.empty());
        BlackjackRound prev = new BlackjackRound();
        prev.setId(UUID.randomUUID());
        prev.setFinishedAt(now.minusSeconds(60));
        when(rounds.findTop30ByStudentIdOrderByCreatedAtDesc(student.getId())).thenReturn(List.of(prev));
        assertThatThrownBy(() -> service.deal(auth, new Deal(CTF, null, BigDecimal.TEN, UUID.randomUUID(), false)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("изменилась");

        when(rounds.findTop30ByStudentIdOrderByCreatedAtDesc(student.getId())).thenReturn(List.of());
        when(lottery.computeCtfContext(student)).thenReturn(new LotteryService.CtfContext(4, null));
        when(lottery.buildBalances(eq(student), any())).thenReturn(
                new StudentLotteryBalancesDto(4, List.of(), List.of(), null));
        assertThatThrownBy(() -> service.deal(auth, new Deal(CTF, null, BigDecimal.TEN, null, false)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Недостаточно баллов");
    }

    @Test
    void moveRejectsStaleVersionAndAutoStandsExpiredRounds() {
        BlackjackRound round = new BlackjackRound();
        round.setId(UUID.randomUUID());
        round.setStudentId(student.getId());
        round.setVersion(2);
        round.setStakeSource(CTF);
        round.setStake(BigDecimal.TEN);
        round.setStakeLimit(BigDecimal.valueOf(100));
        round.setCreatedAt(now.minusSeconds(700));
        round.setDeadline(now.minusSeconds(10));
        round.setBoard(BlackjackEngine.initial(List.of(2, 3), List.of(9, 7), List.of(8, 7)));

        when(rounds.findByStudentIdAndFinishedAtIsNull(student.getId())).thenReturn(Optional.of(round));

        assertThatThrownBy(() -> service.move(auth, new Move(round.getId(), 1, HIT)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Ход уже обработан");

        StudentLotteryBalancesDto balances = new StudentLotteryBalancesDto(50, List.of(), List.of(), null);
        when(lottery.buildBalances(student)).thenReturn(balances);
        when(rounds.findTop30ByStudentIdOrderByCreatedAtDesc(student.getId())).thenReturn(List.of(round));

        State afterTimeout = service.move(auth, new Move(round.getId(), 2, HIT));
        assertThat(round.getFinishedAt()).isEqualTo(now);
        assertThat(round.getDelta()).isEqualByComparingTo("-10.00");
        assertThat(afterTimeout.current()).isNull();
        verify(adjustments).save(any());
        verify(rounds).saveAndFlush(round);
    }

    @Test
    void clearHistoryUpdatesCutoffsWithoutDeletingRounds() {
        when(lottery.buildBalances(student)).thenReturn(new StudentLotteryBalancesDto(0, List.of(), List.of(), null));
        when(rounds.findTop30ByStudentIdOrderByCreatedAtDesc(student.getId())).thenReturn(List.of());
        service.clearHistory(auth);
        verify(rounds).clearHistory(student.getUserId(), false, now);
        verify(rounds, never()).deleteAll();

        service.clearAdminHistory(admin);
        verify(rounds).clearHistory(admin.getId(), true, now);
    }
}
