package com.arcx.ctfplatform.lottery.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.lottery.entity.BlackjackRound;
import com.arcx.ctfplatform.lottery.entity.CrashRound;
import com.arcx.ctfplatform.lottery.entity.DistributableRound;
import com.arcx.ctfplatform.lottery.entity.RouletteSpin;
import com.arcx.ctfplatform.lottery.entity.SlotRound;
import com.arcx.ctfplatform.students.entity.lab.LabHistorySource;
import com.arcx.ctfplatform.students.entity.lab.StudentLab;
import com.arcx.ctfplatform.students.entity.lab.StudentLabHistory;
import com.arcx.ctfplatform.students.repository.lab.LabScoreHistoryRepository;
import com.arcx.ctfplatform.students.repository.lab.LabScoreRepository;
import com.arcx.ctfplatform.students.repository.lab.StudentLabHistoryRepository;
import com.arcx.ctfplatform.students.repository.lab.StudentLabRepository;
import com.arcx.ctfplatform.students.service.lab.LabScoreService;

class LabHistoryGamesTest {

    private StudentLabRepository studentLabRepository;
    private LabScoreRepository labScoreRepository;
    private StudentLabHistoryRepository studentLabHistoryRepository;
    private LabScoreService labScoreService;
    private LotteryService lotteryService;
    private Student student;

    @BeforeEach
    void setUp() {
        studentLabRepository = mock(StudentLabRepository.class);
        labScoreRepository = mock(LabScoreRepository.class);
        studentLabHistoryRepository = mock(StudentLabHistoryRepository.class);
        labScoreService = new LabScoreService(
                labScoreRepository,
                mock(LabScoreHistoryRepository.class),
                studentLabRepository,
                mock(StudentRepository.class)
        );
        labScoreService.setStudentLabHistoryRepository(studentLabHistoryRepository);

        lotteryService = new LotteryService(
                null, null, null, null, null, null,
                studentLabRepository,
                labScoreRepository,
                labScoreService,
                null, null, null, null, null, null, null, null, null
        );
        student = Student.builder().id(UUID.randomUUID()).studentCode("STU-GAME").build();
    }

    @Test
    @DisplayName("RoundScores.resolveLabHistorySource maps all 4 DistributableRound types accurately")
    void resolveLabHistorySourceMapsAllRoundTypes() {
        assertThat(RoundScores.resolveLabHistorySource(new BlackjackRound())).isEqualTo(LabHistorySource.BLACKJACK);
        assertThat(RoundScores.resolveLabHistorySource(new RouletteSpin())).isEqualTo(LabHistorySource.ROULETTE);
        assertThat(RoundScores.resolveLabHistorySource(new SlotRound())).isEqualTo(LabHistorySource.SLOTS);
        assertThat(RoundScores.resolveLabHistorySource(new CrashRound())).isEqualTo(LabHistorySource.CRASH);
        assertThat(RoundScores.resolveLabHistorySource(mock(DistributableRound.class))).isEqualTo(LabHistorySource.LOTTERY);
    }

    @Test
    @DisplayName("applyLabMutation records 1 BLACKJACK history entry with Система actor and exact delta")
    void applyLabMutationRecordsBlackjackHistory() {
        StudentLab lab2 = StudentLab.builder()
                .student(student).labNumber(2).score(6.0).isAccepted(false)
                .maxRawScore(10.0).maxDefenseScore(2.0).build();
        when(studentLabRepository.findByStudentIdAndLabNumber(student.getId(), 2)).thenReturn(Optional.of(lab2));
        when(labScoreRepository.findByStudentId(student.getId())).thenReturn(Optional.empty());

        double newScore = lotteryService.applyLabMutation(
                student, 2, 12.0, false, LabHistorySource.BLACKJACK, "Блэкджек «Додеп»"
        );

        assertThat(newScore).isEqualTo(12.0);
        assertThat(lab2.isAccepted()).isFalse();
        verify(studentLabHistoryRepository, times(1)).save(argThat((StudentLabHistory h) ->
                h.getLabNumber() == 2
                        && h.getSource() == LabHistorySource.BLACKJACK
                        && h.getOldScore().doubleValue() == 6.0
                        && h.getNewScore().doubleValue() == 12.0
                        && h.getDelta().doubleValue() == 6.0
                        && Boolean.FALSE.equals(h.getOldAccepted())
                        && Boolean.FALSE.equals(h.getNewAccepted())
                        && "Система".equals(h.getActorName())
                        && h.getActorUserId() == null
                        && "Блэкджек «Додеп»".equals(h.getReason())
        ));
    }

    @Test
    @DisplayName("applyLabMutation with fullCredit=false keeps accepted=false; awardFullLabCredit records newAccepted=true")
    void fullCreditFlagControlsAcceptanceAndHistory() {
        StudentLab lab1 = StudentLab.builder()
                .student(student).labNumber(1).score(2.0).isAccepted(false)
                .maxRawScore(8.0).maxDefenseScore(2.0).build();
        when(studentLabRepository.findByStudentIdAndLabNumber(student.getId(), 1)).thenReturn(Optional.of(lab1));
        when(labScoreRepository.findByStudentId(student.getId())).thenReturn(Optional.empty());

        lotteryService.applyLabMutation(student, 1, 8.0, false, false, LabHistorySource.POKER, "Вывод выигрыша из покера в ЛР");
        assertThat(lab1.isAccepted()).isFalse();
        verify(studentLabHistoryRepository, times(1)).save(argThat((StudentLabHistory h) ->
                h.getSource() == LabHistorySource.POKER && Boolean.FALSE.equals(h.getNewAccepted())
        ));

        lotteryService.awardFullLabCredit(student, 1, LabHistorySource.DROP, "Полный зачёт из кейса «Тест» (CTF-drop)");
        assertThat(lab1.isAccepted()).isTrue();
        assertThat(lab1.getScore()).isEqualTo(10.0);
        verify(studentLabHistoryRepository, times(1)).save(argThat((StudentLabHistory h) ->
                h.getSource() == LabHistorySource.DROP
                        && Boolean.FALSE.equals(h.getOldAccepted())
                        && Boolean.TRUE.equals(h.getNewAccepted())
                        && h.getDelta().doubleValue() == 2.0
        ));
    }

    @Test
    @DisplayName("applyLabMutation with fullCredit=true (PokerExchange recoverable) writes exactly 1 POKER entry with newAccepted=true")
    void pokerRecoverableCreditWritesSingleEntry() {
        StudentLab lab3 = StudentLab.builder()
                .student(student).labNumber(3).score(2.0).isAccepted(false)
                .maxRawScore(10.0).maxDefenseScore(2.0).build();
        when(studentLabRepository.findByStudentIdAndLabNumber(student.getId(), 3)).thenReturn(Optional.of(lab3));
        when(labScoreRepository.findByStudentId(student.getId())).thenReturn(Optional.empty());

        lotteryService.applyLabMutation(student, 3, 6.0, false, true, LabHistorySource.POKER, "Возврат взноса из покера в ЛР");

        assertThat(lab3.isAccepted()).isTrue();
        verify(studentLabHistoryRepository, times(1)).save(argThat((StudentLabHistory h) ->
                h.getSource() == LabHistorySource.POKER
                        && h.getLabNumber() == 3
                        && h.getOldScore().doubleValue() == 2.0
                        && h.getNewScore().doubleValue() == 6.0
                        && h.getDelta().doubleValue() == 4.0
                        && Boolean.FALSE.equals(h.getOldAccepted())
                        && Boolean.TRUE.equals(h.getNewAccepted())
                        && "Система".equals(h.getActorName())
        ));
    }
}
