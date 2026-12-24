package com.arcx.ctfplatform.modifiers.service;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.academic.service.StudentScoreCalculator;
import com.arcx.ctfplatform.attempts.entity.Attempt;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.common.config.IMapping;
import com.arcx.ctfplatform.common.visibility.VisibilityScope;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;
import com.arcx.ctfplatform.competitions.repository.CompetitionRepository;
import com.arcx.ctfplatform.lottery.dto.AdminHistory;
import com.arcx.ctfplatform.modifiers.dto.AdminScoreAdjustmentHistoryResponse;
import com.arcx.ctfplatform.modifiers.dto.ScoreAdjustmentHistoryFilter;
import com.arcx.ctfplatform.modifiers.dto.ScoreAdjustmentResponse;
import com.arcx.ctfplatform.modifiers.dto.StudentCtfBalanceResponse;
import com.arcx.ctfplatform.modifiers.entity.ScoreAdjustment;
import com.arcx.ctfplatform.modifiers.repository.PromoCodeClaimRepository;
import com.arcx.ctfplatform.modifiers.repository.ScoreAdjustmentRepository;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.Collections;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AdminScoreAdjustmentServiceTest {

    @Mock private ScoreAdjustmentRepository scoreAdjustmentRepository;
    @Mock private StudentRepository studentRepository;
    @Mock private AcademicGroupRepository academicGroupRepository;
    @Mock private CompetitionRepository competitionRepository;
    @Mock private AttemptRepository attemptRepository;
    @Mock private QuizAttemptRepository quizAttemptRepository;
    @Mock private TestRepository testRepository;
    @Mock private PromoCodeClaimRepository promoCodeClaimRepository;
    @Mock private UserRepository userRepository;
    @Mock private IMapping<ScoreAdjustment, ScoreAdjustmentResponse> scoreAdjustmentMapper;

    private AdminScoreAdjustmentService service;

    @BeforeEach
    void setUp() {
        service = new AdminScoreAdjustmentService(
                scoreAdjustmentRepository,
                studentRepository,
                academicGroupRepository,
                competitionRepository,
                attemptRepository,
                quizAttemptRepository,
                testRepository,
                promoCodeClaimRepository,
                scoreAdjustmentMapper
        );
    }

    @Test
    void calculatorExposesUnclampedNegativeBalanceWhileKeepingDisplayedScoreZero() {
        UUID studentId = UUID.randomUUID();
        UUID compId = UUID.randomUUID();
        Student student = Student.builder().id(studentId).status(StudentStatus.ACTIVE).build();
        Competition comp = Competition.builder()
                .id(compId)
                .status(CompetitionStatus.ACTIVE)
                .visibilityScope(VisibilityScope.ALL)
                .build();
        Attempt attempt = Attempt.builder()
                .studentId(studentId)
                .competitionId(compId)
                .isCorrect(true)
                .scoreAwarded(10)
                .build();

        ScoreAdjustment minus30 = ScoreAdjustment.builder().studentId(studentId).competitionId(compId).points(-30).build();
        StudentScoreCalculator.CtfScoreResult r1 = StudentScoreCalculator.calculateCtfScore(
                student, List.of(attempt), Collections.emptyList(), Collections.emptyMap(),
                comp, Collections.emptyList(), List.of(minus30)
        );
        assertEquals(-20, r1.rawCtfScore());
        assertEquals(0, r1.ctfScore());

        ScoreAdjustment plus15 = ScoreAdjustment.builder().studentId(studentId).competitionId(compId).points(15).build();
        StudentScoreCalculator.CtfScoreResult r2 = StudentScoreCalculator.calculateCtfScore(
                student, List.of(attempt), Collections.emptyList(), Collections.emptyMap(),
                comp, Collections.emptyList(), List.of(minus30, plus15)
        );
        assertEquals(-5, r2.rawCtfScore());
        assertEquals(0, r2.ctfScore());

        ScoreAdjustment plus25 = ScoreAdjustment.builder().studentId(studentId).competitionId(compId).points(25).build();
        StudentScoreCalculator.CompetitionTaskScope compScope = new StudentScoreCalculator.CompetitionTaskScope(
                Collections.emptySet(), Collections.emptySet(), compId, java.util.Set.of(compId)
        );
        StudentScoreCalculator.CtfScoreResult r3 = StudentScoreCalculator.calculateSummedCtfScore(
                student, List.of(attempt), Collections.emptyList(), Collections.emptyMap(),
                List.of(comp), com.arcx.ctfplatform.common.visibility.AudienceScope.StudentAudience.NONE,
                compScope,
                Collections.emptyList(), List.of(minus30, plus25), 40.0
        );
        assertEquals(5, r3.rawCtfScore());
        assertEquals(5, r3.ctfScore());
    }

    @Test
    void getStudentBalanceReturnsNegativeActualBalanceForSpecificCompetition() {
        UUID studentId = UUID.randomUUID();
        UUID compId = UUID.randomUUID();
        UUID groupId = UUID.randomUUID();
        AcademicGroup group = AcademicGroup.builder().id(groupId).name("БИСТ-22-1").build();
        Student student = Student.builder()
                .id(studentId)
                .firstName("Иван")
                .lastName("Иванов")
                .academicGroup(group)
                .status(StudentStatus.ACTIVE)
                .build();
        Competition comp = Competition.builder()
                .id(compId)
                .title("Осень CTF")
                .status(CompetitionStatus.ACTIVE)
                .visibilityScope(VisibilityScope.ALL)
                .build();
        Attempt attempt = Attempt.builder()
                .studentId(studentId)
                .competitionId(compId)
                .isCorrect(true)
                .scoreAwarded(10)
                .build();
        ScoreAdjustment adj = ScoreAdjustment.builder()
                .studentId(studentId)
                .competitionId(compId)
                .points(-30)
                .reason("Штраф")
                .build();

        when(studentRepository.findByIdWithAcademicGroup(studentId)).thenReturn(Optional.of(student));
        when(attemptRepository.findAllByStudentId(studentId)).thenReturn(List.of(attempt));
        when(quizAttemptRepository.findAllByStudentId(studentId)).thenReturn(Collections.emptyList());
        when(testRepository.findAll()).thenReturn(Collections.emptyList());
        when(promoCodeClaimRepository.findAllByStudentIdWithPromoCode(studentId)).thenReturn(Collections.emptyList());
        when(scoreAdjustmentRepository.findAllByStudentId(studentId)).thenReturn(List.of(adj));
        when(competitionRepository.findAll()).thenReturn(List.of(comp));
        when(competitionRepository.findAllCompetitionTaskPools()).thenReturn(Collections.emptyList());
        when(testRepository.findAllTestTaskIds()).thenReturn(Collections.emptyList());
        when(academicGroupRepository.findAll()).thenReturn(List.of(group));

        StudentCtfBalanceResponse response = service.getStudentBalance(studentId, compId);

        assertEquals(studentId, response.studentId());
        assertEquals(compId, response.competitionId());
        assertEquals(-20, response.actualBalance());
        assertEquals(0, response.displayedBalance());
        assertEquals(-30, response.adjustmentsSum());
        assertFalse(response.disqualified());
    }

    @Test
    void getStudentBalanceReturnsSummedBalanceWhenCompetitionIdIsNull() {
        UUID studentId = UUID.randomUUID();
        UUID compId = UUID.randomUUID();
        Student student = Student.builder().id(studentId).status(StudentStatus.ACTIVE).build();
        Competition activeComp = Competition.builder()
                .id(compId)
                .status(CompetitionStatus.ACTIVE)
                .visibilityScope(VisibilityScope.ALL)
                .build();
        Attempt attempt = Attempt.builder()
                .studentId(studentId)
                .competitionId(compId)
                .isCorrect(true)
                .scoreAwarded(25)
                .build();
        ScoreAdjustment adj = ScoreAdjustment.builder()
                .studentId(studentId)
                .competitionId(null)
                .points(-40)
                .build();

        when(studentRepository.findByIdWithAcademicGroup(studentId)).thenReturn(Optional.of(student));
        when(attemptRepository.findAllByStudentId(studentId)).thenReturn(List.of(attempt));
        when(quizAttemptRepository.findAllByStudentId(studentId)).thenReturn(Collections.emptyList());
        when(testRepository.findAll()).thenReturn(Collections.emptyList());
        when(promoCodeClaimRepository.findAllByStudentIdWithPromoCode(studentId)).thenReturn(Collections.emptyList());
        when(scoreAdjustmentRepository.findAllByStudentId(studentId)).thenReturn(List.of(adj));
        when(competitionRepository.findAll()).thenReturn(List.of(activeComp));
        when(competitionRepository.findAllCompetitionTaskPools()).thenReturn(Collections.emptyList());
        when(testRepository.findAllTestTaskIds()).thenReturn(Collections.emptyList());
        when(academicGroupRepository.findAll()).thenReturn(Collections.emptyList());

        StudentCtfBalanceResponse response = service.getStudentBalance(studentId, null);

        assertNull(response.competitionId());
        assertEquals(-15, response.actualBalance());
        assertEquals(0, response.displayedBalance());
        assertEquals(-40, response.adjustmentsSum());
        assertFalse(response.disqualified());
    }

    @Test
    void getStudentBalanceHandlesDisqualifiedAndMissingStudent() {
        UUID dqId = UUID.randomUUID();
        Student dq = Student.builder().id(dqId).status(StudentStatus.DISQUALIFIED).build();
        when(studentRepository.findByIdWithAcademicGroup(dqId)).thenReturn(Optional.of(dq));

        StudentCtfBalanceResponse dqRes = service.getStudentBalance(dqId, null);
        assertTrue(dqRes.disqualified());
        assertEquals(0, dqRes.actualBalance());
        assertEquals(0, dqRes.displayedBalance());

        UUID missingId = UUID.randomUUID();
        when(studentRepository.findByIdWithAcademicGroup(missingId)).thenReturn(Optional.empty());
        when(studentRepository.findById(missingId)).thenReturn(Optional.empty());

        ResponseStatusException ex = assertThrows(
                ResponseStatusException.class,
                () -> service.getStudentBalance(missingId, null)
        );
        assertEquals(HttpStatus.NOT_FOUND, ex.getStatusCode());
    }

    @Test
    void getHistoryAppliesSortingAndReturnsAdminHistoryMetadata() {
        UUID studentId = UUID.randomUUID();
        UUID groupId = UUID.randomUUID();
        ScoreAdjustment adj = ScoreAdjustment.builder()
                .id(UUID.randomUUID())
                .studentId(studentId)
                .points(-10)
                .reason("Тест")
                .createdAt(Instant.now())
                .build();
        ScoreAdjustmentResponse mapped = new ScoreAdjustmentResponse(
                adj.getId(), studentId, "Иванов Иван", "ivan", null, -10, "Тест", adj.getCreatedAt(),
                groupId, "БИСТ-22-1", null
        );
        AdminHistory.Player player = new AdminHistory.Player(studentId, "Иванов Иван", groupId, "БИСТ-22-1");

        when(scoreAdjustmentRepository.findAll(any(Specification.class), any(Pageable.class)))
                .thenReturn(new PageImpl<>(List.of(adj), PageRequest.of(0, 100), 1));
        when(scoreAdjustmentMapper.mappingList(List.of(adj))).thenReturn(List.of(mapped));
        when(scoreAdjustmentRepository.historyPlayers()).thenReturn(List.of(player));

        ScoreAdjustmentHistoryFilter filter = new ScoreAdjustmentHistoryFilter(
                null, null, null, null, null,
                ScoreAdjustmentHistoryFilter.Direction.NEGATIVE,
                ScoreAdjustmentHistoryFilter.Order.POINTS_ASC,
                2
        );
        AdminScoreAdjustmentHistoryResponse response = service.getHistory(filter);

        ArgumentCaptor<Pageable> pageableCaptor = ArgumentCaptor.forClass(Pageable.class);
        verify(scoreAdjustmentRepository).findAll(any(Specification.class), pageableCaptor.capture());
        Pageable captured = pageableCaptor.getValue();
        assertEquals(2, captured.getPageNumber());
        assertEquals(100, captured.getPageSize());
        Sort.Order pointsOrder = captured.getSort().getOrderFor("points");
        assertEquals(Sort.Direction.ASC, pointsOrder.getDirection());

        assertEquals(1, response.items().size());
        assertEquals(1L, response.historyInfo().total());
        assertEquals(100, response.historyInfo().pageSize());
        assertEquals(1, response.historyInfo().players().size());
    }

    @Test
    void pageRequestClampsNegativePageAndSupportsAllOrders() {
        var oldest = AdminScoreAdjustmentService.pageRequest(new ScoreAdjustmentHistoryFilter(
                null, null, null, null, null, null, ScoreAdjustmentHistoryFilter.Order.OLDEST, -5
        ));
        assertEquals(0, oldest.getPageNumber());
        assertEquals(Sort.Direction.ASC, oldest.getSort().getOrderFor("createdAt").getDirection());

        var desc = AdminScoreAdjustmentService.pageRequest(new ScoreAdjustmentHistoryFilter(
                null, null, null, null, null, null, ScoreAdjustmentHistoryFilter.Order.POINTS_DESC, 1
        ));
        assertEquals(1, desc.getPageNumber());
        assertEquals(Sort.Direction.DESC, desc.getSort().getOrderFor("points").getDirection());
    }

    @Test
    void mapperPopulatesGroupAndCompetitionTitle() {
        UUID studentId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        UUID groupId = UUID.randomUUID();
        UUID compId = UUID.randomUUID();
        AcademicGroup group = AcademicGroup.builder().id(groupId).name("БИСТ-22-1").build();
        Student student = Student.builder()
                .id(studentId)
                .userId(userId)
                .firstName("Иван")
                .lastName("Иванов")
                .academicGroup(group)
                .build();
        User user = User.builder().id(userId).username("ivan_u").build();
        Competition comp = Competition.builder().id(compId).title("Весна CTF").build();
        ScoreAdjustment adj = ScoreAdjustment.builder()
                .id(UUID.randomUUID())
                .studentId(studentId)
                .competitionId(compId)
                .points(15)
                .reason("Бонус")
                .createdAt(Instant.now())
                .build();

        when(studentRepository.findAllWithAcademicGroupByIdIn(any())).thenReturn(List.of(student));
        when(userRepository.findAllById(any())).thenReturn(List.of(user));
        when(competitionRepository.findAllById(any())).thenReturn(List.of(comp));

        ScoreAdjustmentResponse.Mapper mapper =
                new ScoreAdjustmentResponse.Mapper(studentRepository, userRepository, competitionRepository);
        List<ScoreAdjustmentResponse> mapped = mapper.mappingList(List.of(adj));

        assertEquals(1, mapped.size());
        ScoreAdjustmentResponse r = mapped.get(0);
        assertEquals(groupId, r.groupId());
        assertEquals("БИСТ-22-1", r.groupName());
        assertEquals("Весна CTF", r.competitionTitle());
        assertEquals("ivan_u", r.username());
    }
}
