package com.arcx.ctfplatform.competitions.service;

import com.arcx.ctfplatform.academic.entity.AcademicFlow;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.common.visibility.AudienceScope;
import com.arcx.ctfplatform.common.visibility.VisibilityScope;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;
import com.arcx.ctfplatform.competitions.service.CompetitionAccessService.CompetitionAccessStatus;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;
import com.arcx.ctfplatform.tests.entity.TestStatus;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class CompetitionAccessServiceTest {

    @Mock
    private TestRepository testRepository;
    @Mock
    private QuizAttemptRepository quizAttemptRepository;

    @Test
    @DisplayName("Competition is unlocked and quizAttemptRepository is not queried when no required tests exist")
    void unlockedWhenNoRequiredTests() {
        UUID compId = UUID.randomUUID();
        Competition comp = Competition.builder().id(compId).title("Open CTF").status(CompetitionStatus.ACTIVE).build();
        com.arcx.ctfplatform.tests.entity.Test optionalTest = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(UUID.randomUUID())
                .competitionId(compId)
                .title("Optional Test")
                .status(TestStatus.PUBLISHED)
                .requiredForCtfAccess(false)
                .passingScore(50)
                .build();

        when(testRepository.findAllByStatus(TestStatus.PUBLISHED)).thenReturn(List.of(optionalTest));

        CompetitionAccessService service = new CompetitionAccessService(testRepository, quizAttemptRepository);
        CompetitionAccessStatus status = service.evaluate(comp, student(UUID.randomUUID(), null), AudienceScope.StudentAudience.NONE);

        assertFalse(status.accessLocked());
        assertTrue(status.unlocked());
        assertTrue(status.requiredTests().isEmpty());
        verifyNoInteractions(quizAttemptRepository);
    }

    @Test
    @DisplayName("Locks competition for NOT_STARTED, IN_PROGRESS, PENDING_REVIEW, and COMPLETED below passing score")
    void locksForIncompleteOrFailedRequiredTest() {
        UUID compId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID testId = UUID.randomUUID();
        Competition comp = Competition.builder().id(compId).title("Gated CTF").status(CompetitionStatus.ACTIVE).build();
        com.arcx.ctfplatform.tests.entity.Test reqTest = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(testId)
                .competitionId(compId)
                .title("Entry Test")
                .status(TestStatus.PUBLISHED)
                .requiredForCtfAccess(true)
                .passingScore(50)
                .build();

        Student student = student(studentId, null);
        when(testRepository.findAllByStatus(TestStatus.PUBLISHED)).thenReturn(List.of(reqTest));
        CompetitionAccessService service = new CompetitionAccessService(testRepository, quizAttemptRepository);

        when(quizAttemptRepository.findAllByStudentId(studentId)).thenReturn(List.of());
        CompetitionAccessStatus notStarted = service.evaluate(comp, student, AudienceScope.StudentAudience.NONE);
        assertTrue(notStarted.accessLocked());
        assertEquals("NOT_STARTED", notStarted.requiredTests().get(0).attemptStatus());
        assertNull(notStarted.requiredTests().get(0).bestScore());

        when(quizAttemptRepository.findAllByStudentId(studentId)).thenReturn(List.of(
                QuizAttempt.builder().quizId(testId).studentId(studentId).status(QuizAttemptStatus.IN_PROGRESS).score(100.0).build()
        ));
        CompetitionAccessStatus inProgress = service.evaluate(comp, student, AudienceScope.StudentAudience.NONE);
        assertTrue(inProgress.accessLocked());
        assertEquals("IN_PROGRESS", inProgress.requiredTests().get(0).attemptStatus());
        assertNull(inProgress.requiredTests().get(0).bestScore());

        when(quizAttemptRepository.findAllByStudentId(studentId)).thenReturn(List.of(
                QuizAttempt.builder().quizId(testId).studentId(studentId).status(QuizAttemptStatus.PENDING_REVIEW).score(80.0).build()
        ));
        CompetitionAccessStatus pending = service.evaluate(comp, student, AudienceScope.StudentAudience.NONE);
        assertTrue(pending.accessLocked());
        assertEquals("PENDING_REVIEW", pending.requiredTests().get(0).attemptStatus());
        assertNull(pending.requiredTests().get(0).bestScore());

        when(quizAttemptRepository.findAllByStudentId(studentId)).thenReturn(List.of(
                QuizAttempt.builder().quizId(testId).studentId(studentId).status(QuizAttemptStatus.COMPLETED).score(49.5).build()
        ));
        CompetitionAccessStatus decimalFail = service.evaluate(comp, student, AudienceScope.StudentAudience.NONE);
        assertTrue(decimalFail.accessLocked());
        assertEquals("COMPLETED", decimalFail.requiredTests().get(0).attemptStatus());
        assertEquals(49.5, decimalFail.requiredTests().get(0).bestScore());
        assertFalse(decimalFail.requiredTests().get(0).passed());
    }

    @Test
    @DisplayName("Unlocks when COMPLETED score meets or exceeds passingScore (including passingScore=0)")
    void unlocksOnPassingScore() {
        UUID compId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID testId = UUID.randomUUID();
        Competition comp = Competition.builder().id(compId).title("Gated CTF").status(CompetitionStatus.ACTIVE).build();
        com.arcx.ctfplatform.tests.entity.Test reqTest = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(testId)
                .competitionId(compId)
                .title("Zero Threshold Test")
                .status(TestStatus.PUBLISHED)
                .requiredForCtfAccess(true)
                .passingScore(0)
                .build();
        Student student = student(studentId, null);

        when(testRepository.findAllByStatus(TestStatus.PUBLISHED)).thenReturn(List.of(reqTest));
        CompetitionAccessService service = new CompetitionAccessService(testRepository, quizAttemptRepository);

        when(quizAttemptRepository.findAllByStudentId(studentId)).thenReturn(List.of());
        assertTrue(service.evaluate(comp, student, AudienceScope.StudentAudience.NONE).accessLocked());

        when(quizAttemptRepository.findAllByStudentId(studentId)).thenReturn(List.of(
                QuizAttempt.builder().quizId(testId).studentId(studentId).status(QuizAttemptStatus.COMPLETED).score(0.0).build()
        ));
        CompetitionAccessStatus passed = service.evaluate(comp, student, AudienceScope.StudentAudience.NONE);
        assertFalse(passed.accessLocked());
        assertTrue(passed.requiredTests().get(0).passed());
        assertEquals(0.0, passed.requiredTests().get(0).bestScore());
    }

    @Test
    @DisplayName("Requires passing ALL visible published required tests")
    void requiresAllRequiredTestsPassed() {
        UUID compId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID t1 = UUID.randomUUID();
        UUID t2 = UUID.randomUUID();
        Competition comp = Competition.builder().id(compId).title("Multi Gate CTF").status(CompetitionStatus.ACTIVE).build();
        com.arcx.ctfplatform.tests.entity.Test req1 = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(t1).competitionId(compId).title("Test A").status(TestStatus.PUBLISHED).requiredForCtfAccess(true).passingScore(50).build();
        com.arcx.ctfplatform.tests.entity.Test req2 = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(t2).competitionId(compId).title("Test B").status(TestStatus.PUBLISHED).requiredForCtfAccess(true).passingScore(60).build();
        Student student = student(studentId, null);

        when(testRepository.findAllByStatus(TestStatus.PUBLISHED)).thenReturn(List.of(req1, req2));
        CompetitionAccessService service = new CompetitionAccessService(testRepository, quizAttemptRepository);

        when(quizAttemptRepository.findAllByStudentId(studentId)).thenReturn(List.of(
                QuizAttempt.builder().quizId(t1).studentId(studentId).status(QuizAttemptStatus.COMPLETED).score(55.0).build()
        ));
        CompetitionAccessStatus partial = service.evaluate(comp, student, AudienceScope.StudentAudience.NONE);
        assertTrue(partial.accessLocked());
        assertEquals(2, partial.requiredTests().size());
        assertTrue(partial.requiredTests().get(0).passed());
        assertFalse(partial.requiredTests().get(1).passed());

        when(quizAttemptRepository.findAllByStudentId(studentId)).thenReturn(List.of(
                QuizAttempt.builder().quizId(t1).studentId(studentId).status(QuizAttemptStatus.COMPLETED).score(55.0).build(),
                QuizAttempt.builder().quizId(t2).studentId(studentId).status(QuizAttemptStatus.COMPLETED).score(60.0).build()
        ));
        CompetitionAccessStatus complete = service.evaluate(comp, student, AudienceScope.StudentAudience.NONE);
        assertFalse(complete.accessLocked());
        assertTrue(complete.requiredTests().stream().allMatch(t -> t.passed()));
    }

    @Test
    @DisplayName("Ignores DRAFT/ARCHIVED required tests and respects AudienceScope targeting")
    void ignoresNonPublishedAndOtherAudienceTests() {
        UUID compId = UUID.randomUUID();
        UUID flowId = UUID.randomUUID();
        UUID otherGroupId = UUID.randomUUID();
        AcademicFlow flow = AcademicFlow.builder().id(flowId).name("Flow 1").build();
        AcademicGroup g1 = AcademicGroup.builder().id(UUID.randomUUID()).name("G1").academicFlow(flow).build();
        AcademicGroup g2 = AcademicGroup.builder().id(otherGroupId).name("G2").build();
        Student s1 = student(UUID.randomUUID(), g1);
        Student s2 = student(UUID.randomUUID(), g2);

        Competition comp = Competition.builder().id(compId).title("Scoped Gate CTF").status(CompetitionStatus.ACTIVE).build();
        com.arcx.ctfplatform.tests.entity.Test draft = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(UUID.randomUUID()).competitionId(compId).title("Draft").status(TestStatus.DRAFT).requiredForCtfAccess(true).build();
        com.arcx.ctfplatform.tests.entity.Test targeted = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(UUID.randomUUID()).competitionId(compId).title("Flow 1 Only").status(TestStatus.PUBLISHED)
                .requiredForCtfAccess(true).passingScore(50)
                .visibilityScope(VisibilityScope.TARGETED).targetFlows(Set.of(flow)).build();

        Map<UUID, CompetitionAccessStatus> forS1 = CompetitionAccessService.evaluateFromData(
                List.of(comp), List.of(draft, targeted), List.of(), AudienceScope.resolveFromStudent(s1, null));
        Map<UUID, CompetitionAccessStatus> forS2 = CompetitionAccessService.evaluateFromData(
                List.of(comp), List.of(draft, targeted), List.of(), AudienceScope.resolveFromStudent(s2, null));

        assertTrue(forS1.get(compId).accessLocked());
        assertEquals(1, forS1.get(compId).requiredTests().size());
        assertFalse(forS2.get(compId).accessLocked());
        assertTrue(forS2.get(compId).requiredTests().isEmpty());
    }

    @Test
    @DisplayName("Null student still evaluates ALL-scoped required tests as locked")
    void nullStudentLockedByAllScopedTest() {
        UUID compId = UUID.randomUUID();
        Competition comp = Competition.builder().id(compId).title("All Gate CTF").status(CompetitionStatus.ACTIVE).build();
        com.arcx.ctfplatform.tests.entity.Test allTest = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(UUID.randomUUID()).competitionId(compId).title("All Entry").status(TestStatus.PUBLISHED)
                .requiredForCtfAccess(true).passingScore(50).visibilityScope(VisibilityScope.ALL).build();

        when(testRepository.findAllByStatus(TestStatus.PUBLISHED)).thenReturn(List.of(allTest));
        CompetitionAccessService service = new CompetitionAccessService(testRepository, quizAttemptRepository);

        CompetitionAccessStatus status = service.evaluate(comp, null, AudienceScope.StudentAudience.NONE);
        assertTrue(status.accessLocked());
        verifyNoInteractions(quizAttemptRepository);
    }

    @Test
    @DisplayName("Latest completed attempt overwrites previous passing score for CTF access")
    void latestCompletedAttemptControlsCtfAccess() {
        UUID compId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID testId = UUID.randomUUID();
        Competition comp = Competition.builder().id(compId).title("Gated CTF").status(CompetitionStatus.ACTIVE).build();
        com.arcx.ctfplatform.tests.entity.Test reqTest = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(testId).competitionId(compId).title("Entry Test").status(TestStatus.PUBLISHED)
                .requiredForCtfAccess(true).passingScore(50).maxAttempts(2).build();
        Student student = student(studentId, null);

        when(testRepository.findAllByStatus(TestStatus.PUBLISHED)).thenReturn(List.of(reqTest));
        when(quizAttemptRepository.findAllByStudentId(studentId)).thenReturn(List.of(
                QuizAttempt.builder().quizId(testId).studentId(studentId).attemptNumber(1)
                        .status(QuizAttemptStatus.COMPLETED).score(70.0).build(),
                QuizAttempt.builder().quizId(testId).studentId(studentId).attemptNumber(2)
                        .status(QuizAttemptStatus.COMPLETED).score(30.0).build()
        ));

        CompetitionAccessService service = new CompetitionAccessService(testRepository, quizAttemptRepository);
        CompetitionAccessStatus status = service.evaluate(comp, student, AudienceScope.StudentAudience.NONE);
        assertTrue(status.accessLocked());
        assertEquals(30.0, status.requiredTests().get(0).bestScore());
        assertFalse(status.requiredTests().get(0).passed());
    }

    private static Student student(UUID id, AcademicGroup group) {
        return Student.builder()
                .id(id)
                .academicGroup(group)
                .status(StudentStatus.ACTIVE)
                .build();
    }
}
