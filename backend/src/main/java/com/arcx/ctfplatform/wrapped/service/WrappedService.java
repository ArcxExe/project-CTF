package com.arcx.ctfplatform.wrapped.service;

import com.arcx.ctfplatform.academic.attendance.entity.AttendanceStatus;
import com.arcx.ctfplatform.academic.attendance.entity.StudentAttendance;
import com.arcx.ctfplatform.academic.attendance.repository.StudentAttendanceRepository;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.gradebook.GradebookRowDto;
import com.arcx.ctfplatform.academic.gradebook.GradebookService;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.academic.service.StudentDashboardService;
import com.arcx.ctfplatform.academic.service.StudentScoreCalculator;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.notifications.event.NotificationsPersistedEvent;
import com.arcx.ctfplatform.students.entity.lab.StudentLab;
import com.arcx.ctfplatform.students.repository.lab.StudentLabRepository;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;
import com.arcx.ctfplatform.tests.entity.QuizQuestion;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.QuizQuestionRepository;
import com.arcx.ctfplatform.tests.service.KtScoreCalculator;
import com.arcx.ctfplatform.tests.service.QuizAttemptSelector;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.wrapped.dto.WrappedCasinoDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedCasinoDto.CurrencySummary;
import com.arcx.ctfplatform.wrapped.dto.WrappedConfigDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedHallOfFameDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedHallOfFameDto.NominationDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedHallOfFameDto.NominationEntryDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedHallOfFameDto.SummaryStatsDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.CtfStatsDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.RhythmDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.ScoreSwingsDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.SocialStatsDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.StudyStatsDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedStatusDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedTelegramSendResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.sql.Types;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Orchestrates CTF Wrapped report generation, eligibility checks, Hall of Fame aggregation,
 * and plain-text Telegram summary delivery with a 5-minute cooldown.
 */
@Service
@RequiredArgsConstructor
public class WrappedService {

    public static final String WRAPPED_LINK = "/participant/wrapped";
    public static final String TELEGRAM_EVENT_TYPE = "WRAPPED_SUMMARY";
    public static final Duration TELEGRAM_COOLDOWN = Duration.ofMinutes(5);
    private static final int MAX_TITLE_LENGTH = 255;
    private static final int MAX_BODY_LENGTH = 2800;
    private static final int MAX_HOF_LEADERS = 5;
    private static final double EPSILON = 1e-9;

    private final WrappedConfigService configService;
    private final WrappedCasinoAggregator casinoAggregator;
    private final WrappedScoreSwingsAggregator scoreSwingsAggregator;
    private final WrappedMetricsAggregator metricsAggregator;
    private final WrappedNarrativeEngine narrativeEngine;
    private final GradebookService gradebookService;
    private final StudentAttendanceRepository attendanceRepository;
    private final QuizAttemptRepository quizAttemptRepository;
    private final QuizQuestionRepository quizQuestionRepository;
    private final StudentLabRepository studentLabRepository;
    private final StudentRepository studentRepository;
    private final AcademicGroupRepository academicGroupRepository;
    private final JdbcClient db;
    private final ApplicationEventPublisher eventPublisher;
    private final TimeProvider timeProvider;

    @Transactional(readOnly = true)
    public WrappedStatusDto getStatus(User currentUser) {
        UUID userId = requireUserId(currentUser);
        WrappedConfigDto config = configService.getConfig();
        boolean telegramLinked = findActiveTelegramChatId(userId).isPresent();

        Optional<Student> studentOpt = studentRepository.findByUserId(userId);
        if (studentOpt.isEmpty() || studentOpt.get().getStatus() != StudentStatus.ACTIVE) {
            return new WrappedStatusDto(false, false, config.periodTitle(), telegramLinked);
        }

        Student student = studentOpt.get();
        Map<UUID, AcademicGroup> groupMap = loadSingleStudentGroupMap(student);
        boolean available = configService.isStudentEligible(config, student, groupMap);
        return new WrappedStatusDto(
                available,
                available && config.showDashboardBanner(),
                config.periodTitle(),
                telegramLinked
        );
    }

    @Transactional(readOnly = true)
    public WrappedReportDto getMyWrapped(User currentUser) {
        UUID userId = requireUserId(currentUser);
        WrappedConfigDto config = configService.getConfig();
        Student student = requireEligibleStudent(userId, config);
        return buildReports(config, List.of(student)).get(0);
    }

    @Transactional
    public WrappedTelegramSendResponse sendToTelegram(User currentUser) {
        UUID userId = requireUserId(currentUser);
        WrappedConfigDto config = configService.getConfig();
        Student student = requireEligibleStudent(userId, config);

        long chatId = findActiveTelegramChatId(userId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "Сначала привяжите Telegram в настройках уведомлений"
                ));

        Instant now = timeProvider.now();
        Optional<Instant> lastSentOpt = findLastTelegramSentAt(userId);
        if (lastSentOpt.isPresent()) {
            long retryAfter = computeRetryAfterSeconds(lastSentOpt.get(), now);
            if (retryAfter > 0) {
                return cooldownResponse(retryAfter);
            }
        }

        WrappedReportDto report = buildReports(config, List.of(student)).get(0);
        String title = clamp("Итоги семестра — " + report.periodTitle(), MAX_TITLE_LENGTH);
        String body = clamp(buildPlainTextSummary(report, config.includeCasino()), MAX_BODY_LENGTH);

        int claimed = db.sql("""
                        INSERT INTO wrapped_telegram_sends (user_id, last_sent_at)
                        VALUES (:userId, :now)
                        ON CONFLICT (user_id) DO UPDATE
                        SET last_sent_at = EXCLUDED.last_sent_at
                        WHERE wrapped_telegram_sends.last_sent_at <= :cooldownCutoff
                        """)
                .param("userId", userId, Types.OTHER)
                .param("now", toUtcOffsetDateTime(now), Types.TIMESTAMP_WITH_TIMEZONE)
                .param("cooldownCutoff", toUtcOffsetDateTime(now.minus(TELEGRAM_COOLDOWN)), Types.TIMESTAMP_WITH_TIMEZONE)
                .update();

        if (claimed == 0) {
            long retryAfter = findLastTelegramSentAt(userId)
                    .map(last -> computeRetryAfterSeconds(last, now))
                    .orElse(1L);
            return cooldownResponse(Math.max(1L, retryAfter));
        }

        db.sql("""
                        INSERT INTO telegram_notification_queue (notification_id, user_id, chat_id, type, title, body, link)
                        VALUES (NULL, :userId, :chatId, :type, :title, :body, :link)
                        """)
                .param("userId", userId, Types.OTHER)
                .param("chatId", chatId, Types.BIGINT)
                .param("type", TELEGRAM_EVENT_TYPE, Types.VARCHAR)
                .param("title", title, Types.VARCHAR)
                .param("body", body, Types.VARCHAR)
                .param("link", WRAPPED_LINK, Types.VARCHAR)
                .update();

        eventPublisher.publishEvent(new NotificationsPersistedEvent(Set.of(userId), true));
        return new WrappedTelegramSendResponse(true, 0L, "Сводка отправлена в Telegram");
    }

    @Transactional(readOnly = true)
    public WrappedReportDto getStudentWrappedForAdmin(UUID studentId) {
        if (studentId == null) {
            throw new IllegalArgumentException("Student ID cannot be null");
        }
        Student student = studentRepository.findByIdWithAcademicGroup(studentId)
                .orElseThrow(() -> new NoSuchElementException("Student not found"));
        WrappedConfigDto config = configService.getConfig();
        return buildReports(config, List.of(student)).get(0);
    }

    @Transactional(readOnly = true)
    public WrappedHallOfFameDto getHallOfFame(UUID flowId, UUID groupId) {
        WrappedConfigDto config = configService.getConfig();
        List<Student> allStudents = studentRepository.findAllWithAcademicGroup();
        Map<UUID, AcademicGroup> groupMap = academicGroupRepository.findAll().stream()
                .filter(g -> g != null && g.getId() != null)
                .collect(Collectors.toMap(AcademicGroup::getId, g -> g, (a, b) -> a));

        List<Student> filteredActive = allStudents.stream()
                .filter(Objects::nonNull)
                .filter(s -> s.getStatus() == StudentStatus.ACTIVE)
                .filter(s -> {
                    UUID studentGroupId = s.getGroupId();
                    if (groupId != null && !groupId.equals(studentGroupId)) {
                        return false;
                    }
                    if (flowId != null) {
                        AcademicGroup group = studentGroupId != null ? groupMap.get(studentGroupId) : null;
                        UUID studentFlowId = group != null ? group.getStreamId() : null;
                        return flowId.equals(studentFlowId);
                    }
                    return true;
                })
                .toList();

        Instant now = timeProvider.now();
        if (filteredActive.isEmpty()) {
            return new WrappedHallOfFameDto(
                    config.periodTitle(),
                    config.periodFrom(),
                    config.periodTo(),
                    config.includeCasino(),
                    flowId,
                    groupId,
                    0,
                    new SummaryStatsDto(0, 0, 0, 0.0, 0.0, 0, 0),
                    List.of(),
                    now
            );
        }

        List<WrappedReportDto> reports = buildReports(config, filteredActive, allStudents, groupMap);
        SummaryStatsDto summary = buildHallOfFameSummary(reports, config.includeCasino());
        List<NominationDto> nominations = buildNominations(reports, config.includeCasino());

        return new WrappedHallOfFameDto(
                config.periodTitle(),
                config.periodFrom(),
                config.periodTo(),
                config.includeCasino(),
                flowId,
                groupId,
                reports.size(),
                summary,
                nominations,
                now
        );
    }

    private List<WrappedReportDto> buildReports(WrappedConfigDto config, List<Student> targetStudents) {
        List<Student> allStudents = studentRepository.findAllWithAcademicGroup();
        Map<UUID, AcademicGroup> groupMap = academicGroupRepository.findAll().stream()
                .filter(g -> g != null && g.getId() != null)
                .collect(Collectors.toMap(AcademicGroup::getId, g -> g, (a, b) -> a));
        return buildReports(config, targetStudents, allStudents, groupMap);
    }

    private List<WrappedReportDto> buildReports(
            WrappedConfigDto config,
            List<Student> targetStudents,
            List<Student> allStudents,
            Map<UUID, AcademicGroup> groupMap
    ) {
        List<UUID> targetIds = targetStudents.stream()
                .map(Student::getId)
                .filter(Objects::nonNull)
                .distinct()
                .toList();
        if (targetIds.isEmpty()) {
            return List.of();
        }
        Set<UUID> targetIdSet = new HashSet<>(targetIds);

        List<GradebookRowDto> allGradebookRows = gradebookService.getGradebook(null, null);
        Map<UUID, GradebookRowDto> gradebookByStudent = new HashMap<>(allGradebookRows.size());
        for (GradebookRowDto row : allGradebookRows) {
            if (row != null && row.studentId() != null) {
                gradebookByStudent.put(row.studentId(), row);
            }
        }

        Map<UUID, List<Double>> activeGroupScores = new HashMap<>();
        Map<UUID, List<Double>> activeFlowScores = new HashMap<>();
        for (Student s : allStudents) {
            if (s == null || s.getId() == null || s.getStatus() != StudentStatus.ACTIVE) {
                continue;
            }
            GradebookRowDto row = gradebookByStudent.get(s.getId());
            if (row == null) {
                continue;
            }
            UUID gId = s.getGroupId();
            if (gId != null) {
                activeGroupScores.computeIfAbsent(gId, k -> new ArrayList<>()).add(row.sScore());
                AcademicGroup group = groupMap.get(gId);
                UUID fId = group != null ? group.getStreamId() : null;
                if (fId != null) {
                    activeFlowScores.computeIfAbsent(fId, k -> new ArrayList<>()).add(row.sScore());
                }
            }
        }

        Instant from = config.periodFrom();
        Instant to = config.periodTo();

        Map<UUID, List<StudentAttendance>> attendanceByStudent = attendanceRepository.findByStudentIdIn(targetIds).stream()
                .filter(a -> a != null && a.getStudentId() != null)
                .collect(Collectors.groupingBy(StudentAttendance::getStudentId));

        List<QuizAttempt> rawQuizAttempts = targetIds.size() == 1
                ? quizAttemptRepository.findAllByStudentId(targetIds.get(0))
                : quizAttemptRepository.findAll();
        List<QuizAttempt> completedAttemptsInWindow = (rawQuizAttempts == null ? List.<QuizAttempt>of() : rawQuizAttempts)
                .stream()
                .filter(qa -> qa != null && qa.getStudentId() != null && targetIdSet.contains(qa.getStudentId()))
                .filter(qa -> qa.getStatus() == QuizAttemptStatus.COMPLETED)
                .filter(qa -> isWithinWindow(attemptTimestamp(qa), from, to))
                .toList();

        Set<UUID> quizIds = completedAttemptsInWindow.stream()
                .map(QuizAttempt::getQuizId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        Map<UUID, Integer> quizMaxScores = quizIds.isEmpty()
                ? Map.of()
                : KtScoreCalculator.computeQuestionMaxScores(
                        safeList(quizQuestionRepository.findAllByTestIdIn(quizIds))
                );

        Map<UUID, List<QuizAttempt>> latestQuizAttemptsByStudent =
                QuizAttemptSelector.latestCompletedPerStudentAndQuiz(completedAttemptsInWindow).stream()
                        .filter(qa -> qa.getStudentId() != null)
                        .collect(Collectors.groupingBy(QuizAttempt::getStudentId));

        Map<UUID, List<StudentLab>> labsByStudent = safeList(studentLabRepository.findAllByStudentIdIn(targetIds))
                .stream()
                .filter(sl -> sl != null && sl.getStudent() != null && sl.getStudent().getId() != null)
                .collect(Collectors.groupingBy(sl -> sl.getStudent().getId()));

        Map<UUID, WrappedCasinoDto> casinoByStudent = config.includeCasino()
                ? safeMap(casinoAggregator.aggregateForStudents(targetIds, from, to))
                : Map.of();

        Map<UUID, Integer> casinoChangesByStudent = new HashMap<>(targetIds.size());
        for (UUID id : targetIds) {
            WrappedCasinoDto casino = casinoByStudent.get(id);
            casinoChangesByStudent.put(id, casino != null ? casino.scoreChangesCount() : 0);
        }

        Map<UUID, ScoreSwingsDto> swingsByStudent = safeMap(
                scoreSwingsAggregator.aggregateForStudents(targetIds, from, to, casinoChangesByStudent)
        );
        Map<UUID, CtfStatsDto> ctfByStudent = safeMap(metricsAggregator.aggregateCtfForStudents(targetIds, from, to));
        Map<UUID, SocialStatsDto> socialByStudent = safeMap(metricsAggregator.aggregateSocialForStudents(targetIds, from, to));

        Instant generatedAt = timeProvider.now();
        List<WrappedReportDto> reports = new ArrayList<>(targetStudents.size());
        for (Student student : targetStudents) {
            UUID studentId = student.getId();
            UUID gId = student.getGroupId();
            AcademicGroup group = gId != null ? groupMap.get(gId) : student.getAcademicGroup();
            String groupName = group != null ? group.getName() : null;
            UUID fId = group != null ? group.getStreamId() : null;

            GradebookRowDto row = gradebookByStudent.get(studentId);
            double sScore = row != null ? row.sScore() : 0.0;
            double labScore = row != null ? row.totalLab() : 0.0;
            int acceptedLabs = row != null ? row.acceptedLabsCount() : 0;
            int labsTotalCount = Math.max(
                    StudentDashboardService.TOTAL_LABS_COUNT,
                    labsByStudent.getOrDefault(studentId, List.of()).size()
            );

            WrappedMetricsAggregator.RankResult groupRank = computePeerRank(
                    student, sScore, gId != null ? activeGroupScores.get(gId) : null
            );
            WrappedMetricsAggregator.RankResult flowRank = fId != null
                    ? computePeerRank(student, sScore, activeFlowScores.get(fId))
                    : null;

            QuizMetrics quizMetrics = computeQuizMetrics(
                    latestQuizAttemptsByStudent.getOrDefault(studentId, List.of()),
                    quizMaxScores
            );
            AttendanceMetrics attendanceMetrics = computeAttendanceMetrics(
                    attendanceByStudent.getOrDefault(studentId, List.of())
            );

            StudyStatsDto study = new StudyStatsDto(
                    round1(sScore),
                    row != null ? row.cumulativeGrade() : 0.0,
                    row != null ? row.examScore() : null,
                    row != null ? row.grade() : null,
                    round2(labScore),
                    StudentScoreCalculator.MAX_LAB_SCORE,
                    acceptedLabs,
                    labsTotalCount,
                    row != null ? round2(row.totalKt()) : 0.0,
                    row != null ? row.ctfScore() : 0.0,
                    groupRank.rank(),
                    groupRank.total(),
                    groupRank.percentile(),
                    flowRank != null ? flowRank.rank() : null,
                    flowRank != null ? flowRank.total() : null,
                    quizMetrics.completedCount(),
                    quizMetrics.avgPercent(),
                    quizMetrics.bestPercent(),
                    quizMetrics.perfectCount(),
                    attendanceMetrics.presentCount(),
                    attendanceMetrics.absentCount(),
                    attendanceMetrics.excusedCount(),
                    attendanceMetrics.attendancePercent()
            );

            CtfStatsDto ctf = ctfByStudent.getOrDefault(studentId, emptyCtfStats());
            ScoreSwingsDto swings = swingsByStudent.getOrDefault(
                    studentId,
                    WrappedScoreSwingsAggregator.emptyDto(casinoChangesByStudent.getOrDefault(studentId, 0))
            );
            WrappedCasinoDto rawCasino = config.includeCasino() ? casinoByStudent.get(studentId) : null;
            SocialStatsDto social = socialByStudent.getOrDefault(studentId, new SocialStatsDto(0, 0, 0));

            List<Instant> activityTimestamps = collectActivityTimestamps(
                    ctf,
                    swings,
                    rawCasino,
                    latestQuizAttemptsByStudent.getOrDefault(studentId, List.of())
            );
            RhythmDto rhythm = metricsAggregator.aggregateRhythm(activityTimestamps, metricsAggregator.getZoneId());

            WrappedNarrativeEngine.NarrativeResult narrative = narrativeEngine.enrich(
                    studentId,
                    config.periodTitle(),
                    config.includeCasino(),
                    rhythm,
                    ctf,
                    study,
                    swings,
                    rawCasino,
                    social
            );

            WrappedCasinoDto enrichedCasino = rawCasino == null ? null : new WrappedCasinoDto(
                    rawCasino.totalRounds(),
                    rawCasino.totalWins(),
                    rawCasino.totalLosses(),
                    rawCasino.overallWinRatePercent(),
                    rawCasino.favoriteGame(),
                    rawCasino.byCurrency(),
                    rawCasino.biggestWinByCurrency(),
                    rawCasino.biggestLossByCurrency(),
                    narrative.gamesWithQuotes(),
                    rawCasino.maxCrashMultiplier(),
                    rawCasino.casesOpened(),
                    rawCasino.examGradesWon(),
                    rawCasino.scoreChangesCount(),
                    rawCasino.activityTimestamps()
            );

            reports.add(new WrappedReportDto(
                    studentId,
                    student.getFullName(),
                    groupName,
                    config.periodTitle(),
                    from,
                    to,
                    config.teacherNote(),
                    generatedAt,
                    rhythm,
                    ctf,
                    study,
                    swings,
                    enrichedCasino,
                    social,
                    narrative.archetype(),
                    narrative.badges(),
                    narrative.quotes()
            ));
        }

        return reports;
    }

    private SummaryStatsDto buildHallOfFameSummary(List<WrappedReportDto> reports, boolean includeCasino) {
        int totalCtfSolves = 0;
        int totalFirstBloods = 0;
        int totalAcceptedLabs = 0;
        double sumSScore = 0.0;
        double sumAccuracy = 0.0;
        int accuracyCount = 0;
        int totalCasinoRounds = 0;
        int totalScoreSwingEvents = 0;

        for (WrappedReportDto report : reports) {
            if (report.ctf() != null) {
                totalCtfSolves += report.ctf().uniqueSolvedCount();
                totalFirstBloods += report.ctf().firstBloodsCount();
                if (report.ctf().totalAttempts() > 0) {
                    sumAccuracy += report.ctf().accuracyPercent();
                    accuracyCount++;
                }
            }
            if (report.study() != null) {
                totalAcceptedLabs += report.study().acceptedLabsCount();
                sumSScore += report.study().sScore();
            }
            if (includeCasino && report.casino() != null) {
                totalCasinoRounds += report.casino().totalRounds();
            }
            if (report.scoreSwings() != null) {
                totalScoreSwingEvents += report.scoreSwings().totalScoreSwingEvents();
            }
        }

        double avgSScore = reports.isEmpty() ? 0.0 : round1(sumSScore / reports.size());
        double avgAccuracy = accuracyCount == 0 ? 0.0 : round1(sumAccuracy / accuracyCount);
        return new SummaryStatsDto(
                totalCtfSolves,
                totalFirstBloods,
                totalAcceptedLabs,
                avgSScore,
                avgAccuracy,
                totalCasinoRounds,
                totalScoreSwingEvents
        );
    }

    private List<NominationDto> buildNominations(List<WrappedReportDto> reports, boolean includeCasino) {
        List<NominationDto> nominations = new ArrayList<>();

        nominations.add(new NominationDto(
                "FIRST_BLOOD_KING",
                "Король First Blood",
                "🩸",
                reports.stream()
                        .filter(r -> r.ctf() != null && r.ctf().firstBloodsCount() > 0)
                        .sorted(Comparator.comparingInt((WrappedReportDto r) -> r.ctf().firstBloodsCount()).reversed()
                                .thenComparing(WrappedReportDto::fullName))
                        .limit(MAX_HOF_LEADERS)
                        .map(r -> new NominationEntryDto(
                                r.studentId(),
                                r.fullName(),
                                r.groupName(),
                                r.ctf().firstBloodsCount(),
                                r.ctf().firstBloodsCount() + " FB",
                                "Решено флагов: " + r.ctf().uniqueSolvedCount()
                        ))
                        .toList()
        ));

        nominations.add(new NominationDto(
                "FASTEST_SOLVE",
                "Самый быстрый солв",
                "⚡",
                reports.stream()
                        .filter(r -> r.ctf() != null && r.ctf().fastestSolve() != null)
                        .sorted(Comparator.comparingLong((WrappedReportDto r) -> r.ctf().fastestSolve().durationSeconds())
                                .thenComparing(WrappedReportDto::fullName))
                        .limit(MAX_HOF_LEADERS)
                        .map(r -> new NominationEntryDto(
                                r.studentId(),
                                r.fullName(),
                                r.groupName(),
                                r.ctf().fastestSolve().durationSeconds(),
                                formatDuration(r.ctf().fastestSolve().durationSeconds()),
                                r.ctf().fastestSolve().taskTitle()
                        ))
                        .toList()
        ));

        nominations.add(new NominationDto(
                "NIGHT_OWL",
                "Ночная сова",
                "🦉",
                reports.stream()
                        .filter(r -> r.rhythm() != null && r.rhythm().totalEventsCount() > 0 && r.rhythm().nightActivityPercent() > 0.0)
                        .sorted(Comparator.comparingDouble((WrappedReportDto r) -> r.rhythm().nightActivityPercent()).reversed()
                                .thenComparing(Comparator.comparingInt((WrappedReportDto r) -> r.rhythm().totalEventsCount()).reversed())
                                .thenComparing(WrappedReportDto::fullName))
                        .limit(MAX_HOF_LEADERS)
                        .map(r -> new NominationEntryDto(
                                r.studentId(),
                                r.fullName(),
                                r.groupName(),
                                r.rhythm().nightActivityPercent(),
                                formatPercent(r.rhythm().nightActivityPercent()),
                                "Событий: " + r.rhythm().totalEventsCount()
                        ))
                        .toList()
        ));

        nominations.add(new NominationDto(
                "SNIPER",
                "Снайпер",
                "🎯",
                reports.stream()
                        .filter(r -> r.ctf() != null && r.ctf().uniqueSolvedCount() >= 1 && r.ctf().accuracyPercent() > 0.0)
                        .sorted(Comparator.comparingDouble((WrappedReportDto r) -> r.ctf().accuracyPercent()).reversed()
                                .thenComparing(Comparator.comparingInt((WrappedReportDto r) -> r.ctf().uniqueSolvedCount()).reversed())
                                .thenComparing(WrappedReportDto::fullName))
                        .limit(MAX_HOF_LEADERS)
                        .map(r -> new NominationEntryDto(
                                r.studentId(),
                                r.fullName(),
                                r.groupName(),
                                r.ctf().accuracyPercent(),
                                formatPercent(r.ctf().accuracyPercent()),
                                "Флагов: " + r.ctf().uniqueSolvedCount()
                        ))
                        .toList()
        ));

        if (includeCasino) {
            nominations.add(new NominationDto(
                    "CASINO_LUCKY",
                    "Главный везунчик Додепа",
                    "🎰",
                    reports.stream()
                            .filter(r -> r.casino() != null && r.casino().totalRounds() > 0
                                    && WrappedNarrativeEngine.computeNormalizedCasinoNet(r.casino()) > EPSILON)
                            .sorted(Comparator.comparingDouble((WrappedReportDto r) ->
                                            WrappedNarrativeEngine.computeNormalizedCasinoNet(r.casino())).reversed()
                                    .thenComparing(WrappedReportDto::fullName))
                            .limit(MAX_HOF_LEADERS)
                            .map(r -> {
                                double net = WrappedNarrativeEngine.computeNormalizedCasinoNet(r.casino());
                                return new NominationEntryDto(
                                        r.studentId(),
                                        r.fullName(),
                                        r.groupName(),
                                        round2(net),
                                        formatCasinoSummaryShort(r.casino()),
                                        "Игр: " + r.casino().totalRounds()
                                );
                            })
                            .toList()
            ));

            nominations.add(new NominationDto(
                    "CASINO_SPONSOR",
                    "Главный спонсор Додепа",
                    "🎪",
                    reports.stream()
                            .filter(r -> r.casino() != null && r.casino().totalRounds() > 0
                                    && WrappedNarrativeEngine.computeNormalizedCasinoNet(r.casino()) < -EPSILON)
                            .sorted(Comparator.comparingDouble((WrappedReportDto r) ->
                                            WrappedNarrativeEngine.computeNormalizedCasinoNet(r.casino()))
                                    .thenComparing(WrappedReportDto::fullName))
                            .limit(MAX_HOF_LEADERS)
                            .map(r -> {
                                double net = WrappedNarrativeEngine.computeNormalizedCasinoNet(r.casino());
                                return new NominationEntryDto(
                                        r.studentId(),
                                        r.fullName(),
                                        r.groupName(),
                                        round2(net),
                                        formatCasinoSummaryShort(r.casino()),
                                        "Игр: " + r.casino().totalRounds()
                                );
                            })
                            .toList()
            ));
        }

        nominations.add(new NominationDto(
                "SCORE_SWING_CHAMPION",
                "Рекордсмен по правкам баллов",
                "🎢",
                reports.stream()
                        .filter(r -> r.scoreSwings() != null && r.scoreSwings().teacherChanges() != null
                                && r.scoreSwings().teacherChanges().totalChanges() > 0)
                        .sorted(Comparator.comparingInt((WrappedReportDto r) ->
                                        r.scoreSwings().teacherChanges().totalChanges()).reversed()
                                .thenComparing(WrappedReportDto::fullName))
                        .limit(MAX_HOF_LEADERS)
                        .map(r -> new NominationEntryDto(
                                r.studentId(),
                                r.fullName(),
                                r.groupName(),
                                r.scoreSwings().teacherChanges().totalChanges(),
                                r.scoreSwings().teacherChanges().totalChanges() + " правок",
                                "Всего событий: " + r.scoreSwings().totalScoreSwingEvents()
                        ))
                        .toList()
        ));

        return nominations;
    }

    static String buildPlainTextSummary(WrappedReportDto report, boolean includeCasino) {
        List<String> lines = new ArrayList<>();
        if (report.archetype() != null) {
            lines.add(report.archetype().emoji() + " " + report.archetype().title());
        }
        if (report.study() != null) {
            String gradeText = report.study().finalGrade() != null && report.study().finalGrade() > 0
                    ? String.valueOf(report.study().finalGrade())
                    : formatNumber(report.study().cumulativeGrade());
            lines.add("🎓 Итоговая оценка: " + gradeText + " · S-балл: " + formatPercent(report.study().sScore()));
            lines.add("🧪 Лабораторные: " + report.study().acceptedLabsCount() + "/" + report.study().labsTotalCount()
                    + " (" + formatNumber(report.study().labScore()) + "/" + formatNumber(report.study().labMax()) + ")");
        }
        if (report.ctf() != null) {
            String ctfLine = "🚩 CTF: " + report.ctf().uniqueSolvedCount() + " флагов";
            if (report.ctf().firstBloodsCount() > 0) {
                ctfLine += " · First Blood: " + report.ctf().firstBloodsCount();
            }
            lines.add(ctfLine);
        }
        if (includeCasino && report.casino() != null) {
            if (report.casino().totalRounds() == 0) {
                lines.add("🎰 Додеп: 0 игр — дзен ведомости");
            } else {
                String casinoSummary = formatCasinoSummaryShort(report.casino());
                lines.add("🎰 Додеп: " + report.casino().totalRounds() + " игр"
                        + (casinoSummary.isBlank() ? "" : " · " + casinoSummary));
            }
        }
        if (report.quotes() != null && report.quotes().archetype() != null && !report.quotes().archetype().isBlank()) {
            lines.add("");
            lines.add("✨ " + report.quotes().archetype().trim());
        }
        if (report.teacherNote() != null && !report.teacherNote().isBlank()) {
            lines.add("");
            lines.add("💬 От преподавателя: " + report.teacherNote().trim());
        }
        return String.join("\n", lines);
    }

    private Student requireEligibleStudent(UUID userId, WrappedConfigDto config) {
        Student student = studentRepository.findByUserId(userId)
                .orElseThrow(() -> new AccessDeniedException("Итоги семестра недоступны"));
        if (student.getStatus() != StudentStatus.ACTIVE) {
            throw new AccessDeniedException("Итоги семестра недоступны");
        }
        Map<UUID, AcademicGroup> groupMap = loadSingleStudentGroupMap(student);
        if (!configService.isStudentEligible(config, student, groupMap)) {
            throw new AccessDeniedException("Итоги семестра недоступны");
        }
        return student;
    }

    private Map<UUID, AcademicGroup> loadSingleStudentGroupMap(Student student) {
        UUID groupId = student.getGroupId();
        if (groupId == null) {
            return Map.of();
        }
        return academicGroupRepository.findById(groupId)
                .map(group -> Map.of(groupId, group))
                .orElseGet(Map::of);
    }

    private Optional<Long> findActiveTelegramChatId(UUID userId) {
        return db.sql("""
                        SELECT chat_id
                        FROM chat_telegram_links
                        WHERE teacher_id = :userId
                          AND enabled = TRUE
                          AND chat_id IS NOT NULL
                        """)
                .param("userId", userId, Types.OTHER)
                .query(Long.class)
                .optional();
    }

    private Optional<Instant> findLastTelegramSentAt(UUID userId) {
        return db.sql("""
                        SELECT last_sent_at
                        FROM wrapped_telegram_sends
                        WHERE user_id = :userId
                        """)
                .param("userId", userId, Types.OTHER)
                .query((rs, rowNum) -> {
                    Timestamp ts = rs.getTimestamp("last_sent_at");
                    return ts != null ? ts.toInstant() : null;
                })
                .optional();
    }

    private static WrappedMetricsAggregator.RankResult computePeerRank(
            Student student,
            double targetScore,
            List<Double> activePeerScores
    ) {
        List<Double> scores = new ArrayList<>();
        if (activePeerScores != null) {
            scores.addAll(activePeerScores);
        }
        if (scores.isEmpty() || student.getStatus() != StudentStatus.ACTIVE) {
            scores.add(targetScore);
        }
        return WrappedMetricsAggregator.computeRank(targetScore, scores);
    }

    private static QuizMetrics computeQuizMetrics(
            List<QuizAttempt> latestAttempts,
            Map<UUID, Integer> maxScoresByTest
    ) {
        int completedCount = 0;
        int scoredCount = 0;
        double sumPercent = 0.0;
        double bestPercent = 0.0;
        int perfectCount = 0;

        for (QuizAttempt attempt : latestAttempts) {
            completedCount++;
            int maxPoints = maxScoresByTest.getOrDefault(attempt.getQuizId(), 0);
            if (maxPoints <= 0) {
                continue;
            }
            double score = attempt.getScore() != null ? Math.max(0.0, attempt.getScore()) : 0.0;
            double pct = Math.min(100.0, round1(score * 100.0 / maxPoints));
            scoredCount++;
            sumPercent += pct;
            if (pct > bestPercent) {
                bestPercent = pct;
            }
            if (pct >= 100.0 - 1e-6) {
                perfectCount++;
            }
        }

        double avgPercent = scoredCount == 0 ? 0.0 : round1(sumPercent / scoredCount);
        return new QuizMetrics(completedCount, avgPercent, round1(bestPercent), perfectCount);
    }

    private static AttendanceMetrics computeAttendanceMetrics(List<StudentAttendance> rows) {
        int present = 0;
        int absent = 0;
        int excused = 0;
        for (StudentAttendance row : rows) {
            if (row == null || row.getStatus() == null) {
                continue;
            }
            switch (row.getStatus()) {
                case PRESENT -> present++;
                case ABSENT -> absent++;
                case EXCUSED -> excused++;
            }
        }
        int denominator = present + absent;
        Double percent = denominator == 0 ? null : round1(present * 100.0 / denominator);
        return new AttendanceMetrics(present, absent, excused, percent);
    }

    private static List<Instant> collectActivityTimestamps(
            CtfStatsDto ctf,
            ScoreSwingsDto swings,
            WrappedCasinoDto casino,
            List<QuizAttempt> quizAttempts
    ) {
        List<Instant> timestamps = new ArrayList<>();
        if (ctf != null && ctf.activityTimestamps() != null) {
            timestamps.addAll(ctf.activityTimestamps());
        }
        if (swings != null && swings.labActivityTimestamps() != null) {
            timestamps.addAll(swings.labActivityTimestamps());
        }
        if (casino != null && casino.activityTimestamps() != null) {
            timestamps.addAll(casino.activityTimestamps());
        }
        if (quizAttempts != null) {
            for (QuizAttempt qa : quizAttempts) {
                Instant ts = attemptTimestamp(qa);
                if (ts != null) {
                    timestamps.add(ts);
                }
            }
        }
        return timestamps;
    }

    private static Instant attemptTimestamp(QuizAttempt qa) {
        return qa.getCompletedAt() != null ? qa.getCompletedAt() : qa.getStartedAt();
    }

    private static boolean isWithinWindow(Instant ts, Instant from, Instant to) {
        if (ts == null) {
            return from == null && to == null;
        }
        if (from != null && ts.isBefore(from)) {
            return false;
        }
        return to == null || !ts.isAfter(to);
    }

    private static long computeRetryAfterSeconds(Instant lastSentAt, Instant now) {
        Instant allowedAt = lastSentAt.plus(TELEGRAM_COOLDOWN);
        long remainingMillis = Duration.between(now, allowedAt).toMillis();
        if (remainingMillis <= 0L) {
            return 0L;
        }
        return Math.max(1L, (remainingMillis + 999L) / 1000L);
    }

    private static WrappedTelegramSendResponse cooldownResponse(long retryAfterSeconds) {
        return new WrappedTelegramSendResponse(
                false,
                retryAfterSeconds,
                "Повторная отправка будет доступна через " + retryAfterSeconds + " сек."
        );
    }

    private static String formatCasinoSummaryShort(WrappedCasinoDto casino) {
        if (casino == null || casino.byCurrency() == null || casino.byCurrency().isEmpty()) {
            return "0";
        }
        List<String> parts = new ArrayList<>();
        appendCurrencyPart(parts, casino.byCurrency(), WrappedCasinoAggregator.UNIT_LAB, "ЛР");
        appendCurrencyPart(parts, casino.byCurrency(), WrappedCasinoAggregator.UNIT_KT, "КТ");
        appendCurrencyPart(parts, casino.byCurrency(), WrappedCasinoAggregator.UNIT_CTF, "CTF");
        return parts.isEmpty() ? "0" : String.join(", ", parts);
    }

    private static void appendCurrencyPart(
            List<String> parts,
            Map<String, CurrencySummary> byCurrency,
            String unit,
            String label
    ) {
        CurrencySummary summary = byCurrency.get(unit);
        if (summary == null || Math.abs(summary.net()) <= EPSILON) {
            return;
        }
        parts.add(formatSigned(summary.net()) + " " + label);
    }

    private static String formatDuration(long seconds) {
        if (seconds < 60) {
            return seconds + " сек";
        }
        long mins = seconds / 60;
        long remSec = seconds % 60;
        return remSec == 0 ? mins + " мин" : mins + " мин " + remSec + " сек";
    }

    private static String formatPercent(double value) {
        return formatNumber(round1(value)) + "%";
    }

    private static String formatSigned(double value) {
        double rounded = round2(value);
        String prefix = rounded > 0 ? "+" : "";
        return prefix + formatNumber(rounded);
    }

    private static String formatNumber(double value) {
        if (!Double.isFinite(value)) {
            return "0";
        }
        double rounded = round2(value);
        if (Math.abs(rounded - Math.rint(rounded)) <= EPSILON) {
            return String.valueOf((long) Math.rint(rounded));
        }
        return BigDecimal.valueOf(rounded).stripTrailingZeros().toPlainString();
    }

    private static double round1(double value) {
        if (!Double.isFinite(value)) {
            return 0.0;
        }
        return BigDecimal.valueOf(value).setScale(1, RoundingMode.HALF_UP).doubleValue();
    }

    private static double round2(double value) {
        if (!Double.isFinite(value)) {
            return 0.0;
        }
        return BigDecimal.valueOf(value).setScale(2, RoundingMode.HALF_UP).doubleValue();
    }

    private static String clamp(String value, int maxLength) {
        if (value == null || value.length() <= maxLength) {
            return value == null ? "" : value;
        }
        return value.substring(0, maxLength - 1) + "…";
    }

    private static OffsetDateTime toUtcOffsetDateTime(Instant instant) {
        return OffsetDateTime.ofInstant(instant, ZoneOffset.UTC);
    }

    private static UUID requireUserId(User currentUser) {
        if (currentUser == null || currentUser.getId() == null) {
            throw new AccessDeniedException("Authentication is required");
        }
        return currentUser.getId();
    }

    private static CtfStatsDto emptyCtfStats() {
        return new CtfStatsDto(0, 0, 0, 0, 0.0, 0, 0, null, null, null, List.of(), List.of());
    }

    private static <T> List<T> safeList(List<T> list) {
        return list == null ? List.of() : list;
    }

    private static <K, V> Map<K, V> safeMap(Map<K, V> map) {
        return map == null ? Map.of() : map;
    }

    private record QuizMetrics(int completedCount, double avgPercent, double bestPercent, int perfectCount) {}
    private record AttendanceMetrics(int presentCount, int absentCount, int excusedCount, Double attendancePercent) {}
}
