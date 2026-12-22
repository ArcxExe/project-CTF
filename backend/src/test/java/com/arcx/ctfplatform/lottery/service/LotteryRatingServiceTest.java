package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.lottery.dto.LotteryRatingGameFilter;
import com.arcx.ctfplatform.lottery.dto.LotteryRatingResponseDto;
import com.arcx.ctfplatform.lottery.dto.LotteryRatingRowDto;
import com.arcx.ctfplatform.lottery.entity.BlackjackRound;
import com.arcx.ctfplatform.lottery.entity.LotteryAllocation;
import com.arcx.ctfplatform.lottery.entity.LotteryRewardType;
import com.arcx.ctfplatform.lottery.entity.LotterySpin;
import com.arcx.ctfplatform.lottery.entity.LotterySpinStatus;
import com.arcx.ctfplatform.lottery.entity.LotteryStakeSource;
import com.arcx.ctfplatform.lottery.repository.BlackjackRoundRepository;
import com.arcx.ctfplatform.lottery.repository.CrashRoundRepository;
import com.arcx.ctfplatform.lottery.repository.SlotRoundRepository;
import com.arcx.ctfplatform.lottery.repository.LotterySpinRepository;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class LotteryRatingServiceTest {

    @Mock private LotterySpinRepository spinRepository;
    @Mock private BlackjackRoundRepository blackjackRoundRepository;
    @Mock private CrashRoundRepository crashRoundRepository;
    @Mock private SlotRoundRepository slotRoundRepository;
    @Mock private StudentRepository studentRepository;
    @Mock private AcademicGroupRepository academicGroupRepository;
    @Mock private UserRepository userRepository;

    private LotteryRatingService service;

    private UUID group1Id;
    private UUID group2Id;
    private AcademicGroup group1;
    private AcademicGroup group2;
    private Student student1;
    private Student student2;
    private Student studentNoGroup;

    @BeforeEach
    void setUp() {
        service = new LotteryRatingService(
                spinRepository,
                blackjackRoundRepository,
                crashRoundRepository,
                slotRoundRepository,
                studentRepository,
                academicGroupRepository,
                userRepository
        );

        group1Id = UUID.randomUUID();
        group2Id = UUID.randomUUID();
        group1 = AcademicGroup.builder().id(group1Id).name("БИСТ-22-1").build();
        group2 = AcademicGroup.builder().id(group2Id).name("БИСТ-22-2").build();

        student1 = Student.builder()
                .id(UUID.randomUUID())
                .userId(UUID.randomUUID())
                .firstName("Иван")
                .lastName("Иванов")
                .middleName("Иванович")
                .studentCode("S1")
                .academicGroup(group1)
                .build();
        student2 = Student.builder()
                .id(UUID.randomUUID())
                .userId(UUID.randomUUID())
                .firstName("Пётр")
                .lastName("Петров")
                .studentCode("S2")
                .academicGroup(group2)
                .build();
        studentNoGroup = Student.builder()
                .id(UUID.randomUUID())
                .userId(UUID.randomUUID())
                .firstName("Сидор")
                .lastName("Сидоров")
                .studentCode("S3")
                .build();
    }

    @Test
    void aggregatesGrossWheelAndBlackjackAcrossAllGroupsAndSortsByGamesCount() {
        // Student 1: 3 wheel spins + 2 blackjack rounds = 5 games
        LotterySpin s1Spin1 = spin(student1.getId(), LotteryStakeSource.CTF, 10,
                LotteryRewardType.ADD_LAB, 3.0, LotterySpinStatus.APPLIED, 3.0);
        LotterySpin s1Spin2 = spin(student1.getId(), LotteryStakeSource.CTF, 10,
                LotteryRewardType.ADD_CTF, 15.0, LotterySpinStatus.APPLIED, 15.0);
        LotterySpin s1Spin3 = spin(student1.getId(), LotteryStakeSource.LAB, 2,
                LotteryRewardType.EXAM_GRADE, 5.0, LotterySpinStatus.APPLIED, 5.0);

        BlackjackRound s1Bj1 = bjRound(student1.getId(), LotteryStakeSource.KT, 4.0, 4.0);
        BlackjackRound s1Bj2 = bjRound(student1.getId(), LotteryStakeSource.CTF, 10.0, -10.0);

        // Student 2: 2 wheel spins (one penalty, one pending) + 1 blackjack push = 3 games
        LotterySpin s2Spin1 = spin(student2.getId(), LotteryStakeSource.KT, 3,
                LotteryRewardType.SUB_LAB, -2.0, LotterySpinStatus.APPLIED, null);
        LotterySpin s2Spin2 = spin(student2.getId(), LotteryStakeSource.LAB, 2,
                LotteryRewardType.ADD_LAB, null, LotterySpinStatus.PENDING_TARGET, null);
        BlackjackRound s2BjPush = bjRound(student2.getId(), LotteryStakeSource.CTF, 10.0, 0.0);

        // Student without group: 1 exam grade spin (grade 4)
        LotterySpin s3Spin1 = spin(studentNoGroup.getId(), LotteryStakeSource.CTF, 5,
                LotteryRewardType.EXAM_GRADE, null, LotterySpinStatus.APPLIED, 4.0);

        when(spinRepository.findAll()).thenReturn(List.of(s1Spin1, s1Spin2, s1Spin3, s2Spin1, s2Spin2, s3Spin1));
        when(blackjackRoundRepository.findAllByFinishedAtIsNotNull()).thenReturn(List.of(s1Bj1, s1Bj2, s2BjPush));
        when(studentRepository.findAllById(any())).thenReturn(List.of(student1, student2, studentNoGroup));
        when(academicGroupRepository.findAllById(any())).thenReturn(List.of(group1, group2));

        User user1 = User.builder().id(student1.getUserId()).username("s1").role(Role.STUDENT).build();
        Authentication auth = new UsernamePasswordAuthenticationToken(user1, null, List.of());
        when(studentRepository.findByUserId(student1.getUserId())).thenReturn(Optional.of(student1));

        LotteryRatingResponseDto resp = service.getRating(LotteryRatingGameFilter.ALL, auth);

        assertThat(resp.game()).isEqualTo(LotteryRatingGameFilter.ALL);
        assertThat(resp.currentStudentId()).isEqualTo(student1.getId());
        assertThat(resp.rows()).hasSize(3);

        LotteryRatingRowDto r1 = resp.rows().get(0);
        assertThat(r1.studentId()).isEqualTo(student1.getId());
        assertThat(r1.studentName()).isEqualTo("Иванов Иван Иванович");
        assertThat(r1.groupName()).isEqualTo("БИСТ-22-1");
        assertThat(r1.gamesCount()).isEqualTo(5);
        assertThat(r1.wheelSpinsCount()).isEqualTo(3);
        assertThat(r1.blackjackRoundsCount()).isEqualTo(2);
        assertThat(r1.wonLab()).isEqualTo(3.0);
        assertThat(r1.wonCtf()).isEqualTo(15.0);
        assertThat(r1.wonKt()).isEqualTo(4.0);
        assertThat(r1.lostLab()).isEqualTo(2.0);
        assertThat(r1.lostCtf()).isEqualTo(30.0); // 10 + 10 (wheel) + 10 (blackjack)
        assertThat(r1.lostKt()).isEqualTo(0.0);
        assertThat(r1.examGradesWon()).isEqualTo(1);
        assertThat(r1.examGradeCounts()).containsExactlyEntriesOf(Map.of(5, 1));

        LotteryRatingRowDto r2 = resp.rows().get(1);
        assertThat(r2.studentId()).isEqualTo(student2.getId());
        assertThat(r2.groupName()).isEqualTo("БИСТ-22-2");
        assertThat(r2.gamesCount()).isEqualTo(3);
        assertThat(r2.lostKt()).isEqualTo(3.0);
        assertThat(r2.lostLab()).isEqualTo(4.0); // 2 (penalty) + 2 (pending stake)
        assertThat(r2.wonLab()).isEqualTo(0.0);
        assertThat(r2.examGradesWon()).isEqualTo(0);

        LotteryRatingRowDto r3 = resp.rows().get(2);
        assertThat(r3.studentId()).isEqualTo(studentNoGroup.getId());
        assertThat(r3.groupName()).isEqualTo("Без группы");
        assertThat(r3.examGradesWon()).isEqualTo(1);
        assertThat(r3.examGradeCounts()).containsExactlyEntriesOf(Map.of(4, 1));
    }

    @Test
    void filtersByWheelOnlyAndDoesNotQueryBlackjack() {
        LotterySpin s1Spin = spin(student1.getId(), LotteryStakeSource.CTF, 10,
                LotteryRewardType.EXAM_GRADE, 5.0, LotterySpinStatus.APPLIED, 5.0);
        LotterySpin s1Spin2 = spin(student1.getId(), LotteryStakeSource.CTF, 10,
                LotteryRewardType.EXAM_GRADE, 4.0, LotterySpinStatus.APPLIED, 4.0);

        when(spinRepository.findAll()).thenReturn(List.of(s1Spin, s1Spin2));
        when(studentRepository.findAllById(any())).thenReturn(List.of(student1));
        when(academicGroupRepository.findAllById(any())).thenReturn(List.of(group1));

        User admin = User.builder().id(UUID.randomUUID()).username("admin").role(Role.ADMIN).build();
        Authentication auth = new UsernamePasswordAuthenticationToken(admin, null, List.of());
        when(studentRepository.findByUserId(admin.getId())).thenReturn(Optional.empty());

        LotteryRatingResponseDto resp = service.getRating(LotteryRatingGameFilter.WHEEL, auth);

        verify(blackjackRoundRepository, never()).findAllByFinishedAtIsNotNull();
        verify(crashRoundRepository, never()).findAllByFinishedAtIsNotNull();
        assertThat(resp.currentStudentId()).isNull();
        assertThat(resp.rows()).hasSize(1);
        LotteryRatingRowDto row = resp.rows().getFirst();
        assertThat(row.gamesCount()).isEqualTo(2);
        assertThat(row.blackjackRoundsCount()).isEqualTo(0);
        assertThat(row.examGradesWon()).isEqualTo(2);
        assertThat(List.copyOf(row.examGradeCounts().keySet())).containsExactly(5, 4);
    }

    @Test
    void filtersByBlackjackOnlyAndDoesNotQueryWheel() {
        BlackjackRound bjWin = bjRound(student1.getId(), LotteryStakeSource.LAB, 2.0, 3.0);
        BlackjackRound bjLoss = bjRound(student2.getId(), LotteryStakeSource.CTF, 20.0, -20.0);

        when(blackjackRoundRepository.findAllByFinishedAtIsNotNull()).thenReturn(List.of(bjWin, bjLoss));
        when(studentRepository.findAllById(any())).thenReturn(List.of(student1, student2));
        when(academicGroupRepository.findAllById(any())).thenReturn(List.of(group1, group2));

        LotteryRatingResponseDto resp = service.getRating(LotteryRatingGameFilter.BLACKJACK, null);

        verify(spinRepository, never()).findAll();
        verify(crashRoundRepository, never()).findAllByFinishedAtIsNotNull();
        assertThat(resp.rows()).hasSize(2);
        // Tie on gamesCount (1 each) -> sorted by total lost DESC (student2 lost 20 > student1 lost 0)
        assertThat(resp.rows().get(0).studentId()).isEqualTo(student2.getId());
        assertThat(resp.rows().get(0).lostCtf()).isEqualTo(20.0);
        assertThat(resp.rows().get(0).examGradesWon()).isEqualTo(0);
        assertThat(resp.rows().get(0).examGradeCounts()).isEmpty();

        assertThat(resp.rows().get(1).studentId()).isEqualTo(student1.getId());
        assertThat(resp.rows().get(1).wonLab()).isEqualTo(3.0);
    }

    @Test
    void countsFlightsInBothRatingsAndAttributesTransferredPointsOnlyOnce() {
        var id = student1.getId();
        var win = new CrashRoundRepository.Rating(id, LotteryStakeSource.LAB, new BigDecimal("4.25"),
                List.of(new LotteryAllocation(LotteryStakeSource.KT, 1, 1.25, 1, 2.25),
                        new LotteryAllocation(LotteryStakeSource.CTF, null, 2, 10, 12)));
        var loss = new CrashRoundRepository.Rating(id, LotteryStakeSource.CTF, BigDecimal.TEN.negate(), List.of());
        when(crashRoundRepository.findAllByFinishedAtIsNotNull()).thenReturn(List.of(win, loss));
        when(studentRepository.findAllById(any())).thenReturn(List.of(student1));
        when(academicGroupRepository.findAllById(any())).thenReturn(List.of(group1));
        var row = service.getRating(LotteryRatingGameFilter.CRASH, null).rows().getFirst();
        verify(spinRepository, never()).findAll();
        verify(blackjackRoundRepository, never()).findAllByFinishedAtIsNotNull();
        assertThat(row.gamesCount()).isEqualTo(2);
        assertThat(row.crashRoundsCount()).isEqualTo(2);
        assertThat(row.wonLab()).isEqualTo(1);
        assertThat(row.wonKt()).isEqualTo(1.25);
        assertThat(row.wonCtf()).isEqualTo(2);
        assertThat(row.lostCtf()).isEqualTo(10);
        when(blackjackRoundRepository.findAllByFinishedAtIsNotNull())
                .thenReturn(List.of(bjRound(id, LotteryStakeSource.LAB, 2.0, 3.0)));
        var total = service.getRating(LotteryRatingGameFilter.ALL, null).rows().getFirst();
        assertThat(total.gamesCount()).isEqualTo(3);
        assertThat(total.crashRoundsCount()).isEqualTo(2);
        assertThat(total.wonLab()).isEqualTo(4);
    }

    @Test
    void creditsCrossCategoryAllocationsToRespectiveCategories() {
        LotterySpin crossSpin = LotterySpin.builder()
                .id(UUID.randomUUID())
                .studentId(student1.getId())
                .stakeSource(LotteryStakeSource.CTF)
                .stakeAmount(BigDecimal.TEN)
                .rewardType(LotteryRewardType.ADD_KT)
                .rewardLabel("+10 к КТ")
                .rewardValue(BigDecimal.valueOf(10))
                .status(LotterySpinStatus.APPLIED)
                .appliedDelta(BigDecimal.valueOf(10))
                .allocations(List.of(
                        new LotteryAllocation(LotteryStakeSource.KT, 1, 2.0, 23.0, 25.0),
                        new LotteryAllocation(LotteryStakeSource.LAB, 2, 3.0, 9.0, 12.0),
                        new LotteryAllocation(LotteryStakeSource.CTF, null, 5.0, 10.0, 15.0)
                ))
                .createdAt(Instant.now())
                .build();

        when(spinRepository.findAll()).thenReturn(List.of(crossSpin));
        when(studentRepository.findAllById(any())).thenReturn(List.of(student1));
        when(academicGroupRepository.findAllById(any())).thenReturn(List.of(group1));

        LotteryRatingResponseDto resp = service.getRating(LotteryRatingGameFilter.WHEEL, null);
        assertThat(resp.rows()).hasSize(1);
        LotteryRatingRowDto row = resp.rows().getFirst();
        assertThat(row.wonKt()).isEqualTo(2.0);
        assertThat(row.wonLab()).isEqualTo(3.0);
        assertThat(row.wonCtf()).isEqualTo(5.0);
    }

    private static LotterySpin spin(
            UUID studentId,
            LotteryStakeSource source,
            double stake,
            LotteryRewardType rewardType,
            Double appliedDelta,
            LotterySpinStatus status,
            Double newValue
    ) {
        return LotterySpin.builder()
                .id(UUID.randomUUID())
                .studentId(studentId)
                .stakeSource(source)
                .stakeAmount(BigDecimal.valueOf(stake))
                .rewardType(rewardType)
                .rewardLabel("reward")
                .rewardValue(BigDecimal.valueOf(newValue != null ? newValue : 5.0))
                .status(status)
                .appliedDelta(appliedDelta != null ? BigDecimal.valueOf(appliedDelta) : null)
                .newValue(newValue != null ? BigDecimal.valueOf(newValue) : null)
                .createdAt(Instant.now())
                .build();
    }

    private static BlackjackRound bjRound(
            UUID studentId,
            LotteryStakeSource source,
            double stake,
            double delta
    ) {
        BlackjackRound r = new BlackjackRound();
        r.setId(UUID.randomUUID());
        r.setStudentId(studentId);
        r.setStakeSource(source);
        r.setStake(BigDecimal.valueOf(stake));
        r.setDelta(BigDecimal.valueOf(delta));
        r.setCreatedAt(Instant.now());
        r.setFinishedAt(Instant.now());
        return r;
    }
}
