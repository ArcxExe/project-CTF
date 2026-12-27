package com.arcx.ctfplatform.academic.gradebook;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.GradingScale;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.academic.service.GradingService;
import com.arcx.ctfplatform.academic.service.StudentScoreCalculator;
import com.arcx.ctfplatform.attempts.entity.Attempt;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.common.util.SimpleXlsxUtil;
import com.arcx.ctfplatform.common.visibility.AudienceScope;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;
import com.arcx.ctfplatform.competitions.repository.CompetitionRepository;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService;
import com.arcx.ctfplatform.modifiers.entity.PromoCodeClaim;
import com.arcx.ctfplatform.modifiers.entity.ScoreAdjustment;
import com.arcx.ctfplatform.modifiers.repository.PromoCodeClaimRepository;
import com.arcx.ctfplatform.modifiers.repository.ScoreAdjustmentRepository;
import com.arcx.ctfplatform.notifications.entity.NotificationType;
import com.arcx.ctfplatform.notifications.event.NotificationEvent;
import com.arcx.ctfplatform.students.entity.lab.LabHistorySource;
import com.arcx.ctfplatform.students.entity.lab.StudentLab;
import com.arcx.ctfplatform.students.repository.lab.StudentLabRepository;
import com.arcx.ctfplatform.students.service.lab.LabScoreService;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizQuestion;
import com.arcx.ctfplatform.tests.entity.Test;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.QuizQuestionRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import com.arcx.ctfplatform.tests.service.KtScoreCalculator;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.repository.UserRepository;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.text.Collator;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class GradebookService {

    public static final int MAX_TOKEN_LENGTH = 64;

    public static final List<String> EXPORT_HEADERS = List.of(
            "№ п/п",
            "Пара",
            "ФИО студента",
            "ЛР 1",
            "ЛР 2",
            "ЛР 3",
            "ЛР 4",
            "ЛР 5",
            "ЛР 6",
            "ЛР 7",
            "ЛР 8",
            "Общее ЛР",
            "КТ 1",
            "КТ 2",
            "КТ 3",
            "КТ 4",
            "Общее КТ",
            "Итог баллов",
            "CTF",
            "Токен",
            "Успеваемость",
            "Оценка",
            "Экзамен",
            "Итоговая оценка"
    );

    private final StudentRepository studentRepository;
    private final AcademicGroupRepository academicGroupRepository;
    private final StudentLabRepository studentLabRepository;

    @Autowired(required = false)
    private ApplicationEventPublisher eventPublisher;

    public void setEventPublisher(ApplicationEventPublisher eventPublisher) {
        this.eventPublisher = eventPublisher;
    }
    private final LabScoreService labScoreService;
    private final GradingService gradingService;
    private final AttemptRepository attemptRepository;
    private final QuizAttemptRepository quizAttemptRepository;
    private final TestRepository testRepository;
    private final PromoCodeClaimRepository promoCodeClaimRepository;
    private final ScoreAdjustmentRepository scoreAdjustmentRepository;
    private final UserRepository userRepository;
    private final LeaderboardService leaderboardService;

    @Autowired(required = false)
    private QuizQuestionRepository quizQuestionRepository;

    @Autowired(required = false)
    private CompetitionRepository competitionRepository;

    @Autowired(required = false)
    private com.arcx.ctfplatform.audit.service.AuditService auditService;

    public void setQuizQuestionRepository(QuizQuestionRepository quizQuestionRepository) {
        this.quizQuestionRepository = quizQuestionRepository;
    }

    public void setCompetitionRepository(CompetitionRepository competitionRepository) {
        this.competitionRepository = competitionRepository;
    }

    public void setAuditService(com.arcx.ctfplatform.audit.service.AuditService auditService) {
        this.auditService = auditService;
    }

    @Transactional(readOnly = true)
    public List<GradebookRowDto> getGradebook(UUID groupId, UUID flowId) {
        List<Student> allStudents = studentRepository.findAll();
        List<Student> students = new ArrayList<>(allStudents);
        Map<UUID, AcademicGroup> groupMap = academicGroupRepository.findAll().stream()
                .collect(Collectors.toMap(AcademicGroup::getId, g -> g, (a, b) -> a));

        if (groupId != null) {
            students = students.stream()
                    .filter(s -> groupId.equals(s.getGroupId()))
                    .collect(Collectors.toCollection(ArrayList::new));
        } else if (flowId != null) {
            students = students.stream()
                    .filter(s -> {
                        if (s.getGroupId() == null) return false;
                        AcademicGroup g = groupMap.get(s.getGroupId());
                        return g != null && flowId.equals(g.getStreamId());
                    })
                    .collect(Collectors.toCollection(ArrayList::new));
        }

        sortStudentsAlphabetically(students);

        Map<UUID, List<Attempt>> attemptsByStudent = attemptRepository.findAll().stream()
                .collect(Collectors.groupingBy(Attempt::getStudentId));
        List<QuizAttempt> allQuizAttempts = quizAttemptRepository.findAll();
        Map<UUID, List<QuizAttempt>> quizzesByStudent = allQuizAttempts.stream()
                .collect(Collectors.groupingBy(QuizAttempt::getStudentId));
        List<Test> allTests = testRepository.findAll();
        Map<UUID, Test> testMap = allTests.stream()
                .collect(Collectors.toMap(Test::getId, t -> t, (a, b) -> a));
        List<QuizQuestion> allQuestions = quizQuestionRepository != null
                ? quizQuestionRepository.findAll()
                : Collections.emptyList();
        Map<UUID, Integer> questionPointsByTestId = KtScoreCalculator.computeQuestionMaxScores(allQuestions);
        Map<AudienceScope.StudentAudience, KtScoreCalculator.KtMaxProfile> ktMaxProfilesByAudience =
                KtScoreCalculator.computeMaxProfilesByAudience(
                        allStudents,
                        groupMap,
                        allTests,
                        allQuizAttempts,
                        questionPointsByTestId
                );
        KtScoreCalculator.KtMaxProfile defaultKtMaxProfile =
                ktMaxProfilesByAudience.get(AudienceScope.StudentAudience.NONE);

        List<Competition> competitions = competitionRepository != null
                ? competitionRepository.findAll()
                : Collections.emptyList();
        List<Object[]> competitionTaskPoolRows = competitionRepository != null
                ? competitionRepository.findAllCompetitionTaskPools()
                : Collections.emptyList();
        List<Object[]> testTaskIdRows = testRepository != null
                ? testRepository.findAllTestTaskIds()
                : Collections.emptyList();
        Map<AudienceScope.StudentAudience, List<Competition>> compsByAudience = new HashMap<>();
        Map<AudienceScope.StudentAudience, StudentScoreCalculator.CompetitionTaskScope> taskScopeByAudience = new HashMap<>();

        Map<UUID, List<PromoCodeClaim>> claimsByStudent = promoCodeClaimRepository.findAllWithPromoCode().stream()
                .filter(c -> c.getStudentId() != null)
                .collect(Collectors.groupingBy(PromoCodeClaim::getStudentId));
        Map<UUID, List<ScoreAdjustment>> adjustmentsByStudent = scoreAdjustmentRepository.findAll().stream()
                .collect(Collectors.groupingBy(ScoreAdjustment::getStudentId));

        List<UUID> studentIds = students.stream()
                .map(Student::getId)
                .filter(Objects::nonNull)
                .toList();
        List<StudentLab> batchLabs = studentIds.isEmpty()
                ? Collections.emptyList()
                : studentLabRepository.findAllByStudentIdIn(studentIds);
        Map<UUID, List<StudentLab>> labsByStudent = (batchLabs == null ? Collections.<StudentLab>emptyList() : batchLabs)
                .stream()
                .filter(sl -> sl.getStudent() != null && sl.getStudent().getId() != null)
                .collect(Collectors.groupingBy(sl -> sl.getStudent().getId()));

        Map<UUID, LabScoreService.StudentLabSummary> labSummaries =
                labScoreService.getLabSummariesForStudents(studentIds);
        if (labSummaries == null) {
            labSummaries = Collections.emptyMap();
        }
        Optional<List<GradingScale>> preloadedScales = gradingService.loadPreloadedScales();
        if (preloadedScales == null) {
            preloadedScales = Optional.empty();
        }

        List<GradebookRowDto> rows = new ArrayList<>(students.size());
        int rowIndex = 1;
        for (Student student : students) {
            AudienceScope.StudentAudience studentAudience = AudienceScope.resolveFromStudent(student, groupMap);
            KtScoreCalculator.KtMaxProfile ktMaxProfile = ktMaxProfilesByAudience.getOrDefault(
                    studentAudience,
                    defaultKtMaxProfile
            );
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
            rows.add(buildRowForStudent(
                    student,
                    rowIndex++,
                    groupMap,
                    attemptsByStudent.getOrDefault(student.getId(), Collections.emptyList()),
                    quizzesByStudent.getOrDefault(student.getId(), Collections.emptyList()),
                    testMap,
                    ktMaxProfile,
                    studentCompetitions,
                    studentAudience,
                    taskScope,
                    claimsByStudent.getOrDefault(student.getId(), Collections.emptyList()),
                    adjustmentsByStudent.getOrDefault(student.getId(), Collections.emptyList()),
                    labsByStudent.get(student.getId()),
                    labSummaries.get(student.getId()),
                    preloadedScales
            ));
        }
        return rows;
    }

    private Optional<Student> findAuthorizedStudent(String usernameOrEmail) {
        if (usernameOrEmail == null || usernameOrEmail.isBlank()) {
            return Optional.empty();
        }
        String normalized = usernameOrEmail.trim();
        Optional<User> userOpt = normalized.contains("@")
                ? userRepository.findByEmail(normalized).or(() -> userRepository.findByUsername(normalized))
                : userRepository.findByUsername(normalized).or(() -> userRepository.findByEmail(normalized));
        if (userOpt.isEmpty()) {
            return Optional.empty();
        }
        return studentRepository.findByUserId(userOpt.get().getId())
                .filter(s -> s.getStatus() != StudentStatus.PENDING_BINDING_VERIFICATION
                        && s.getStatus() != StudentStatus.BLOCKED);
    }

    @Transactional(readOnly = true)
    public Optional<GradebookRowDto> getMyGradebookRow(String usernameOrEmail) {
        return findAuthorizedStudent(usernameOrEmail).map(this::buildSingleStudentRow);
    }

    @Transactional(readOnly = true)
    public List<GradebookRowDto> getMyGroupGradebook(String usernameOrEmail) {
        Optional<Student> studentOpt = findAuthorizedStudent(usernameOrEmail);
        if (studentOpt.isEmpty()) {
            return List.of();
        }
        Student viewer = studentOpt.get();
        UUID viewerGroupId = viewer.getGroupId();
        if (viewerGroupId != null) {
            return getGradebook(viewerGroupId, null).stream()
                    .map(GradebookRowDto::withoutSensitiveIdentifiers)
                    .toList();
        }
        return List.of(buildSingleStudentRow(viewer).withoutSensitiveIdentifiers());
    }

    @Transactional
    public GradebookRowDto updateStudentGradebook(UUID studentId, GradebookUpdateRequest req) {
        Student student = studentRepository.findById(studentId)
                .orElseThrow(() -> new IllegalArgumentException("Student not found: " + studentId));

        validateKtInput(req.kt1());
        validateKtInput(req.kt2());
        validateKtInput(req.kt3());
        validateKtInput(req.kt4());

        String oldSnapshot = String.format(
                Locale.US,
                "pair=%s,kt=[%.2f,%.2f,%.2f,%.2f],exam=%s,token=%s",
                student.getPairNumber(),
                student.getKt1(),
                student.getKt2(),
                student.getKt3(),
                student.getKt4(),
                student.getExamScore(),
                student.getTokenInfo()
        );

        Integer oldExamScore = student.getExamScore();
        List<String> ktChanges = new ArrayList<>();
        if (req.pairNumber() != null) {
            student.setPairNumber(req.pairNumber() > 0 ? req.pairNumber() : null);
        }

        if (req.kt1() != null || req.kt2() != null || req.kt3() != null || req.kt4() != null) {
            List<QuizAttempt> existingQuizzes = quizAttemptRepository.findAllByStudentId(studentId);
            Map<UUID, Test> currentTestMap = loadCompleteTestMap(existingQuizzes);
            KtScoreCalculator.StudentKtResult currentKt = KtScoreCalculator.computeStudentKt(
                    student, existingQuizzes, currentTestMap, null
            );
            if (req.kt1() != null) {
                double newKt1 = roundToTwoDecimals(req.kt1());
                if (Math.abs(newKt1 - currentKt.kt1()) >= 0.005) {
                    ktChanges.add("КТ1: " + formatScore(currentKt.kt1()) + " → " + formatScore(newKt1));
                    student.setKt1(newKt1);
                    student.setKt1ManualOverride(true);
                }
            }
            if (req.kt2() != null) {
                double newKt2 = roundToTwoDecimals(req.kt2());
                if (Math.abs(newKt2 - currentKt.kt2()) >= 0.005) {
                    ktChanges.add("КТ2: " + formatScore(currentKt.kt2()) + " → " + formatScore(newKt2));
                    student.setKt2(newKt2);
                    student.setKt2ManualOverride(true);
                }
            }
            if (req.kt3() != null) {
                double newKt3 = roundToTwoDecimals(req.kt3());
                if (Math.abs(newKt3 - currentKt.kt3()) >= 0.005) {
                    ktChanges.add("КТ3: " + formatScore(currentKt.kt3()) + " → " + formatScore(newKt3));
                    student.setKt3(newKt3);
                    student.setKt3ManualOverride(true);
                }
            }
            if (req.kt4() != null) {
                double newKt4 = roundToTwoDecimals(req.kt4());
                if (Math.abs(newKt4 - currentKt.kt4()) >= 0.005) {
                    ktChanges.add("КТ4: " + formatScore(currentKt.kt4()) + " → " + formatScore(newKt4));
                    student.setKt4(newKt4);
                    student.setKt4ManualOverride(true);
                }
            }
        }

        if (req.token() != null) {
            String trimmedToken = req.token().trim();
            if (trimmedToken.length() > MAX_TOKEN_LENGTH) {
                throw new IllegalArgumentException("Token must not exceed 64 characters");
            }
            student.setTokenInfo(trimmedToken.isEmpty() ? null : trimmedToken);
        }
        if (Boolean.TRUE.equals(req.clearExamScore())) {
            student.setExamScore(null);
        } else if (req.examScore() != null) {
            if (req.examScore() < 2 || req.examScore() > 5) {
                throw new IllegalArgumentException("Exam grade must be between 2 and 5");
            }
            student.setExamScore(req.examScore());
        }
        studentRepository.save(student);

        boolean labsChanged = false;
        List<String> labChanges = new ArrayList<>();
        LabScoreService.ActorInfo actor = labScoreService.resolveCurrentActor();
        if (req.labScores() != null) {
            for (Map.Entry<Integer, Double> entry : req.labScores().entrySet()) {
                int labNum = entry.getKey();
                if (labNum < 1 || labNum > 8 || entry.getValue() == null) {
                    continue;
                }
                if (Double.isNaN(entry.getValue()) || Double.isInfinite(entry.getValue())) {
                    throw new IllegalArgumentException("Lab score must be a finite number");
                }
                LabScoreService.LabSpec spec = LabScoreService.getLabSpec(labNum);
                double clampedScore = roundToTwoDecimals(Math.max(0.0, Math.min(entry.getValue(), spec.maxTotal())));
                Optional<StudentLab> existingLabOpt = studentLabRepository.findByStudentIdAndLabNumber(studentId, labNum);
                boolean hasExplicitAccepted = req.labAccepted() != null
                        && req.labAccepted().get(labNum) != null;

                if (existingLabOpt.isEmpty() && clampedScore == 0.0 && !hasExplicitAccepted) {
                    continue;
                }

                StudentLab lab = existingLabOpt
                        .orElseGet(() -> StudentLab.builder().student(student).labNumber(labNum).build());
                double oldScore = existingLabOpt.isPresent() ? roundToTwoDecimals(lab.getScore()) : 0.0;
                boolean oldAccepted = existingLabOpt.isPresent() && lab.isAccepted();
                boolean scoreChanged = existingLabOpt.isEmpty()
                        || Math.abs(oldScore - clampedScore) >= 0.005;

                if (!scoreChanged && !hasExplicitAccepted) {
                    continue;
                }

                lab.setMaxRawScore(spec.maxRawScore());
                lab.setMaxDefenseScore(spec.maxDefenseScore());

                if (scoreChanged) {
                    double ratio = spec.maxTotal() > 0 ? (clampedScore / spec.maxTotal()) : 0.0;
                    double recalculatedRaw = roundToTwoDecimals(spec.maxRawScore() * ratio);
                    double recalculatedDefense = roundToTwoDecimals(
                            Math.min(spec.maxDefenseScore(), Math.max(0.0, clampedScore - recalculatedRaw))
                    );
                    lab.setRawScore(recalculatedRaw);
                    lab.setDefenseScore(recalculatedDefense);
                    lab.setPenaltyCoefficient(1.0);
                    lab.setScore(clampedScore);
                }

                boolean accepted;
                if (hasExplicitAccepted) {
                    accepted = Boolean.TRUE.equals(req.labAccepted().get(labNum));
                } else {
                    accepted = LabScoreService.isSummaryScoreAccepted(lab.getScore(), spec);
                }
                boolean acceptedChanged = oldAccepted != accepted;
                lab.setAccepted(accepted);
                studentLabRepository.save(lab);
                if (scoreChanged || acceptedChanged) {
                    double newScore = roundToTwoDecimals(lab.getScore());
                    String reason = scoreChanged
                            ? "Правка балла в ведомости"
                            : (accepted ? "Подтверждение зачёта в ведомости" : "Снятие зачёта в ведомости");
                    labScoreService.recordLabHistory(
                            student,
                            labNum,
                            LabHistorySource.GRADEBOOK,
                            oldScore,
                            newScore,
                            newScore - oldScore,
                            oldAccepted,
                            accepted,
                            reason,
                            actor.userId(),
                            actor.displayName()
                    );
                    if (scoreChanged) {
                        labChanges.add("ЛР №" + labNum + ": " + formatScore(oldScore) + " → " + formatScore(newScore)
                                + (accepted ? " (зачтена)" : " (не зачтена)"));
                    } else {
                        labChanges.add("ЛР №" + labNum + (accepted ? " — зачтена" : " — зачёт снят"));
                    }
                }
                labsChanged = true;
            }
        }
        if (req.labAccepted() != null && !req.labAccepted().isEmpty()) {
            for (Map.Entry<Integer, Boolean> entry : req.labAccepted().entrySet()) {
                int labNum = entry.getKey();
                if (labNum < 1 || labNum > 8 || entry.getValue() == null) {
                    continue;
                }
                if (req.labScores() != null && req.labScores().get(labNum) != null) {
                    continue;
                }
                LabScoreService.LabSpec spec = LabScoreService.getLabSpec(labNum);
                Optional<StudentLab> existingLabOpt = studentLabRepository.findByStudentIdAndLabNumber(studentId, labNum);
                boolean oldAccepted = existingLabOpt.map(StudentLab::isAccepted).orElse(false);
                double curScore = existingLabOpt.map(StudentLab::getScore).orElse(0.0);
                StudentLab lab = existingLabOpt
                        .orElseGet(() -> StudentLab.builder()
                                .student(student)
                                .labNumber(labNum)
                                .maxRawScore(spec.maxRawScore())
                                .maxDefenseScore(spec.maxDefenseScore())
                                .penaltyCoefficient(1.0)
                                .build());
                boolean newAccepted = Boolean.TRUE.equals(entry.getValue());
                lab.setAccepted(newAccepted);
                studentLabRepository.save(lab);
                if (oldAccepted != newAccepted) {
                    labScoreService.recordLabHistory(
                            student,
                            labNum,
                            LabHistorySource.GRADEBOOK,
                            curScore,
                            curScore,
                            0.0,
                            oldAccepted,
                            newAccepted,
                            newAccepted ? "Подтверждение зачёта в ведомости" : "Снятие зачёта в ведомости",
                            actor.userId(),
                            actor.displayName()
                    );
                    labChanges.add("ЛР №" + labNum + (newAccepted ? " — зачтена" : " — зачёт снят"));
                }
                labsChanged = true;
            }
        }
        if (labsChanged) {
            labScoreService.updateAggregatedLabScore(student);
        }

        publishGradebookNotifications(student, oldExamScore, student.getExamScore(), ktChanges, labChanges);

        String newSnapshot = String.format(
                Locale.US,
                "pair=%s,kt=[%.2f,%.2f,%.2f,%.2f],exam=%s,token=%s,labsChanged=%s",
                student.getPairNumber(),
                student.getKt1(),
                student.getKt2(),
                student.getKt3(),
                student.getKt4(),
                student.getExamScore(),
                student.getTokenInfo(),
                labsChanged
        );
        logGradebookAudit("GRADEBOOK_UPDATE", "STUDENT:" + studentId, oldSnapshot, newSnapshot);

        leaderboardService.broadcastUpdate();

        return buildSingleStudentRow(student);
    }

    private void publishGradebookNotifications(
            Student student,
            Integer oldExamScore,
            Integer newExamScore,
            List<String> ktChanges,
            List<String> labChanges
    ) {
        if (eventPublisher == null || student == null || student.getUserId() == null) {
            return;
        }
        UUID userId = student.getUserId();
        if (!Objects.equals(oldExamScore, newExamScore)) {
            String title;
            String body;
            if (newExamScore == null) {
                title = "Оценка за экзамен снята";
                body = "Предыдущая оценка: " + oldExamScore;
            } else if (oldExamScore == null) {
                title = "Выставлена оценка за экзамен: " + formatExamGrade(newExamScore);
                body = "Оценка обновлена в ведомости";
            } else {
                title = "Оценка за экзамен изменена: " + oldExamScore + " → " + newExamScore;
                body = "Итоговая оценка: " + formatExamGrade(newExamScore);
            }
            eventPublisher.publishEvent(NotificationEvent.forUser(
                    userId, NotificationType.EXAM_GRADE_UPDATED, title, body, "/participant/profile"
            ));
        }
        if (!ktChanges.isEmpty()) {
            String title = ktChanges.size() == 1
                    ? "Изменены баллы " + ktChanges.getFirst()
                    : "Изменены баллы по контрольным точкам";
            eventPublisher.publishEvent(NotificationEvent.forUser(
                    userId, NotificationType.KT_SCORE_UPDATED, title, String.join("; ", ktChanges), "/participant/profile"
            ));
        }
        if (!labChanges.isEmpty()) {
            String title = labChanges.size() == 1
                    ? "Обновлена " + labChanges.getFirst()
                    : "Обновлены лабораторные работы (" + labChanges.size() + ")";
            eventPublisher.publishEvent(NotificationEvent.forUser(
                    userId, NotificationType.LAB_UPDATED, title, String.join("; ", labChanges), "/participant/rating?tab=labs"
            ));
        }
    }

    private static String formatExamGrade(int grade) {
        return switch (grade) {
            case 5 -> "5 (Отлично)";
            case 4 -> "4 (Хорошо)";
            case 3 -> "3 (Удовлетворительно)";
            case 2 -> "2 (Неудовлетворительно)";
            default -> String.valueOf(grade);
        };
    }

    private String formatScore(double value) {
        double rounded = roundToTwoDecimals(value);
        if (Math.abs(rounded - Math.rint(rounded)) < 1e-9) {
            return String.format(Locale.US, "%.0f", rounded);
        }
        String formatted = String.format(Locale.US, "%.2f", rounded);
        return formatted.endsWith("0") ? formatted.substring(0, formatted.length() - 1) : formatted;
    }

    private void validateKtInput(Double value) {
        if (value == null) {
            return;
        }
        if (Double.isNaN(value) || Double.isInfinite(value)
                || value < 0.0 || value > KtScoreCalculator.MAX_MANUAL_KT_SCORE) {
            throw new IllegalArgumentException("KT score must be between 0 and 100");
        }
    }

    private void logGradebookAudit(String action, String target, String oldVal, String newVal) {
        if (auditService == null) {
            return;
        }
        UUID actorId = null;
        String username = "ADMIN";
        String role = "ADMIN";
        org.springframework.security.core.Authentication auth =
                org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication();
        if (auth != null) {
            if (auth.getPrincipal() instanceof User u) {
                actorId = u.getId();
                if (u.getUsername() != null && !u.getUsername().isBlank()) {
                    username = u.getUsername();
                } else if (u.getEmail() != null && !u.getEmail().isBlank()) {
                    username = u.getEmail();
                }
                if (u.getRole() != null) {
                    role = u.getRole().name();
                }
            } else if (auth.getName() != null && !auth.getName().isBlank()) {
                username = auth.getName();
                if (auth.getAuthorities() != null) {
                    role = auth.getAuthorities().stream()
                            .filter(Objects::nonNull)
                            .map(org.springframework.security.core.GrantedAuthority::getAuthority)
                            .filter(Objects::nonNull)
                            .map(a -> a.startsWith("ROLE_") ? a.substring(5) : a)
                            .findFirst()
                            .orElse("ADMIN");
                }
            }
        }
        auditService.logEvent(actorId, username, role, action, target, oldVal, newVal, null);
    }

    @Transactional
    public GradebookRowDto updateLabDetail(LabDetailUpdateRequest req) {
        if (req.studentId() == null) {
            throw new IllegalArgumentException("studentId is required");
        }
        double penalty = req.penaltyCoefficient() != null ? req.penaltyCoefficient() : 1.0;
        if (Double.isNaN(penalty) || Double.isInfinite(penalty) || penalty < 0.0 || penalty > 1.0) {
            throw new IllegalArgumentException("Penalty coefficient must be between 0.0 and 1.0");
        }
        Optional<StudentLab> existingBefore = studentLabRepository.findByStudentIdAndLabNumber(req.studentId(), req.labNumber());
        double oldScore = existingBefore.map(StudentLab::getScore).orElse(0.0);
        boolean oldAccepted = existingBefore.map(StudentLab::isAccepted).orElse(false);

        labScoreService.recordLab(req.studentId(), req.labNumber(), req.rawScore(), req.defenseScore(), penalty, false, false);
        Student student = studentRepository.findById(req.studentId()).orElseThrow();
        Optional<StudentLab> updatedLabOpt = studentLabRepository.findByStudentIdAndLabNumber(req.studentId(), req.labNumber());
        if (req.acceptedOverride() != null && updatedLabOpt.isPresent()) {
            StudentLab lab = updatedLabOpt.get();
            lab.setAccepted(req.acceptedOverride());
            studentLabRepository.save(lab);
            labScoreService.updateAggregatedLabScore(student);
            if (leaderboardService != null) {
                leaderboardService.broadcastUpdate();
            }
        }

        LabScoreService.LabSpec spec = LabScoreService.getLabSpec(req.labNumber());
        double newScore = updatedLabOpt.map(StudentLab::getScore).orElseGet(() -> {
            double clampedRaw = Math.max(0.0, Math.min(req.rawScore(), spec.maxRawScore()));
            double clampedDef = Math.max(0.0, Math.min(req.defenseScore(), spec.maxDefenseScore()));
            double calc = (clampedRaw + clampedDef) * penalty;
            if (clampedDef < 0.50 * spec.maxDefenseScore()) {
                calc = Math.min(calc, 0.60 * spec.maxTotal());
            }
            return roundToTwoDecimals(Math.max(0.0, Math.min(calc, spec.maxTotal())));
        });
        boolean newAccepted = req.acceptedOverride() != null
                ? req.acceptedOverride()
                : updatedLabOpt.map(StudentLab::isAccepted).orElse(false);
        String reason = String.format(
                Locale.US,
                "Выполнение %.2f/%.2f, защита %.2f/%.2f, коэфф. %.2f",
                req.rawScore(), spec.maxRawScore(), req.defenseScore(), spec.maxDefenseScore(), penalty
        );
        if (req.acceptedOverride() != null) {
            reason += req.acceptedOverride() ? " (ручной зачёт)" : " (зачёт снят вручную)";
        }
        LabScoreService.ActorInfo actor = labScoreService.resolveCurrentActor();
        labScoreService.recordLabHistory(
                student,
                req.labNumber(),
                LabHistorySource.DEFENSE,
                oldScore,
                newScore,
                newScore - oldScore,
                oldAccepted,
                newAccepted,
                reason,
                actor.userId(),
                actor.displayName()
        );
        if (eventPublisher != null && student.getUserId() != null
                && (existingBefore.isEmpty() || Math.abs(oldScore - newScore) >= 0.005 || oldAccepted != newAccepted)) {
            String title = "Обновлена лабораторная №" + req.labNumber() + ": "
                    + formatScore(newScore) + " из " + formatScore(spec.maxTotal())
                    + (newAccepted ? " (зачтена)" : "");
            String body = "Было " + formatScore(oldScore) + " → стало " + formatScore(newScore)
                    + (reason != null && !reason.isBlank() ? " · " + reason : "");
            eventPublisher.publishEvent(NotificationEvent.forUser(
                    student.getUserId(),
                    NotificationType.LAB_UPDATED,
                    title,
                    body,
                    "/participant/rating?tab=labs"
            ));
        }
        logGradebookAudit(
                "GRADEBOOK_LAB_DETAIL_UPDATE",
                "STUDENT:" + req.studentId() + ":LAB:" + req.labNumber(),
                null,
                String.format(
                        Locale.US,
                        "raw=%.2f,def=%.2f,penalty=%.2f,acceptedOverride=%s",
                        req.rawScore(),
                        req.defenseScore(),
                        penalty,
                        req.acceptedOverride()
                )
        );
        return buildSingleStudentRow(student);
    }

    @Transactional(readOnly = true)
    public byte[] exportCsv(UUID groupId, UUID flowId) {
        List<GradebookRowDto> rows = getGradebook(groupId, flowId);
        StringBuilder sb = new StringBuilder();
        sb.append('\uFEFF'); // UTF-8 BOM for Excel Cyrillic compatibility
        sb.append(String.join(",", EXPORT_HEADERS.stream().map(this::escapeCsv).toList())).append("\n");

        for (GradebookRowDto r : rows) {
            List<String> cols = new ArrayList<>(24);
            cols.add(String.valueOf(r.rowNumber()));
            cols.add(r.pairNumber() != null ? String.valueOf(r.pairNumber()) : "");
            cols.add(escapeCsv(r.fullName()));
            for (int i = 1; i <= 8; i++) {
                GradebookRowDto.LabCellDto cell = r.labs().get(i);
                cols.add(formatDecimal(cell != null ? cell.score() : 0.0));
            }
            cols.add(formatDecimal(r.totalLab()));
            cols.add(formatDecimal(r.kt1()));
            cols.add(formatDecimal(r.kt2()));
            cols.add(formatDecimal(r.kt3()));
            cols.add(formatDecimal(r.kt4()));
            cols.add(formatDecimal(r.totalKt()));
            cols.add(formatDecimal(r.totalPoints()));
            cols.add(formatDecimal(r.ctfCoeff()));
            cols.add(escapeCsv(r.token() != null ? r.token() : ""));
            cols.add(formatDecimal(r.sScore()));
            cols.add(String.valueOf(r.cumulativeGrade()));
            cols.add(r.examScore() != null ? String.valueOf(r.examScore()) : "");
            cols.add(String.valueOf(r.grade()));
            sb.append(String.join(",", cols)).append("\n");
        }

        double maxKt1 = rows.isEmpty() ? 25.0 : rows.get(0).maxKt1();
        double maxKt2 = rows.isEmpty() ? 25.0 : rows.get(0).maxKt2();
        double maxKt3 = rows.isEmpty() ? 25.0 : rows.get(0).maxKt3();
        double maxKt4 = rows.isEmpty() ? 25.0 : rows.get(0).maxKt4();
        double maxTotalKt = rows.isEmpty() ? 100.0 : rows.get(0).maxTotalKt();
        double maxTotalPoints = rows.isEmpty() ? 243.0 : rows.get(0).maxTotalPoints();

        // MAX footer row matching attached Рейтинг spreadsheet
        List<String> maxRow = List.of(
                "",
                "",
                "MAX",
                formatDecimal(10.0),
                formatDecimal(12.0),
                formatDecimal(12.0),
                formatDecimal(15.0),
                formatDecimal(24.0),
                formatDecimal(28.0),
                formatDecimal(20.0),
                formatDecimal(22.0),
                formatDecimal(143.0),
                formatCompactNumber(maxKt1),
                formatCompactNumber(maxKt2),
                formatCompactNumber(maxKt3),
                formatCompactNumber(maxKt4),
                formatDecimal(maxTotalKt),
                formatDecimal(maxTotalPoints),
                formatDecimal(1.0),
                "",
                "100.00",
                "5",
                "5",
                "5"
        );
        sb.append(String.join(",", maxRow)).append("\n");
        return sb.toString().getBytes(StandardCharsets.UTF_8);
    }

    @Transactional(readOnly = true)
    public byte[] exportXlsx(UUID groupId, UUID flowId) {
        List<GradebookRowDto> rows = getGradebook(groupId, flowId);
        List<List<Object>> sheetRows = new ArrayList<>(rows.size() + 1);

        for (GradebookRowDto r : rows) {
            List<Object> cols = new ArrayList<>(24);
            cols.add(r.rowNumber());
            cols.add(r.pairNumber() != null ? r.pairNumber() : "");
            cols.add(r.fullName());
            for (int i = 1; i <= 8; i++) {
                GradebookRowDto.LabCellDto cell = r.labs().get(i);
                cols.add(cell != null ? cell.score() : 0.0);
            }
            cols.add(r.totalLab());
            cols.add(r.kt1());
            cols.add(r.kt2());
            cols.add(r.kt3());
            cols.add(r.kt4());
            cols.add(r.totalKt());
            cols.add(r.totalPoints());
            cols.add(r.ctfCoeff());
            cols.add(r.token() != null ? r.token() : "");
            cols.add(r.sScore());
            cols.add(r.cumulativeGrade());
            cols.add(r.examScore() != null ? r.examScore() : "");
            cols.add(r.grade());
            sheetRows.add(cols);
        }

        double maxKt1 = rows.isEmpty() ? 25.0 : rows.get(0).maxKt1();
        double maxKt2 = rows.isEmpty() ? 25.0 : rows.get(0).maxKt2();
        double maxKt3 = rows.isEmpty() ? 25.0 : rows.get(0).maxKt3();
        double maxKt4 = rows.isEmpty() ? 25.0 : rows.get(0).maxKt4();
        double maxTotalKt = rows.isEmpty() ? 100.0 : rows.get(0).maxTotalKt();
        double maxTotalPoints = rows.isEmpty() ? 243.0 : rows.get(0).maxTotalPoints();

        List<Object> maxRow = new ArrayList<>(24);
        maxRow.add("");
        maxRow.add("");
        maxRow.add("MAX");
        maxRow.add(10.0);
        maxRow.add(12.0);
        maxRow.add(12.0);
        maxRow.add(15.0);
        maxRow.add(24.0);
        maxRow.add(28.0);
        maxRow.add(20.0);
        maxRow.add(22.0);
        maxRow.add(143.0);
        maxRow.add(maxKt1 == Math.floor(maxKt1) ? (int) maxKt1 : maxKt1);
        maxRow.add(maxKt2 == Math.floor(maxKt2) ? (int) maxKt2 : maxKt2);
        maxRow.add(maxKt3 == Math.floor(maxKt3) ? (int) maxKt3 : maxKt3);
        maxRow.add(maxKt4 == Math.floor(maxKt4) ? (int) maxKt4 : maxKt4);
        maxRow.add(maxTotalKt);
        maxRow.add(maxTotalPoints);
        maxRow.add(1.0);
        maxRow.add("");
        maxRow.add(100.0);
        maxRow.add(5);
        maxRow.add(5);
        maxRow.add(5);
        sheetRows.add(maxRow);

        return SimpleXlsxUtil.writeSheet("Рейтинг", EXPORT_HEADERS, sheetRows);
    }

    private Map<UUID, Test> loadCompleteTestMap(List<QuizAttempt> studentQuizzes) {
        Map<UUID, Test> testMap = new LinkedHashMap<>();
        List<Test> allTests = testRepository.findAll();
        if (allTests != null) {
            for (Test t : allTests) {
                if (t != null && t.getId() != null) {
                    testMap.put(t.getId(), t);
                }
            }
        }
        if (studentQuizzes != null && !studentQuizzes.isEmpty()) {
            Set<UUID> missingQuizIds = studentQuizzes.stream()
                    .filter(Objects::nonNull)
                    .map(QuizAttempt::getQuizId)
                    .filter(id -> id != null && !testMap.containsKey(id))
                    .collect(Collectors.toSet());
            if (!missingQuizIds.isEmpty()) {
                List<Test> fetched = testRepository.findAllById(missingQuizIds);
                if (fetched != null) {
                    for (Test t : fetched) {
                        if (t != null && t.getId() != null) {
                            testMap.putIfAbsent(t.getId(), t);
                        }
                    }
                }
            }
        }
        return testMap;
    }

    private GradebookRowDto buildSingleStudentRow(Student student) {
        Map<UUID, AcademicGroup> groupMap = new HashMap<>();
        AcademicGroup studentGroup = student.getAcademicGroup();
        if (student.getGroupId() != null) {
            Optional<AcademicGroup> groupOpt = academicGroupRepository.findById(student.getGroupId());
            if (groupOpt.isPresent()) {
                studentGroup = groupOpt.get();
                groupMap.put(studentGroup.getId(), studentGroup);
            } else if (studentGroup != null && studentGroup.getId() != null) {
                groupMap.put(studentGroup.getId(), studentGroup);
            }
        }
        UUID studentFlowId = studentGroup != null ? studentGroup.getStreamId() : null;

        List<Attempt> attempts = attemptRepository.findAllByStudentId(student.getId());
        List<QuizAttempt> quizzes = quizAttemptRepository.findAllByStudentId(student.getId());
        Map<UUID, Test> testMap = loadCompleteTestMap(quizzes);
        List<Test> allTests = new ArrayList<>(testMap.values());

        List<PromoCodeClaim> claims = promoCodeClaimRepository.findAllByStudentIdWithPromoCode(student.getId());
        List<ScoreAdjustment> adjustments = scoreAdjustmentRepository.findAllByStudentId(student.getId());
        List<StudentLab> studentLabs = studentLabRepository.findAllByStudentId(student.getId());
        LabScoreService.StudentLabSummary labSummary = new LabScoreService.StudentLabSummary(
                labScoreService.getFinalLabScore(student.getId()),
                labScoreService.isEligible(student.getId())
        );
        Optional<List<GradingScale>> preloadedScales = gradingService.loadPreloadedScales();
        if (preloadedScales == null) {
            preloadedScales = Optional.empty();
        }

        List<UUID> ktTestIds = allTests.stream()
                .filter(t -> t != null && t.getId() != null && t.isControlPoint())
                .map(Test::getId)
                .toList();
        List<QuizQuestion> ktQuestions = Collections.emptyList();
        if (quizQuestionRepository != null && !ktTestIds.isEmpty()) {
            List<QuizQuestion> byIds = quizQuestionRepository.findAllByTestIdIn(ktTestIds);
            if (byIds != null && !byIds.isEmpty()) {
                ktQuestions = byIds;
            } else {
                List<QuizQuestion> fallbackAll = quizQuestionRepository.findAll();
                if (fallbackAll != null) {
                    ktQuestions = fallbackAll;
                }
            }
        }
        Map<UUID, Integer> questionPointsByTestId = KtScoreCalculator.computeQuestionMaxScores(ktQuestions);

        List<Student> peerStudents = new ArrayList<>();
        if (studentFlowId != null) {
            List<Student> flowPeers = studentRepository.findByAcademicFlowId(studentFlowId);
            if (flowPeers != null) {
                peerStudents.addAll(flowPeers);
            }
        } else if (student.getGroupId() != null) {
            List<Student> groupPeers = studentRepository.findByAcademicGroupId(student.getGroupId());
            if (groupPeers != null) {
                peerStudents.addAll(groupPeers);
            }
        }
        if (peerStudents.stream().noneMatch(s -> s != null && Objects.equals(s.getId(), student.getId()))) {
            peerStudents.add(student);
        }

        List<QuizAttempt> ktAttempts = new ArrayList<>();
        if (quizzes != null) {
            ktAttempts.addAll(quizzes);
        }
        if (!ktTestIds.isEmpty()) {
            List<QuizAttempt> allControlPointAttempts =
                    quizAttemptRepository.findAllByTestType(com.arcx.ctfplatform.tests.entity.TestType.CONTROL_POINT);
            if (allControlPointAttempts != null) {
                ktAttempts.addAll(allControlPointAttempts);
            }
        }

        AudienceScope.StudentAudience studentAudience = AudienceScope.resolveFromStudent(student, groupMap);
        Set<UUID> completedQuizIds = quizzes.stream()
                .filter(qa -> qa != null && qa.getStatus() == com.arcx.ctfplatform.tests.entity.QuizAttemptStatus.COMPLETED && qa.getQuizId() != null)
                .map(QuizAttempt::getQuizId)
                .collect(Collectors.toSet());
        List<Test> scopedTests = allTests.stream()
                .filter(t -> t != null && (AudienceScope.isTestVisibleToStudent(t, studentAudience)
                        || (t.getId() != null && completedQuizIds.contains(t.getId()))))
                .toList();
        KtScoreCalculator.KtMaxProfile ktMaxProfile = KtScoreCalculator.computeMaxProfile(
                peerStudents,
                scopedTests,
                ktAttempts,
                questionPointsByTestId
        );

        List<Competition> competitions = competitionRepository != null
                ? competitionRepository.findAll()
                : Collections.emptyList();
        List<Competition> studentCompetitions = competitions.stream()
                .filter(Objects::nonNull)
                .filter(c -> c.getStatus() != CompetitionStatus.DRAFT && !c.isTestMode())
                .filter(c -> AudienceScope.isCompetitionVisibleToStudent(c, studentAudience))
                .toList();
        List<Object[]> competitionTaskPoolRows = competitionRepository != null
                ? competitionRepository.findAllCompetitionTaskPools()
                : Collections.emptyList();
        List<Object[]> testTaskIdRows = testRepository != null
                ? testRepository.findAllTestTaskIds()
                : Collections.emptyList();
        StudentScoreCalculator.CompetitionTaskScope taskScope =
                StudentScoreCalculator.buildMultiCompetitionTaskScope(
                        studentCompetitions, competitions, allTests, competitionTaskPoolRows, testTaskIdRows);

        return buildRowForStudent(
                student,
                1,
                groupMap,
                attempts,
                quizzes,
                testMap,
                ktMaxProfile,
                studentCompetitions,
                studentAudience,
                taskScope,
                claims,
                adjustments,
                studentLabs,
                labSummary,
                preloadedScales
        );
    }

    private GradebookRowDto buildRowForStudent(
            Student student,
            int rowNumber,
            Map<UUID, AcademicGroup> groupMap,
            List<Attempt> attempts,
            List<QuizAttempt> quizzes,
            Map<UUID, Test> testMap,
            KtScoreCalculator.KtMaxProfile ktMaxProfile,
            Collection<Competition> studentCompetitions,
            AudienceScope.StudentAudience studentAudience,
            StudentScoreCalculator.CompetitionTaskScope taskScope,
            List<PromoCodeClaim> claims,
            List<ScoreAdjustment> adjustments,
            List<StudentLab> preloadedLabs,
            LabScoreService.StudentLabSummary preloadedLabSummary,
            Optional<List<GradingScale>> preloadedScales
    ) {
        boolean isDisqualified = student.getStatus() == StudentStatus.DISQUALIFIED;

        List<StudentLab> studentLabs = isDisqualified
                ? Collections.emptyList()
                : (preloadedLabs != null
                        ? preloadedLabs
                        : studentLabRepository.findAllByStudentId(student.getId()));
        Map<Integer, StudentLab> labByNum = studentLabs.stream()
                .collect(Collectors.toMap(StudentLab::getLabNumber, l -> l, (a, b) -> b));

        Map<Integer, GradebookRowDto.LabCellDto> labCells = new LinkedHashMap<>();
        int acceptedCount = 0;
        for (int i = 1; i <= 8; i++) {
            LabScoreService.LabSpec spec = LabScoreService.getLabSpec(i);
            StudentLab sl = labByNum.get(i);
            double score = sl != null ? roundToTwoDecimals(sl.getScore()) : 0.0;
            double rawScore = sl != null ? roundToTwoDecimals(sl.getRawScore()) : 0.0;
            double defScore = sl != null ? roundToTwoDecimals(sl.getDefenseScore()) : 0.0;
            double penalty = sl != null && sl.getPenaltyCoefficient() >= 0.0 && sl.getPenaltyCoefficient() <= 1.0
                    ? sl.getPenaltyCoefficient()
                    : 1.0;
            boolean accepted = sl != null && sl.isAccepted();
            if (accepted) {
                acceptedCount++;
            }
            labCells.put(i, new GradebookRowDto.LabCellDto(
                    i,
                    score,
                    spec.maxTotal(),
                    rawScore,
                    spec.maxRawScore(),
                    defScore,
                    spec.maxDefenseScore(),
                    penalty,
                    accepted
            ));
        }

        double rawLabScore = 0.0;
        boolean labEligible = false;
        if (!isDisqualified) {
            rawLabScore = preloadedLabSummary != null
                    ? preloadedLabSummary.finalScore()
                    : labScoreService.getFinalLabScore(student.getId());
            labEligible = preloadedLabSummary != null
                    ? preloadedLabSummary.isEligible()
                    : labScoreService.isEligible(student.getId());
        }

        AcademicGroup group = student.getGroupId() != null ? groupMap.get(student.getGroupId()) : null;
        UUID studentFlowId = group != null ? group.getStreamId() : null;
        int studentCtfNorm = AcademicGroup.resolveStudentCtfNorm(student, groupMap);

        StudentScoreCalculator.StudentMetrics metrics = StudentScoreCalculator.calculateSummedMetrics(
                student,
                rawLabScore,
                labEligible,
                attempts,
                quizzes,
                testMap,
                ktMaxProfile,
                studentCompetitions,
                studentAudience,
                taskScope,
                claims,
                adjustments,
                studentFlowId,
                gradingService,
                preloadedScales,
                studentCtfNorm
        );

        double maxTotalKt = ktMaxProfile.totalKtMax();
        double maxTotalPoints = roundToTwoDecimals(143.0 + maxTotalKt);
        String groupName = group != null ? group.getName() : "Без группы";
        String statusStr = student.getStatus() != null ? student.getStatus().name().toLowerCase(Locale.ROOT) : "active";

        return new GradebookRowDto(
                student.getId(),
                rowNumber,
                student.getPairNumber(),
                student.getFullName(),
                student.getStudentCode(),
                student.getGroupId(),
                groupName,
                statusStr,
                labCells,
                metrics.totalLab(),
                acceptedCount,
                metrics.isEligible(),
                metrics.lPercent(),
                metrics.ktResult().kt1(),
                metrics.ktResult().kt2(),
                metrics.ktResult().kt3(),
                metrics.ktResult().kt4(),
                metrics.ktResult().totalKt(),
                metrics.ktResult().kPercent(),
                metrics.totalPoints(),
                metrics.ctfScore(),
                metrics.ctfCoeff(),
                metrics.cPercent(),
                student.getTokenInfo(),
                metrics.sScore(),
                student.getExamScore(),
                metrics.recommendedGrade(),
                metrics.numericGrade(),
                ktMaxProfile.kt1Max(),
                ktMaxProfile.kt2Max(),
                ktMaxProfile.kt3Max(),
                ktMaxProfile.kt4Max(),
                maxTotalKt,
                maxTotalPoints,
                studentCtfNorm,
                metrics.cumulativeGrade()
        );
    }

    private String formatCompactNumber(double val) {
        double rounded = roundToTwoDecimals(val);
        if (rounded == Math.floor(rounded)) {
            return String.valueOf((long) rounded);
        }
        return formatDecimal(rounded);
    }

    private String formatDecimal(double val) {
        return String.format(Locale.US, "%.2f", roundToTwoDecimals(val));
    }

    private String escapeCsv(String val) {
        if (val == null || val.isEmpty()) return "";
        String sanitized = val;
        char first = sanitized.charAt(0);
        if (first == '=' || first == '+' || first == '-' || first == '@') {
            sanitized = "'" + sanitized;
        }
        if (sanitized.contains(",") || sanitized.contains("\"") || sanitized.contains("\n") || sanitized.contains("\r")) {
            return "\"" + sanitized.replace("\"", "\"\"") + "\"";
        }
        return sanitized;
    }

    private void sortStudentsAlphabetically(List<Student> students) {
        Collator collator = Collator.getInstance(Locale.forLanguageTag("ru-RU"));
        collator.setStrength(Collator.SECONDARY);
        students.sort(
                Comparator.comparing((Student s) -> {
                            String fullName = s.getFullName();
                            return fullName != null ? fullName.trim() : "";
                        }, collator)
                        .thenComparing(Student::getPairNumber, Comparator.nullsLast(Integer::compareTo))
                        .thenComparing(Student::getId, Comparator.nullsLast(Comparator.naturalOrder()))
        );
    }

    private double roundToTwoDecimals(double value) {
        if (Double.isNaN(value) || Double.isInfinite(value)) {
            return 0.0;
        }
        return BigDecimal.valueOf(value).setScale(2, RoundingMode.HALF_UP).doubleValue();
    }
}
