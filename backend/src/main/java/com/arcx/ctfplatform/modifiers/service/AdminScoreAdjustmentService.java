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
import com.arcx.ctfplatform.common.visibility.AudienceScope;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;
import com.arcx.ctfplatform.competitions.repository.CompetitionRepository;
import com.arcx.ctfplatform.lottery.dto.AdminHistory;
import com.arcx.ctfplatform.modifiers.dto.AdminScoreAdjustmentHistoryResponse;
import com.arcx.ctfplatform.modifiers.dto.ScoreAdjustmentHistoryFilter;
import com.arcx.ctfplatform.modifiers.dto.ScoreAdjustmentResponse;
import com.arcx.ctfplatform.modifiers.dto.StudentCtfBalanceResponse;
import com.arcx.ctfplatform.modifiers.entity.PromoCodeClaim;
import com.arcx.ctfplatform.modifiers.entity.ScoreAdjustment;
import com.arcx.ctfplatform.modifiers.repository.PromoCodeClaimRepository;
import com.arcx.ctfplatform.modifiers.repository.ScoreAdjustmentRepository;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.Test;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class AdminScoreAdjustmentService {

    private static final int PAGE_SIZE = 100;

    private final ScoreAdjustmentRepository scoreAdjustmentRepository;
    private final StudentRepository studentRepository;
    private final AcademicGroupRepository academicGroupRepository;
    private final CompetitionRepository competitionRepository;
    private final AttemptRepository attemptRepository;
    private final QuizAttemptRepository quizAttemptRepository;
    private final TestRepository testRepository;
    private final PromoCodeClaimRepository promoCodeClaimRepository;
    private final IMapping<ScoreAdjustment, ScoreAdjustmentResponse> scoreAdjustmentMapper;

    @Transactional(readOnly = true)
    public AdminScoreAdjustmentHistoryResponse getHistory(ScoreAdjustmentHistoryFilter rawFilter) {
        ScoreAdjustmentHistoryFilter filter = rawFilter != null ? rawFilter : ScoreAdjustmentHistoryFilter.ALL;
        Specification<ScoreAdjustment> spec = matching(filter);
        PageRequest pageable = pageRequest(filter);
        Page<ScoreAdjustment> page = scoreAdjustmentRepository.findAll(spec, pageable);
        List<ScoreAdjustmentResponse> items = scoreAdjustmentMapper.mappingList(page.getContent());
        List<AdminHistory.Player> players = scoreAdjustmentRepository.historyPlayers();
        AdminHistory historyInfo = new AdminHistory(
                page.getTotalElements(),
                page.getSize(),
                players != null ? players : Collections.emptyList()
        );
        return new AdminScoreAdjustmentHistoryResponse(
                items != null ? items : Collections.emptyList(),
                historyInfo
        );
    }

    @Transactional(readOnly = true)
    public StudentCtfBalanceResponse getStudentBalance(UUID studentId, UUID competitionId) {
        Student student = studentRepository.findByIdWithAcademicGroup(studentId)
                .or(() -> studentRepository.findById(studentId))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Студент не найден"));

        if (student.getStatus() == StudentStatus.DISQUALIFIED) {
            return new StudentCtfBalanceResponse(student.getId(), competitionId, 0, 0, 0, true);
        }

        List<Attempt> attempts = safeList(attemptRepository.findAllByStudentId(student.getId()));
        List<QuizAttempt> quizzes = safeList(quizAttemptRepository.findAllByStudentId(student.getId()));
        List<Test> allTests = safeList(testRepository.findAll());
        Map<UUID, Test> testMap = allTests.stream()
                .filter(t -> t != null && t.getId() != null)
                .collect(Collectors.toMap(Test::getId, Function.identity(), (a, b) -> a));
        List<PromoCodeClaim> claims = safeList(promoCodeClaimRepository.findAllByStudentIdWithPromoCode(student.getId()));
        List<ScoreAdjustment> adjustments = safeList(scoreAdjustmentRepository.findAllByStudentId(student.getId()));

        List<Competition> competitions = safeList(competitionRepository.findAll());
        List<Object[]> competitionTaskPoolRows = safeList(competitionRepository.findAllCompetitionTaskPools());
        List<Object[]> testTaskIdRows = safeList(testRepository.findAllTestTaskIds());

        Map<UUID, AcademicGroup> groupMap = safeList(academicGroupRepository.findAll()).stream()
                .filter(g -> g != null && g.getId() != null)
                .collect(Collectors.toMap(AcademicGroup::getId, Function.identity(), (a, b) -> a));
        double ctfNorm = AcademicGroup.resolveStudentCtfNorm(student, groupMap);

        if (competitionId != null) {
            Competition targetComp = competitions.stream()
                    .filter(c -> c != null && competitionId.equals(c.getId()))
                    .findFirst()
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Соревнование не найдено"));

            StudentScoreCalculator.CompetitionTaskScope taskScope =
                    StudentScoreCalculator.buildTaskScope(targetComp, competitions, allTests, competitionTaskPoolRows, testTaskIdRows);
            StudentScoreCalculator.CtfScoreResult result = StudentScoreCalculator.calculateCtfScore(
                    student, attempts, quizzes, testMap, targetComp, taskScope, claims, adjustments, ctfNorm
            );
            int adjustmentsSum = StudentScoreCalculator.filterRelevantAdjustments(adjustments, targetComp).stream()
                    .mapToInt(a -> a.getPoints() != null ? a.getPoints() : 0)
                    .sum();
            return new StudentCtfBalanceResponse(
                    student.getId(),
                    competitionId,
                    result.rawCtfScore(),
                    result.ctfScore(),
                    adjustmentsSum,
                    false
            );
        }

        AudienceScope.StudentAudience studentAudience = AudienceScope.resolveFromStudent(student, groupMap);
        List<Competition> studentCompetitions = competitions.stream()
                .filter(Objects::nonNull)
                .filter(c -> c.getStatus() != CompetitionStatus.DRAFT && !c.isTestMode())
                .filter(c -> AudienceScope.isCompetitionVisibleToStudent(c, studentAudience))
                .toList();
        StudentScoreCalculator.CompetitionTaskScope taskScope =
                StudentScoreCalculator.buildMultiCompetitionTaskScope(
                        studentCompetitions, competitions, allTests, competitionTaskPoolRows, testTaskIdRows
                );
        StudentScoreCalculator.CtfScoreResult result = StudentScoreCalculator.calculateSummedCtfScore(
                student, attempts, quizzes, testMap, studentCompetitions, studentAudience, taskScope, claims, adjustments, ctfNorm
        );
        Set<UUID> studentCompIds = studentCompetitions.stream()
                .map(Competition::getId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        int adjustmentsSum = StudentScoreCalculator.filterRelevantAdjustments(adjustments, studentCompIds).stream()
                .mapToInt(a -> a.getPoints() != null ? a.getPoints() : 0)
                .sum();
        return new StudentCtfBalanceResponse(
                student.getId(),
                null,
                result.rawCtfScore(),
                result.ctfScore(),
                adjustmentsSum,
                false
        );
    }

    static PageRequest pageRequest(ScoreAdjustmentHistoryFilter filter) {
        int index = filter.page() == null ? 0 : Math.clamp(filter.page(), 0, Integer.MAX_VALUE / PAGE_SIZE);
        ScoreAdjustmentHistoryFilter.Order order =
                filter.order() != null ? filter.order() : ScoreAdjustmentHistoryFilter.Order.NEWEST;
        Sort tieBreak = Sort.by(Sort.Direction.DESC, "createdAt", "id");
        Sort sort = switch (order) {
            case NEWEST -> tieBreak;
            case OLDEST -> Sort.by(Sort.Direction.ASC, "createdAt", "id");
            case POINTS_DESC -> Sort.by(Sort.Direction.DESC, "points").and(tieBreak);
            case POINTS_ASC -> Sort.by(Sort.Direction.ASC, "points").and(tieBreak);
        };
        return PageRequest.of(index, PAGE_SIZE, sort);
    }

    static Specification<ScoreAdjustment> matching(ScoreAdjustmentHistoryFilter filter) {
        return (root, query, cb) -> {
            var result = cb.conjunction();
            if (filter.studentId() != null) {
                result = cb.and(result, cb.equal(root.get("studentId"), filter.studentId()));
            }
            if (filter.groupId() != null || Boolean.TRUE.equals(filter.ungrouped())) {
                var ids = query.subquery(UUID.class);
                var student = ids.from(Student.class);
                var group = student.get("academicGroup");
                ids.select(student.get("id")).where(filter.groupId() == null
                        ? cb.isNull(group)
                        : cb.equal(group.get("id"), filter.groupId()));
                result = cb.and(result, root.get("studentId").in(ids));
            }
            if (Boolean.TRUE.equals(filter.withoutCompetition())) {
                result = cb.and(result, cb.isNull(root.get("competitionId")));
            } else if (filter.competitionId() != null) {
                result = cb.and(result, cb.equal(root.get("competitionId"), filter.competitionId()));
            }
            if (filter.direction() == ScoreAdjustmentHistoryFilter.Direction.POSITIVE) {
                result = cb.and(result, cb.gt(root.get("points"), 0));
            } else if (filter.direction() == ScoreAdjustmentHistoryFilter.Direction.NEGATIVE) {
                result = cb.and(result, cb.lt(root.get("points"), 0));
            }
            return result;
        };
    }

    private static <T> List<T> safeList(List<T> list) {
        return list != null ? list : Collections.emptyList();
    }
}
