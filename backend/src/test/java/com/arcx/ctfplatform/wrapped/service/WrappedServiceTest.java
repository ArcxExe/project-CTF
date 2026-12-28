package com.arcx.ctfplatform.wrapped.service;

import com.arcx.ctfplatform.academic.attendance.entity.AttendanceStatus;
import com.arcx.ctfplatform.academic.attendance.entity.StudentAttendance;
import com.arcx.ctfplatform.academic.attendance.repository.StudentAttendanceRepository;
import com.arcx.ctfplatform.academic.entity.AcademicFlow;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.gradebook.GradebookRowDto;
import com.arcx.ctfplatform.academic.gradebook.GradebookService;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.notifications.event.NotificationsPersistedEvent;
import com.arcx.ctfplatform.students.repository.lab.StudentLabRepository;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;
import com.arcx.ctfplatform.tests.entity.QuizQuestion;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.QuizQuestionRepository;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.wrapped.dto.WrappedCasinoDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedCasinoDto.CasinoGameCode;
import com.arcx.ctfplatform.wrapped.dto.WrappedCasinoDto.CurrencySummary;
import com.arcx.ctfplatform.wrapped.dto.WrappedCasinoDto.FavoriteGame;
import com.arcx.ctfplatform.wrapped.dto.WrappedConfigDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedHallOfFameDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.CtfStatsDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.FastestSolveDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.PromoChangesDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.RhythmDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.ScoreSwingsDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.SocialStatsDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.TeacherChangesDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedStatusDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedTelegramSendResponse;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.server.ResponseStatusException;

import java.sql.Timestamp;
import java.sql.Types;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class WrappedServiceTest {

    private static final Instant NOW = Instant.parse("2026-12-27T12:00:00Z");

    @Mock
    private WrappedConfigService configService;
    @Mock
    private WrappedCasinoAggregator casinoAggregator;
    @Mock
    private WrappedScoreSwingsAggregator scoreSwingsAggregator;
    @Mock
    private WrappedMetricsAggregator metricsAggregator;
    @Mock
    private GradebookService gradebookService;
    @Mock
    private StudentAttendanceRepository attendanceRepository;
    @Mock
    private QuizAttemptRepository quizAttemptRepository;
    @Mock
    private QuizQuestionRepository quizQuestionRepository;
    @Mock
    private StudentLabRepository studentLabRepository;
    @Mock
    private StudentRepository studentRepository;
    @Mock
    private AcademicGroupRepository academicGroupRepository;
    @Mock
    private JdbcClient jdbcClient;
    @Mock
    private ApplicationEventPublisher eventPublisher;

    private WrappedNarrativeEngine narrativeEngine;
    private WrappedService service;

    @BeforeEach
    void setUp() {
        narrativeEngine = new WrappedNarrativeEngine();
        TimeProvider timeProvider = new TimeProvider(Clock.fixed(NOW, ZoneOffset.UTC));
        lenient().when(metricsAggregator.getZoneId()).thenReturn(ZoneId.of("UTC"));
        lenient().when(metricsAggregator.aggregateRhythm(any(), any())).thenReturn(
                new RhythmDto(new int[24], 23, 2, "Вторник", 60.0, 5, 3, 10)
        );
        service = new WrappedService(
                configService,
                casinoAggregator,
                scoreSwingsAggregator,
                metricsAggregator,
                narrativeEngine,
                gradebookService,
                attendanceRepository,
                quizAttemptRepository,
                quizQuestionRepository,
                studentLabRepository,
                studentRepository,
                academicGroupRepository,
                jdbcClient,
                eventPublisher,
                timeProvider
        );
    }

    @Test
    void status_returnsUnavailableForUnlinkedPendingBlockedDisqualifiedOrDisabled() {
        WrappedConfigDto enabledConfig = config(true, "ALL", true, true, "Молодцы!");
        WrappedConfigDto disabledConfig = config(false, "ALL", true, true, "Молодцы!");

        UUID unlinkedUserId = UUID.randomUUID();
        User unlinkedUser = studentUser(unlinkedUserId);
        when(configService.getConfig()).thenReturn(enabledConfig);
        when(studentRepository.findByUserId(unlinkedUserId)).thenReturn(Optional.empty());
        mockTelegramLinkLookup(unlinkedUserId, null);

        WrappedStatusDto unlinkedStatus = service.getStatus(unlinkedUser);
        assertThat(unlinkedStatus.available()).isFalse();
        assertThat(unlinkedStatus.showBanner()).isFalse();
        assertThat(unlinkedStatus.periodTitle()).isEqualTo("Осень 2026");
        assertThat(unlinkedStatus.telegramLinked()).isFalse();

        for (StudentStatus badStatus : List.of(
                StudentStatus.PENDING_BINDING_VERIFICATION,
                StudentStatus.BLOCKED,
                StudentStatus.DISQUALIFIED
        )) {
            UUID userId = UUID.randomUUID();
            User user = studentUser(userId);
            Student student = student(UUID.randomUUID(), userId, "Тест " + badStatus, null, badStatus);
            when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(student));
            mockTelegramLinkLookup(userId, 12345L);

            WrappedStatusDto status = service.getStatus(user);
            assertThat(status.available()).isFalse();
            assertThat(status.showBanner()).isFalse();
            assertThat(status.telegramLinked()).isTrue();
        }

        UUID activeUserId = UUID.randomUUID();
        User activeUser = studentUser(activeUserId);
        Student activeStudent = student(UUID.randomUUID(), activeUserId, "Иванов Иван", null, StudentStatus.ACTIVE);
        when(configService.getConfig()).thenReturn(disabledConfig);
        when(studentRepository.findByUserId(activeUserId)).thenReturn(Optional.of(activeStudent));
        when(configService.isStudentEligible(eq(disabledConfig), eq(activeStudent), any())).thenReturn(false);
        mockTelegramLinkLookup(activeUserId, 777L);

        WrappedStatusDto disabledStatus = service.getStatus(activeUser);
        assertThat(disabledStatus.available()).isFalse();
        assertThat(disabledStatus.showBanner()).isFalse();
        assertThat(disabledStatus.telegramLinked()).isTrue();

        when(configService.getConfig()).thenReturn(enabledConfig);
        when(configService.isStudentEligible(eq(enabledConfig), eq(activeStudent), any())).thenReturn(true);
        WrappedStatusDto availableStatus = service.getStatus(activeUser);
        assertThat(availableStatus.available()).isTrue();
        assertThat(availableStatus.showBanner()).isTrue();
        assertThat(availableStatus.telegramLinked()).isTrue();
    }

    @Test
    void getMyWrapped_throwsForbiddenWhenDisabledOrOutOfScope() {
        UUID userId = UUID.randomUUID();
        User user = studentUser(userId);
        Student activeStudent = student(UUID.randomUUID(), userId, "Иванов Иван", null, StudentStatus.ACTIVE);
        WrappedConfigDto disabledConfig = config(false, "ALL", true, true, null);
        WrappedConfigDto scopedConfig = new WrappedConfigDto(
                true, "Осень 2026", null, null, "SCOPED",
                List.of(UUID.randomUUID()), List.of(), true, true, null, NOW
        );

        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(activeStudent));

        when(configService.getConfig()).thenReturn(disabledConfig);
        when(configService.isStudentEligible(eq(disabledConfig), eq(activeStudent), any())).thenReturn(false);
        assertThatThrownBy(() -> service.getMyWrapped(user))
                .isInstanceOf(AccessDeniedException.class);

        when(configService.getConfig()).thenReturn(scopedConfig);
        when(configService.isStudentEligible(eq(scopedConfig), eq(activeStudent), any())).thenReturn(false);
        assertThatThrownBy(() -> service.getMyWrapped(user))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void sendTelegram_returns400WhenTelegramNotLinked_429DuringCooldown_andEnqueuesPlainTextSummaryWithoutHtmlTagsEvenWithSpecialChars() {
        UUID userId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID groupId = UUID.randomUUID();
        AcademicGroup group = AcademicGroup.builder().id(groupId).name("ИВТ-101").build();
        User user = studentUser(userId);
        Student student = student(studentId, userId, "Петров <Иван> & Ко", group, StudentStatus.ACTIVE);
        WrappedConfigDto cfg = config(true, "ALL", true, true, "Отличная работа! <A & B>");

        when(configService.getConfig()).thenReturn(cfg);
        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(student));
        when(academicGroupRepository.findById(groupId)).thenReturn(Optional.of(group));
        when(configService.isStudentEligible(eq(cfg), eq(student), any())).thenReturn(true);

        // Case 1: Telegram not linked -> 400
        mockTelegramLinkLookup(userId, null);
        assertThatThrownBy(() -> service.sendToTelegram(user))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));

        // Case 2: Within 5-minute cooldown -> 429 response with retryAfterSeconds
        mockTelegramLinkLookup(userId, 4242L);
        mockLastSentLookup(userId, NOW.minusSeconds(120));
        WrappedTelegramSendResponse cooldownResp = service.sendToTelegram(user);
        assertThat(cooldownResp.queued()).isFalse();
        assertThat(cooldownResp.retryAfterSeconds()).isEqualTo(180L);
        verify(eventPublisher, never()).publishEvent(any());

        // Case 3: No cooldown -> enqueues plain-text summary (no HTML tags) & publishes event
        stubSingleStudentReportData(student, group, 82.5, 4, 3, 2, 18, Map.of("CTF", 12.0));
        JdbcClient.StatementSpec linkSpec = mockQuerySingleOptional(4242L);
        JdbcClient.StatementSpec lastSentSpec = mockLastSentQuerySpec(null);
        JdbcClient.StatementSpec upsertSpec = mockUpdateResult(1);
        JdbcClient.StatementSpec insertSpec = mockUpdateResult(1);

        when(jdbcClient.sql(anyString())).thenAnswer(inv -> {
            String sql = inv.getArgument(0, String.class);
            if (sql.contains("FROM chat_telegram_links")) {
                return linkSpec;
            }
            if (sql.contains("FROM wrapped_telegram_sends")) {
                return lastSentSpec;
            }
            if (sql.contains("INSERT INTO wrapped_telegram_sends")) {
                return upsertSpec;
            }
            if (sql.contains("INSERT INTO telegram_notification_queue")) {
                return insertSpec;
            }
            throw new AssertionError("Unexpected SQL: " + sql);
        });

        WrappedTelegramSendResponse sent = service.sendToTelegram(user);
        assertThat(sent.queued()).isTrue();
        assertThat(sent.retryAfterSeconds()).isZero();

        ArgumentCaptor<Object> bodyCaptor = ArgumentCaptor.forClass(Object.class);
        ArgumentCaptor<Object> titleCaptor = ArgumentCaptor.forClass(Object.class);
        verify(insertSpec).param(eq("title"), titleCaptor.capture(), eq(Types.VARCHAR));
        verify(insertSpec).param(eq("body"), bodyCaptor.capture(), eq(Types.VARCHAR));
        verify(insertSpec).param(eq("link"), eq("/participant/wrapped"), eq(Types.VARCHAR));
        verify(insertSpec).param(eq("type"), eq("WRAPPED_SUMMARY"), eq(Types.VARCHAR));
        verify(upsertSpec).param(eq("now"), eq(NOW.atOffset(ZoneOffset.UTC)), eq(Types.TIMESTAMP_WITH_TIMEZONE));
        verify(upsertSpec).param(eq("cooldownCutoff"), eq(NOW.minusSeconds(300).atOffset(ZoneOffset.UTC)), eq(Types.TIMESTAMP_WITH_TIMEZONE));

        String body = String.valueOf(bodyCaptor.getValue());
        assertThat(body).contains("Отличная работа! <A & B>");
        assertThat(body).contains("S-балл: 82.5").doesNotContain("S-балл: 82.5%");
        assertThat(body).doesNotContain("<b>", "</b>", "<i>", "</i>", "<a ", "</a>", "<br>", "<code>");
        assertThat(String.valueOf(titleCaptor.getValue())).contains("Осень 2026");

        verify(eventPublisher).publishEvent(new NotificationsPersistedEvent(Set.of(userId), true));
    }

    @Test
    void hallOfFame_includesOnlyActiveStudentsAndIgnoresVisibilityScope() {
        UUID flowId = UUID.randomUUID();
        UUID otherFlowId = UUID.randomUUID();
        UUID groupId = UUID.randomUUID();
        UUID otherGroupId = UUID.randomUUID();

        AcademicFlow targetFlow = AcademicFlow.builder().id(flowId).name("Поток 1").academicYear("2026").build();
        AcademicFlow otherFlow = AcademicFlow.builder().id(otherFlowId).name("Поток 2").academicYear("2026").build();
        AcademicGroup targetGroup = AcademicGroup.builder().id(groupId).name("G1").academicFlow(targetFlow).build();
        AcademicGroup otherGroup = AcademicGroup.builder().id(otherGroupId).name("G2").academicFlow(otherFlow).build();

        Student active1 = student(UUID.randomUUID(), UUID.randomUUID(), "Активный 1", targetGroup, StudentStatus.ACTIVE);
        Student active2 = student(UUID.randomUUID(), UUID.randomUUID(), "Активный 2", targetGroup, StudentStatus.ACTIVE);
        Student pending = student(UUID.randomUUID(), UUID.randomUUID(), "Ожидающий", targetGroup, StudentStatus.PENDING_BINDING_VERIFICATION);
        Student blocked = student(UUID.randomUUID(), UUID.randomUUID(), "Заблокированный", targetGroup, StudentStatus.BLOCKED);
        Student disqualified = student(UUID.randomUUID(), UUID.randomUUID(), "Дисквалифицированный", targetGroup, StudentStatus.DISQUALIFIED);
        Student otherGroupActive = student(UUID.randomUUID(), UUID.randomUUID(), "Другая группа", otherGroup, StudentStatus.ACTIVE);

        // Visibility scope restricts to otherFlowId, and campaign is disabled — hall-of-fame must IGNORE both
        WrappedConfigDto scopedDisabled = new WrappedConfigDto(
                false, "Осень 2026", null, null, "SCOPED",
                List.of(otherFlowId), List.of(otherGroupId), true, false, null, NOW
        );
        when(configService.getConfig()).thenReturn(scopedDisabled);
        when(studentRepository.findAllWithAcademicGroup()).thenReturn(
                List.of(active1, active2, pending, blocked, disqualified, otherGroupActive)
        );
        when(academicGroupRepository.findAll()).thenReturn(List.of(targetGroup, otherGroup));
        when(gradebookService.getGradebook(null, null)).thenReturn(List.of(
                gradebookRow(active1, 90.0, 5, 110.0, 7),
                gradebookRow(active2, 65.0, 4, 80.0, 5),
                gradebookRow(pending, 99.0, 5, 143.0, 8),
                gradebookRow(blocked, 99.0, 5, 143.0, 8),
                gradebookRow(disqualified, 99.0, 5, 143.0, 8),
                gradebookRow(otherGroupActive, 80.0, 4, 100.0, 6)
        ));
        when(attendanceRepository.findByStudentIdIn(anyCollection())).thenReturn(List.of());
        when(quizAttemptRepository.findAllByStudentIdIn(anyCollection())).thenAnswer(inv -> {
            Collection<UUID> ids = inv.getArgument(0);
            assertThat(ids).containsExactlyInAnyOrder(active1.getId(), active2.getId());
            return List.of();
        });
        when(studentLabRepository.findAllByStudentIdIn(anyCollection())).thenReturn(List.of());

        when(casinoAggregator.aggregateForStudents(anyCollection(), any(), any())).thenAnswer(inv -> {
            Collection<UUID> ids = inv.getArgument(0);
            assertThat(ids).containsExactlyInAnyOrder(active1.getId(), active2.getId());
            return Map.of(
                    active1.getId(), casinoDto(18, Map.of("CTF", 20.0), 3),
                    active2.getId(), casinoDto(25, Map.of("LAB", -40.0), 5)
            );
        });
        when(scoreSwingsAggregator.aggregateForStudents(anyCollection(), any(), any(), any())).thenReturn(Map.of(
                active1.getId(), swingsDto(9, 3),
                active2.getId(), swingsDto(2, 5)
        ));
        when(metricsAggregator.aggregateCtfForStudents(anyCollection(), any(), any())).thenReturn(Map.of(
                active1.getId(), new CtfStatsDto(10, 10, 10, 0, 100.0, 10, 4,
                        new FastestSolveDto("Baby Web", "Web", 42), null, "Web", List.of(), List.of()),
                active2.getId(), new CtfStatsDto(6, 12, 6, 6, 50.0, 2, 1,
                        new FastestSolveDto("Pwn 1", "Pwn", 120), null, "Pwn", List.of(), List.of())
        ));
        when(metricsAggregator.aggregateSocialForStudents(anyCollection(), any(), any())).thenReturn(Map.of(
                active1.getId(), new SocialStatsDto(3, 8, 2),
                active2.getId(), new SocialStatsDto(1, 2, 1)
        ));

        WrappedHallOfFameDto hof = service.getHallOfFame(flowId, groupId);

        assertThat(hof.studentsCount()).isEqualTo(2);
        assertThat(hof.flowId()).isEqualTo(flowId);
        assertThat(hof.groupId()).isEqualTo(groupId);
        assertThat(hof.summary().totalFirstBloods()).isEqualTo(5);
        assertThat(hof.summary().totalCtfSolves()).isEqualTo(16);
        assertThat(hof.nominations())
                .extracting(WrappedHallOfFameDto.NominationDto::code)
                .containsExactly(
                        "FIRST_BLOOD_KING",
                        "FASTEST_SOLVE",
                        "NIGHT_OWL",
                        "SNIPER",
                        "CASINO_LUCKY",
                        "CASINO_SPONSOR",
                        "SCORE_SWING_CHAMPION"
                );
        assertThat(hof.nominations().get(0).leaders().get(0).studentId()).isEqualTo(active1.getId());
        assertThat(hof.nominations().get(4).leaders().get(0).studentId()).isEqualTo(active1.getId());
        assertThat(hof.nominations().get(5).leaders().get(0).studentId()).isEqualTo(active2.getId());
        verify(configService, never()).isStudentEligible(any(), any(), any());
        verify(quizAttemptRepository, never()).findAll();
    }

    @Test
    void adminPreview_worksEvenWhenCampaignDisabled() {
        UUID studentId = UUID.randomUUID();
        UUID groupId = UUID.randomUUID();
        AcademicGroup group = AcademicGroup.builder().id(groupId).name("ИВТ-202").build();
        Student student = student(studentId, UUID.randomUUID(), "Сидоров Пётр", group, StudentStatus.ACTIVE);
        WrappedConfigDto disabledConfig = config(false, "ALL", false, false, "Черновик");

        when(configService.getConfig()).thenReturn(disabledConfig);
        when(studentRepository.findByIdWithAcademicGroup(studentId)).thenReturn(Optional.of(student));
        when(studentRepository.findAllWithAcademicGroup()).thenReturn(List.of(student));
        when(academicGroupRepository.findAll()).thenReturn(List.of(group));
        when(gradebookService.getGradebook(null, null)).thenReturn(List.of(
                gradebookRow(student, 77.0, 4, 120.0, 7)
        ));
        when(attendanceRepository.findByStudentIdIn(anyCollection())).thenReturn(List.of(
                StudentAttendance.builder().student(student).status(AttendanceStatus.PRESENT).build(),
                StudentAttendance.builder().student(student).status(AttendanceStatus.EXCUSED).build(),
                StudentAttendance.builder().student(student).status(AttendanceStatus.ABSENT).build()
        ));
        UUID quizId = UUID.randomUUID();
        when(quizAttemptRepository.findAllByStudentIdIn(List.of(studentId))).thenReturn(List.of(
                QuizAttempt.builder()
                        .id(UUID.randomUUID())
                        .quizId(quizId)
                        .studentId(studentId)
                        .attemptNumber(1)
                        .status(QuizAttemptStatus.COMPLETED)
                        .score(20.0)
                        .startedAt(NOW.minusSeconds(3600))
                        .completedAt(NOW.minusSeconds(1800))
                        .build()
        ));
        when(quizQuestionRepository.findAllByTestIdIn(anyCollection())).thenReturn(List.of(
                QuizQuestion.builder().testId(quizId).points(20).build()
        ));
        when(studentLabRepository.findAllByStudentIdIn(anyCollection())).thenReturn(List.of());
        when(scoreSwingsAggregator.aggregateForStudents(anyCollection(), any(), any(), any()))
                .thenReturn(Map.of(studentId, swingsDto(3, 0)));
        when(metricsAggregator.aggregateCtfForStudents(anyCollection(), any(), any())).thenReturn(Map.of(
                studentId, new CtfStatsDto(5, 6, 5, 1, 83.3, 4, 1, null, null, "Crypto", List.of(), List.of())
        ));
        when(metricsAggregator.aggregateSocialForStudents(anyCollection(), any(), any())).thenReturn(Map.of(
                studentId, new SocialStatsDto(2, 4, 1)
        ));

        WrappedReportDto report = service.getStudentWrappedForAdmin(studentId);

        assertThat(report.studentId()).isEqualTo(studentId);
        assertThat(report.fullName()).isEqualTo("Сидоров Пётр");
        assertThat(report.groupName()).isEqualTo("ИВТ-202");
        assertThat(report.casino()).isNull();
        assertThat(report.study().groupRank()).isEqualTo(1);
        assertThat(report.study().groupTotal()).isEqualTo(1);
        assertThat(report.study().groupPercentile()).isEqualTo(100.0);
        assertThat(report.study().attendancePercent()).isEqualTo(50.0);
        assertThat(report.study().quizzesCompleted()).isEqualTo(1);
        assertThat(report.study().perfectQuizzesCount()).isEqualTo(1);
        assertThat(report.study().quizBestPercent()).isEqualTo(100.0);
        assertThat(report.teacherNote()).isEqualTo("Черновик");
        verify(casinoAggregator, never()).aggregateForStudents(anyCollection(), any(), any());
    }

    private void stubSingleStudentReportData(
            Student student,
            AcademicGroup group,
            double sScore,
            int finalGrade,
            int uniqueSolved,
            int firstBloods,
            int casinoRounds,
            Map<String, Double> netByUnit
    ) {
        UUID studentId = student.getId();
        when(studentRepository.findAllWithAcademicGroup()).thenReturn(List.of(student));
        when(academicGroupRepository.findAll()).thenReturn(List.of(group));
        when(gradebookService.getGradebook(null, null)).thenReturn(List.of(
                gradebookRow(student, sScore, finalGrade, 100.0, 6)
        ));
        when(attendanceRepository.findByStudentIdIn(anyCollection())).thenReturn(List.of());
        when(quizAttemptRepository.findAllByStudentIdIn(List.of(studentId))).thenReturn(List.of());
        when(studentLabRepository.findAllByStudentIdIn(anyCollection())).thenReturn(List.of());
        when(casinoAggregator.aggregateForStudents(anyCollection(), any(), any()))
                .thenReturn(Map.of(studentId, casinoDto(casinoRounds, netByUnit, 2)));
        when(scoreSwingsAggregator.aggregateForStudents(anyCollection(), any(), any(), any()))
                .thenReturn(Map.of(studentId, swingsDto(1, 2)));
        when(metricsAggregator.aggregateCtfForStudents(anyCollection(), any(), any())).thenReturn(Map.of(
                studentId, new CtfStatsDto(uniqueSolved, uniqueSolved, uniqueSolved, 0, 100.0,
                        uniqueSolved, firstBloods, null, null, "Web", List.of(), List.of())
        ));
        when(metricsAggregator.aggregateSocialForStudents(anyCollection(), any(), any())).thenReturn(Map.of(
                studentId, new SocialStatsDto(1, 2, 1)
        ));
    }

    private void mockTelegramLinkLookup(UUID userId, Long chatId) {
        JdbcClient.StatementSpec spec = mockQuerySingleOptional(chatId);
        lenient().when(jdbcClient.sql(contains("FROM chat_telegram_links"))).thenReturn(spec);
    }

    private void mockLastSentLookup(UUID userId, Instant lastSentAt) {
        JdbcClient.StatementSpec spec = mockLastSentQuerySpec(lastSentAt);
        lenient().when(jdbcClient.sql(contains("FROM wrapped_telegram_sends"))).thenReturn(spec);
    }

    @SuppressWarnings("unchecked")
    private JdbcClient.StatementSpec mockLastSentQuerySpec(Instant lastSentAt) {
        JdbcClient.StatementSpec spec = mock(JdbcClient.StatementSpec.class);
        JdbcClient.MappedQuerySpec<Instant> mapped = mock(JdbcClient.MappedQuerySpec.class);
        lenient().when(spec.param(anyString(), any())).thenReturn(spec);
        lenient().when(spec.param(anyString(), any(), anyInt())).thenReturn(spec);
        lenient().when(spec.query(any(RowMapper.class))).thenAnswer(inv -> {
            RowMapper<Instant> mapper = inv.getArgument(0);
            java.sql.ResultSet rs = mock(java.sql.ResultSet.class);
            lenient().when(rs.getTimestamp("last_sent_at"))
                    .thenReturn(lastSentAt != null ? Timestamp.from(lastSentAt) : null);
            Instant value = mapper.mapRow(rs, 0);
            lenient().when(mapped.optional()).thenReturn(Optional.ofNullable(value));
            return mapped;
        });
        return spec;
    }

    @SuppressWarnings("unchecked")
    private <T> JdbcClient.StatementSpec mockQuerySingleOptional(T value) {
        JdbcClient.StatementSpec spec = mock(JdbcClient.StatementSpec.class);
        JdbcClient.MappedQuerySpec<T> mapped = mock(JdbcClient.MappedQuerySpec.class);
        lenient().when(spec.param(anyString(), any())).thenReturn(spec);
        lenient().when(spec.param(anyString(), any(), anyInt())).thenReturn(spec);
        lenient().when(spec.query(any(Class.class))).thenReturn(mapped);
        lenient().when(mapped.optional()).thenReturn(Optional.ofNullable(value));
        return spec;
    }

    private JdbcClient.StatementSpec mockUpdateResult(int affectedRows) {
        JdbcClient.StatementSpec spec = mock(JdbcClient.StatementSpec.class);
        lenient().when(spec.param(anyString(), any())).thenReturn(spec);
        lenient().when(spec.param(anyString(), any(), anyInt())).thenReturn(spec);
        lenient().when(spec.update()).thenReturn(affectedRows);
        return spec;
    }

    private static WrappedConfigDto config(
            boolean enabled,
            String scope,
            boolean includeCasino,
            boolean showBanner,
            String teacherNote
    ) {
        return new WrappedConfigDto(
                enabled, "Осень 2026", null, null, scope,
                List.of(), List.of(), includeCasino, showBanner, teacherNote, NOW
        );
    }

    private static User studentUser(UUID id) {
        return User.builder()
                .id(id)
                .username("user_" + id.toString().substring(0, 6))
                .email(id.toString().substring(0, 6) + "@example.com")
                .role(Role.STUDENT)
                .build();
    }

    private static Student student(UUID id, UUID userId, String fullName, AcademicGroup group, StudentStatus status) {
        String[] parts = fullName.split(" ", 2);
        return Student.builder()
                .id(id)
                .userId(userId)
                .lastName(parts[0])
                .firstName(parts.length > 1 ? parts[1] : "")
                .studentCode("SC-" + id.toString().substring(0, 6))
                .academicGroup(group)
                .status(status)
                .build();
    }

    private static GradebookRowDto gradebookRow(
            Student student,
            double sScore,
            int finalGrade,
            double totalLab,
            int acceptedLabs
    ) {
        return new GradebookRowDto(
                student.getId(), 1, null, student.getFullName(), student.getStudentCode(),
                student.getGroupId(), student.getAcademicGroup() != null ? student.getAcademicGroup().getName() : null,
                student.getStatus().name(), Map.of(), totalLab, acceptedLabs, true, 0.0,
                0.0, 0.0, 0.0, 0.0, 50.0, 0.0, 0.0, 20, 1.0, 0.0, null,
                sScore, finalGrade, finalGrade, finalGrade,
                25.0, 25.0, 25.0, 25.0, 100.0, 243.0, 40, finalGrade
        );
    }

    private static WrappedCasinoDto casinoDto(int rounds, Map<String, Double> netByUnit, int scoreChanges) {
        Map<String, CurrencySummary> byCurrency = new java.util.LinkedHashMap<>();
        netByUnit.forEach((unit, net) -> byCurrency.put(
                unit,
                new CurrencySummary(Math.abs(net), Math.max(net, 0.0), Math.max(-net, 0.0), net, null, null)
        ));
        return new WrappedCasinoDto(
                rounds, rounds / 2, rounds - rounds / 2, 50.0,
                rounds > 0 ? new FavoriteGame(CasinoGameCode.CRASH, "Краш", rounds) : null,
                byCurrency, Map.of(), Map.of(), List.of(), 3.5, 1, 0, scoreChanges, List.of()
        );
    }

    private static ScoreSwingsDto swingsDto(int teacherChanges, int casinoChanges) {
        return new ScoreSwingsDto(
                new TeacherChangesDto(teacherChanges, teacherChanges, 0, 5.0, 0.0, 0, 0, null, null),
                new PromoChangesDto(0, List.of(), 0.0, 0.0, 0.0),
                casinoChanges,
                teacherChanges + casinoChanges,
                List.of()
        );
    }
}
