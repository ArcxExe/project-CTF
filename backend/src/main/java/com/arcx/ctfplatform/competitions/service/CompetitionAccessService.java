package com.arcx.ctfplatform.competitions.service;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.common.visibility.AudienceScope;
import com.arcx.ctfplatform.competitions.dto.RequiredTestAccessDto;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;
import com.arcx.ctfplatform.tests.entity.Test;
import com.arcx.ctfplatform.tests.entity.TestStatus;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;

@Service
public class CompetitionAccessService {

    public static final String ACCESS_DENIED_MESSAGE =
            "Competition access requires passing prerequisite tests";

    private static final Comparator<Test> REQUIRED_TEST_ORDER = Comparator
            .comparing(Test::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder()))
            .thenComparing(Test::getTitle, Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER))
            .thenComparing(Test::getId, Comparator.nullsLast(Comparator.naturalOrder()));

    private final TestRepository testRepository;
    private final QuizAttemptRepository quizAttemptRepository;

    @Autowired
    public CompetitionAccessService(
            @Autowired(required = false) TestRepository testRepository,
            @Autowired(required = false) QuizAttemptRepository quizAttemptRepository
    ) {
        this.testRepository = testRepository;
        this.quizAttemptRepository = quizAttemptRepository;
    }

    public record CompetitionAccessStatus(
            boolean accessLocked,
            List<RequiredTestAccessDto> requiredTests
    ) {
        public static final CompetitionAccessStatus UNLOCKED =
                new CompetitionAccessStatus(false, Collections.emptyList());

        public boolean unlocked() {
            return !accessLocked;
        }
    }

    public Map<UUID, CompetitionAccessStatus> evaluateAll(
            Collection<Competition> competitions,
            Student student,
            AudienceScope.StudentAudience audience
    ) {
        return evaluateAll(competitions, student, audience, testRepository, quizAttemptRepository);
    }

    public CompetitionAccessStatus evaluate(
            Competition competition,
            Student student,
            AudienceScope.StudentAudience audience
    ) {
        if (competition == null || competition.getId() == null) {
            return CompetitionAccessStatus.UNLOCKED;
        }
        return evaluateAll(List.of(competition), student, audience)
                .getOrDefault(competition.getId(), CompetitionAccessStatus.UNLOCKED);
    }

    public boolean isCompetitionUnlocked(
            Competition competition,
            Student student,
            AudienceScope.StudentAudience audience
    ) {
        return evaluate(competition, student, audience).unlocked();
    }

    public static Map<UUID, CompetitionAccessStatus> evaluateAll(
            Collection<Competition> competitions,
            Student student,
            AudienceScope.StudentAudience audience,
            TestRepository testRepository,
            QuizAttemptRepository quizAttemptRepository
    ) {
        if (competitions == null || competitions.isEmpty() || testRepository == null) {
            return Collections.emptyMap();
        }
        Set<UUID> compIds = collectCompetitionIds(competitions);
        if (compIds.isEmpty()) {
            return Collections.emptyMap();
        }

        List<Test> publishedTests = safeList(testRepository.findAllByStatus(TestStatus.PUBLISHED));
        List<Test> matchingRequiredTests = filterRequiredTests(publishedTests, compIds, audience);
        if (matchingRequiredTests.isEmpty()) {
            Map<UUID, CompetitionAccessStatus> unlocked = new HashMap<>();
            for (UUID compId : compIds) {
                unlocked.put(compId, CompetitionAccessStatus.UNLOCKED);
            }
            return unlocked;
        }

        List<QuizAttempt> studentAttempts =
                (student != null && student.getId() != null && quizAttemptRepository != null)
                        ? safeList(quizAttemptRepository.findAllByStudentId(student.getId()))
                        : Collections.emptyList();
        return evaluateFromMatchingTests(compIds, matchingRequiredTests, studentAttempts);
    }

    public static Map<UUID, CompetitionAccessStatus> evaluateFromData(
            Collection<Competition> competitions,
            List<Test> publishedTests,
            List<QuizAttempt> studentAttempts,
            AudienceScope.StudentAudience audience
    ) {
        if (competitions == null || competitions.isEmpty()) {
            return Collections.emptyMap();
        }
        Set<UUID> compIds = collectCompetitionIds(competitions);
        if (compIds.isEmpty()) {
            return Collections.emptyMap();
        }
        List<Test> matchingRequiredTests = filterRequiredTests(safeList(publishedTests), compIds, audience);
        return evaluateFromMatchingTests(compIds, matchingRequiredTests, safeList(studentAttempts));
    }

    private static Map<UUID, CompetitionAccessStatus> evaluateFromMatchingTests(
            Set<UUID> compIds,
            List<Test> matchingRequiredTests,
            List<QuizAttempt> studentAttempts
    ) {
        Map<UUID, List<Test>> requiredByCompId = new HashMap<>();
        for (Test test : matchingRequiredTests) {
            requiredByCompId.computeIfAbsent(test.getCompetitionId(), ignored -> new ArrayList<>()).add(test);
        }

        Map<UUID, List<QuizAttempt>> attemptsByQuizId = new HashMap<>();
        for (QuizAttempt attempt : studentAttempts) {
            if (attempt != null && attempt.getQuizId() != null) {
                attemptsByQuizId.computeIfAbsent(attempt.getQuizId(), ignored -> new ArrayList<>()).add(attempt);
            }
        }

        Map<UUID, CompetitionAccessStatus> result = new HashMap<>();
        for (UUID compId : compIds) {
            List<Test> reqTests = requiredByCompId.get(compId);
            if (reqTests == null || reqTests.isEmpty()) {
                result.put(compId, CompetitionAccessStatus.UNLOCKED);
                continue;
            }
            reqTests.sort(REQUIRED_TEST_ORDER);
            List<RequiredTestAccessDto> statuses = new ArrayList<>(reqTests.size());
            boolean locked = false;
            for (Test test : reqTests) {
                RequiredTestAccessDto dto = evaluateSingleTest(
                        test,
                        attemptsByQuizId.getOrDefault(test.getId(), Collections.emptyList())
                );
                statuses.add(dto);
                if (!dto.passed()) {
                    locked = true;
                }
            }
            result.put(compId, new CompetitionAccessStatus(locked, List.copyOf(statuses)));
        }
        return result;
    }

    private static RequiredTestAccessDto evaluateSingleTest(Test test, List<QuizAttempt> attempts) {
        int passingScore = test.getPassingScore() != null ? Math.max(0, test.getPassingScore()) : 0;
        boolean hasCompleted = false;
        Double bestCompletedScore = null;
        boolean hasPendingReview = false;
        boolean hasInProgress = false;

        for (QuizAttempt attempt : attempts) {
            if (attempt == null || attempt.getStatus() == null) {
                continue;
            }
            if (attempt.getStatus() == QuizAttemptStatus.COMPLETED) {
                hasCompleted = true;
                double score = attempt.getScore() != null ? attempt.getScore() : 0.0;
                if (bestCompletedScore == null || score > bestCompletedScore) {
                    bestCompletedScore = score;
                }
            } else if (attempt.getStatus() == QuizAttemptStatus.PENDING_REVIEW) {
                hasPendingReview = true;
            } else if (attempt.getStatus() == QuizAttemptStatus.IN_PROGRESS) {
                hasInProgress = true;
            }
        }

        boolean passed = hasCompleted && bestCompletedScore != null && bestCompletedScore >= passingScore;
        String attemptStatus;
        if (passed) {
            attemptStatus = QuizAttemptStatus.COMPLETED.name();
        } else if (hasPendingReview) {
            attemptStatus = QuizAttemptStatus.PENDING_REVIEW.name();
        } else if (hasInProgress) {
            attemptStatus = QuizAttemptStatus.IN_PROGRESS.name();
        } else if (hasCompleted) {
            attemptStatus = QuizAttemptStatus.COMPLETED.name();
        } else {
            attemptStatus = "NOT_STARTED";
        }

        return new RequiredTestAccessDto(
                test.getId(),
                test.getTitle(),
                passingScore,
                hasCompleted ? bestCompletedScore : null,
                attemptStatus,
                passed
        );
    }

    private static Set<UUID> collectCompetitionIds(Collection<Competition> competitions) {
        Set<UUID> compIds = new HashSet<>();
        for (Competition competition : competitions) {
            if (competition != null && competition.getId() != null) {
                compIds.add(competition.getId());
            }
        }
        return compIds;
    }

    private static List<Test> filterRequiredTests(
            List<Test> publishedTests,
            Set<UUID> compIds,
            AudienceScope.StudentAudience audience
    ) {
        AudienceScope.StudentAudience effectiveAudience =
                audience != null ? audience : AudienceScope.StudentAudience.NONE;
        List<Test> matching = new ArrayList<>();
        for (Test test : publishedTests) {
            if (test == null || test.getId() == null) {
                continue;
            }
            if (test.getStatus() != TestStatus.PUBLISHED || !test.isRequiredForCtfAccess()) {
                continue;
            }
            if (test.getCompetitionId() == null || !compIds.contains(test.getCompetitionId())) {
                continue;
            }
            if (!AudienceScope.isTestVisibleToStudent(test, effectiveAudience)) {
                continue;
            }
            matching.add(test);
        }
        return matching;
    }

    private static <T> List<T> safeList(List<T> items) {
        return items == null ? Collections.emptyList() : items.stream().filter(Objects::nonNull).toList();
    }
}
