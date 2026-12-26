package com.arcx.ctfplatform.academic.service;

import com.arcx.ctfplatform.academic.dto.AdminProgressResponse;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.attempts.entity.Attempt;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.common.visibility.AudienceScope;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;
import com.arcx.ctfplatform.competitions.repository.CompetitionRepository;
import com.arcx.ctfplatform.modifiers.entity.PromoCodeClaim;
import com.arcx.ctfplatform.modifiers.entity.ScoreAdjustment;
import com.arcx.ctfplatform.modifiers.repository.PromoCodeClaimRepository;
import com.arcx.ctfplatform.modifiers.repository.ScoreAdjustmentRepository;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.Test;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class AdminProgressService {

    private final StudentRepository studentRepository;
    private final UserRepository userRepository;
    private final AcademicGroupRepository academicGroupRepository;
    private final AttemptRepository attemptRepository;
    private final QuizAttemptRepository quizAttemptRepository;
    private final TestRepository testRepository;
    private final PromoCodeClaimRepository promoCodeClaimRepository;
    private final ScoreAdjustmentRepository scoreAdjustmentRepository;
    private final CompetitionRepository competitionRepository;

    @Transactional(readOnly = true)
    public List<AdminProgressResponse> getAdminProgress() {
        List<Student> allStudents = studentRepository.findAll();
        List<User> allUsers = userRepository.findAll();
        Map<UUID, String> userIdToUsername = allUsers.stream()
                .collect(Collectors.toMap(
                        User::getId,
                        u -> u.getUsername() != null ? u.getUsername() : u.getEmail(),
                        (a, b) -> a
                ));

        List<AcademicGroup> allGroups = academicGroupRepository.findAll();
        Map<UUID, AcademicGroup> groupMap = allGroups.stream()
                .collect(Collectors.toMap(AcademicGroup::getId, g -> g, (a, b) -> a));
        Map<UUID, String> groupIdToGroupName = allGroups.stream()
                .collect(Collectors.toMap(AcademicGroup::getId, AcademicGroup::getName, (a, b) -> a));

        List<Competition> competitions = competitionRepository.findAll();

        List<Attempt> allAttempts = attemptRepository.findAll();
        Map<UUID, List<Attempt>> attemptsByStudent = allAttempts.stream()
                .collect(Collectors.groupingBy(Attempt::getStudentId));

        List<QuizAttempt> allQuizAttempts = quizAttemptRepository.findAll();
        Map<UUID, List<QuizAttempt>> quizAttemptsByStudent = allQuizAttempts.stream()
                .collect(Collectors.groupingBy(QuizAttempt::getStudentId));
        List<Test> allTests = testRepository.findAll();
        Map<UUID, Test> testMap = allTests.stream()
                .collect(Collectors.toMap(Test::getId, t -> t, (a, b) -> a));
        List<Object[]> competitionTaskPoolRows = competitionRepository.findAllCompetitionTaskPools();
        List<Object[]> testTaskIdRows = testRepository.findAllTestTaskIds();
        Map<AudienceScope.StudentAudience, List<Competition>> compsByAudience = new HashMap<>();
        Map<AudienceScope.StudentAudience, StudentScoreCalculator.CompetitionTaskScope> taskScopeByAudience = new HashMap<>();

        List<PromoCodeClaim> allClaims = promoCodeClaimRepository.findAllWithPromoCode();
        Map<UUID, List<PromoCodeClaim>> claimsByStudent = allClaims.stream()
                .filter(c -> c.getStudentId() != null)
                .collect(Collectors.groupingBy(PromoCodeClaim::getStudentId));

        List<ScoreAdjustment> allAdjustments = scoreAdjustmentRepository.findAll();
        Map<UUID, List<ScoreAdjustment>> adjustmentsByStudent = allAdjustments.stream()
                .collect(Collectors.groupingBy(ScoreAdjustment::getStudentId));

        List<AdminProgressResponse> responses = new ArrayList<>();

        for (Student student : allStudents) {
            UUID studentId = student.getId();
            AudienceScope.StudentAudience studentAudience = AudienceScope.resolveFromStudent(student, groupMap);
            List<Competition> studentCompetitions = compsByAudience.computeIfAbsent(
                    studentAudience,
                    aud -> competitions.stream()
                            .filter(Objects::nonNull)
                            .filter(c -> c.getStatus() != CompetitionStatus.DRAFT && !c.isTestMode())
                            .filter(c -> AudienceScope.isCompetitionVisibleToStudent(c, aud))
                            .toList()
            );
            StudentScoreCalculator.CompetitionTaskScope taskScope = taskScopeByAudience.computeIfAbsent(
                    studentAudience,
                    aud -> StudentScoreCalculator.buildMultiCompetitionTaskScope(
                            studentCompetitions,
                            competitions,
                            allTests,
                            competitionTaskPoolRows,
                            testTaskIdRows
                    )
            );

            List<Attempt> attempts = StudentScoreCalculator.filterRelevantAttempts(
                    attemptsByStudent.getOrDefault(studentId, Collections.emptyList()),
                    taskScope
            );
            List<QuizAttempt> quizzes = quizAttemptsByStudent.getOrDefault(studentId, Collections.emptyList());
            List<PromoCodeClaim> claims = claimsByStudent.getOrDefault(studentId, Collections.emptyList());
            List<ScoreAdjustment> adjustments = adjustmentsByStudent.getOrDefault(studentId, Collections.emptyList());

            int studentCtfNorm = AcademicGroup.resolveStudentCtfNorm(student, groupMap);
            StudentScoreCalculator.CtfScoreResult ctfResult = StudentScoreCalculator.calculateSummedCtfScore(
                    student,
                    attempts,
                    quizzes,
                    testMap,
                    studentCompetitions,
                    studentAudience,
                    taskScope,
                    claims,
                    adjustments,
                    studentCtfNorm
            );

            int attemptsCount = attempts.size();
            String username = student.getUserId() != null
                    ? userIdToUsername.getOrDefault(student.getUserId(), "Unknown")
                    : "Unknown";
            boolean hasName = (student.getLastName() != null && !student.getLastName().isBlank())
                    || (student.getFirstName() != null && !student.getFirstName().isBlank())
                    || (student.getMiddleName() != null && !student.getMiddleName().isBlank());
            String fullName = hasName
                    ? student.getFullName()
                    : (!"Unknown".equals(username) ? username : student.getFullName());
            String groupName = student.getGroupId() != null
                    ? groupIdToGroupName.getOrDefault(student.getGroupId(), "Без группы")
                    : "Без группы";

            responses.add(new AdminProgressResponse(
                    studentId,
                    username,
                    fullName,
                    groupName,
                    ctfResult.ctfScore(),
                    ctfResult.solvedCount(),
                    attemptsCount
            ));
        }

        return responses;
    }
}
