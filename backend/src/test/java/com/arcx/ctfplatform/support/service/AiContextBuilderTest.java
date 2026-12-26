package com.arcx.ctfplatform.support.service;

import com.arcx.ctfplatform.academic.attendance.dto.StudentAttendanceRowDto;
import com.arcx.ctfplatform.academic.attendance.entity.AttendanceStatus;
import com.arcx.ctfplatform.academic.attendance.service.AttendanceService;
import com.arcx.ctfplatform.academic.entity.AcademicFlow;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.GradingScale;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.gradebook.GradebookRowDto;
import com.arcx.ctfplatform.academic.gradebook.GradebookService;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.academic.service.GradingService;
import com.arcx.ctfplatform.attempts.entity.Attempt;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.challenges.dto.CtfTaskResponse;
import com.arcx.ctfplatform.challenges.entity.TaskType;
import com.arcx.ctfplatform.competitions.dto.CompetitionResponse;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;
import com.arcx.ctfplatform.competitions.service.CompetitionService;
import com.arcx.ctfplatform.materials.dto.CourseMaterialResponse;
import com.arcx.ctfplatform.materials.entity.MaterialCategory;
import com.arcx.ctfplatform.materials.entity.MaterialVisibilityScope;
import com.arcx.ctfplatform.materials.service.CourseMaterialService;
import com.arcx.ctfplatform.support.entity.AiProvider;
import com.arcx.ctfplatform.support.entity.AiSupportSettings;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.entity.UserStatus;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AiContextBuilderTest {

    @Mock
    private GradebookService gradebookService;
    @Mock
    private AttendanceService attendanceService;
    @Mock
    private GradingService gradingService;
    @Mock
    private CourseMaterialService courseMaterialService;
    @Mock
    private CompetitionService competitionService;
    @Mock
    private StudentRepository studentRepository;
    @Mock
    private AttemptRepository attemptRepository;

    private AiContextBuilder contextBuilder;
    private User studentUser;

    @BeforeEach
    void setUp() {
        contextBuilder = new AiContextBuilder(
                gradebookService,
                attendanceService,
                gradingService,
                courseMaterialService,
                competitionService,
                studentRepository,
                attemptRepository
        );
        studentUser = User.builder()
                .id(UUID.randomUUID())
                .username("ivanov_ii")
                .email("ivanov@example.com")
                .passwordHash("hash")
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .build();
    }

    @Test
    void buildsAllEnabledSectionsWithoutSensitiveIdentifiersOrFlags() {
        UUID flowId = UUID.randomUUID();
        UUID otherFlowId = UUID.randomUUID();
        UUID groupId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID solvedTaskId = UUID.randomUUID();
        UUID openTaskId = UUID.randomUUID();

        AcademicFlow flow = AcademicFlow.builder()
                .id(flowId)
                .name("Поток 2026")
                .academicYear("2025/2026")
                .build();
        AcademicGroup group = AcademicGroup.builder()
                .id(groupId)
                .name("ИБ-31")
                .academicFlow(flow)
                .build();
        Student student = Student.builder()
                .id(studentId)
                .userId(studentUser.getId())
                .firstName("Иван")
                .lastName("Иванов")
                .studentCode("SECRET-CODE")
                .tokenInfo("SECRET-TOK")
                .academicGroup(group)
                .status(StudentStatus.ACTIVE)
                .build();

        GradebookRowDto row = new GradebookRowDto(
                studentId,
                1,
                2,
                "Иванов Иван",
                "SECRET-CODE",
                groupId,
                "ИБ-31",
                "ACTIVE",
                Map.of(1, new GradebookRowDto.LabCellDto(1, 10.0, 10.0, 5.0, 5.0, 5.0, 5.0, 1.0, true)),
                72.0,
                6,
                true,
                80.0,
                20.0,
                22.0,
                18.0,
                24.0,
                84.0,
                84.0,
                156.0,
                35,
                0.88,
                87.5,
                "SECRET-TOK",
                83.2,
                null,
                4,
                4
        );

        StudentAttendanceRowDto attendance = new StudentAttendanceRowDto(
                studentId,
                1,
                2,
                "Иванов Иван",
                "ИБ-31",
                Map.of(1, AttendanceStatus.PRESENT, 2, AttendanceStatus.ABSENT),
                Map.of(1, AttendanceStatus.PRESENT, 2, AttendanceStatus.EXCUSED),
                1,
                1,
                1,
                66.7
        );

        GradingScale flowFive = GradingScale.builder()
                .flowId(flowId)
                .minCoefficient(new BigDecimal("0.88"))
                .maxCoefficient(new BigDecimal("1.00"))
                .grade(5)
                .gradeName("Отлично")
                .build();
        GradingScale flowFour = GradingScale.builder()
                .flowId(flowId)
                .minCoefficient(new BigDecimal("0.72"))
                .maxCoefficient(new BigDecimal("0.87"))
                .grade(4)
                .gradeName("Хорошо")
                .build();
        GradingScale otherFlowFive = GradingScale.builder()
                .flowId(otherFlowId)
                .minCoefficient(new BigDecimal("0.97"))
                .maxCoefficient(new BigDecimal("1.00"))
                .grade(5)
                .gradeName("Чужой поток")
                .build();

        CourseMaterialResponse material = new CourseMaterialResponse(
                UUID.randomUUID(),
                "Шпаргалка по Burp Suite",
                "Основы перехвата и модификации HTTP-запросов",
                MaterialCategory.LECTURE,
                MaterialVisibilityScope.STREAM,
                flowId,
                "Поток 2026",
                null,
                null,
                true,
                "burp-cheatsheet.pdf",
                "application/pdf",
                1024L,
                true,
                "pdf",
                Instant.now(),
                Instant.now()
        );

        CourseMaterialResponse unpublishedMaterial = new CourseMaterialResponse(
                UUID.randomUUID(),
                "Черновик методички",
                "Неопубликованный материал",
                MaterialCategory.LAB,
                MaterialVisibilityScope.ALL,
                null,
                null,
                null,
                null,
                false,
                "draft.pdf",
                "application/pdf",
                512L,
                true,
                "pdf",
                Instant.now(),
                Instant.now()
        );

        CtfTaskResponse solvedTask = new CtfTaskResponse(
                solvedTaskId,
                "Cookie Monster",
                "Проверь атрибуты cookie в ответе сервера",
                "WEB",
                "EASY",
                100,
                Instant.now()
        );
        CtfTaskResponse openTask = new CtfTaskResponse(
                openTaskId,
                "Padding Oracle",
                "Найди ошибку при проверке дополнения CBC",
                "CRYPTO",
                "MEDIUM",
                250,
                Instant.now()
        );
        CtfTaskResponse reserveTask = new CtfTaskResponse(
                UUID.randomUUID(),
                "Секретный резерв",
                "Резервное задание",
                "PWN",
                "HARD",
                500,
                Instant.now(),
                false,
                500,
                TaskType.FLAG,
                List.of(),
                "RES-1",
                "GLOBAL",
                "RESERVE",
                null
        );
        CompetitionResponse competition = new CompetitionResponse(
                UUID.randomUUID(),
                "Весенний кубок CTF",
                "Основное соревнование семестра",
                Instant.now().minusSeconds(3600),
                Instant.now().plusSeconds(3600),
                CompetitionStatus.ACTIVE,
                Instant.now(),
                false,
                false,
                List.of(),
                List.of(solvedTask, openTask, reserveTask)
        );
        CompetitionResponse draftCompetition = new CompetitionResponse(
                UUID.randomUUID(),
                "Черновик соревнования",
                "Скрытое соревнование",
                Instant.now().minusSeconds(3600),
                Instant.now().plusSeconds(3600),
                CompetitionStatus.DRAFT,
                Instant.now(),
                false,
                false,
                List.of(),
                List.of(new CtfTaskResponse(UUID.randomUUID(), "Черновик таска", "Скрыто", "MISC", "EASY", 50, Instant.now()))
        );

        Attempt solvedAttempt = Attempt.builder()
                .id(UUID.randomUUID())
                .studentId(studentId)
                .taskId(solvedTaskId)
                .submittedFlag("CTF{secret_submitted_flag}")
                .isCorrect(true)
                .scoreAwarded(100)
                .build();
        Attempt wrongAttempt = Attempt.builder()
                .id(UUID.randomUUID())
                .studentId(studentId)
                .taskId(openTaskId)
                .submittedFlag("CTF{wrong_attempt}")
                .isCorrect(false)
                .build();

        when(studentRepository.findByUserId(studentUser.getId())).thenReturn(Optional.of(student));
        when(gradebookService.getMyGradebookRow("ivanov_ii")).thenReturn(Optional.of(row));
        when(attendanceService.getStudentAttendanceByUserId(studentUser.getId())).thenReturn(Optional.of(attendance));
        when(gradingService.loadAllValidScales()).thenReturn(List.of(flowFive, flowFour, otherFlowFive));
        when(courseMaterialService.listMaterials(studentUser, null, null, null, null, true, null))
                .thenReturn(List.of(material, unpublishedMaterial));
        when(competitionService.getCompetitionsForUser(studentUser, true))
                .thenReturn(List.of(competition, draftCompetition));
        when(attemptRepository.findAllByStudentId(studentId))
                .thenReturn(List.of(solvedAttempt, wrongAttempt));

        AiSupportSettings settings = AiSupportSettings.builder()
                .includeStudentProgress(true)
                .includeGradingScale(true)
                .includeMaterials(true)
                .includeCtfTasks(true)
                .maxContextChars(6000)
                .systemPrompt(AiSupportDefaults.DEFAULT_SYSTEM_PROMPT)
                .build();

        String context = contextBuilder.buildPlatformContext(studentUser, settings);

        assertThat(context).contains("Иванов Иван");
        assertThat(context).contains("ИБ-31");
        assertThat(context).contains("Поток 2026");
        assertThat(context).contains("72");
        assertThat(context).contains("84");
        assertThat(context).contains("35");
        assertThat(context).contains("83.2");
        assertThat(context).contains("66.7");
        assertThat(context).contains("88");
        assertThat(context).contains("72");
        assertThat(context).contains("Шпаргалка по Burp Suite");
        assertThat(context).contains("burp-cheatsheet.pdf");
        assertThat(context).contains("Весенний кубок CTF");
        assertThat(context).contains("Cookie Monster");
        assertThat(context).contains("[РЕШЕНО]");
        assertThat(context).contains("Padding Oracle");
        assertThat(context).contains("[НЕ РЕШЕНО]");

        assertThat(context).doesNotContain("SECRET-CODE");
        assertThat(context).doesNotContain("SECRET-TOK");
        assertThat(context).doesNotContain("CTF{secret_submitted_flag}");
        assertThat(context).doesNotContain("CTF{wrong_attempt}");
        assertThat(context).doesNotContain("Чужой поток");
        assertThat(context).doesNotContain("97");
        assertThat(context).doesNotContain("Черновик методички");
        assertThat(context).doesNotContain("Секретный резерв");
        assertThat(context).doesNotContain("Черновик соревнования");
        assertThat(context).doesNotContain("Черновик таска");
    }

    @Test
    void handlesUserWithoutLinkedStudentGracefully() {
        User instructor = User.builder()
                .id(UUID.randomUUID())
                .username("teacher")
                .email("teacher@example.com")
                .passwordHash("hash")
                .role(Role.INSTRUCTOR)
                .status(UserStatus.ACTIVE)
                .build();

        when(studentRepository.findByUserId(instructor.getId())).thenReturn(Optional.empty());
        when(gradebookService.getMyGradebookRow("teacher")).thenReturn(Optional.empty());
        when(attendanceService.getStudentAttendanceByUserId(instructor.getId())).thenReturn(Optional.empty());
        when(gradingService.loadAllValidScales()).thenReturn(List.of());
        when(courseMaterialService.listMaterials(instructor, null, null, null, null, true, null))
                .thenReturn(List.of());
        when(competitionService.getCompetitionsForUser(instructor, true))
                .thenReturn(List.of());

        AiSupportSettings settings = AiSupportSettings.builder()
                .includeStudentProgress(true)
                .includeGradingScale(true)
                .includeMaterials(true)
                .includeCtfTasks(true)
                .maxContextChars(6000)
                .systemPrompt(AiSupportDefaults.DEFAULT_SYSTEM_PROMPT)
                .build();

        String context = contextBuilder.buildPlatformContext(instructor, settings);

        assertThat(context).contains("Профиль студента к аккаунту не привязан");
        assertThat(context).contains("85");
    }

    @Test
    void respectsSectionTogglesAndMaxContextCharsBudget() {
        UUID studentId = UUID.randomUUID();
        GradebookRowDto row = new GradebookRowDto(
                studentId, 1, null, "Петров Пётр", "CODE-1",
                UUID.randomUUID(), "ИБ-32", "ACTIVE", Map.of(),
                45.0, 4, true, 75.0, 15.0, 15.0, 15.0, 15.0, 60.0, 60.0, 105.0,
                20, 0.5, 50.0, "TOK-1", 65.0, null, 3, 3
        );
        when(studentRepository.findByUserId(studentUser.getId())).thenReturn(Optional.empty());
        when(gradebookService.getMyGradebookRow("ivanov_ii")).thenReturn(Optional.of(row));
        when(attendanceService.getStudentAttendanceByUserId(studentUser.getId())).thenReturn(Optional.empty());
        when(gradingService.loadAllValidScales()).thenReturn(List.of());

        AiSupportSettings toggledOff = AiSupportSettings.builder()
                .includeStudentProgress(true)
                .includeGradingScale(true)
                .includeMaterials(false)
                .includeCtfTasks(false)
                .maxContextChars(6000)
                .systemPrompt(AiSupportDefaults.DEFAULT_SYSTEM_PROMPT)
                .build();

        String filteredContext = contextBuilder.buildPlatformContext(studentUser, toggledOff);

        assertThat(filteredContext).contains("Петров Пётр");
        assertThat(filteredContext).contains("ИБ-32");
        assertThat(filteredContext).doesNotContain("Учебные материалы");
        assertThat(filteredContext).doesNotContain("CTF-задания");
        assertThat(filteredContext).doesNotContain("CODE-1");
        assertThat(filteredContext).doesNotContain("TOK-1");
        verifyNoInteractions(courseMaterialService, competitionService, attemptRepository);

        List<CourseMaterialResponse> manyMaterials = new ArrayList<>();
        for (int i = 1; i <= 25; i++) {
            manyMaterials.add(new CourseMaterialResponse(
                    UUID.randomUUID(),
                    "Подробное методическое пособие по теме #" + i,
                    "Очень длинное описание лабораторной работы номер " + i + " с методическими указаниями и примерами команд.",
                    MaterialCategory.LAB,
                    MaterialVisibilityScope.ALL,
                    null, null, null, null, true,
                    "lab-" + i + ".pdf", "application/pdf", 2048L, true, "pdf",
                    Instant.now(), Instant.now()
            ));
        }
        when(courseMaterialService.listMaterials(studentUser, null, null, null, null, true, null))
                .thenReturn(manyMaterials);
        when(competitionService.getCompetitionsForUser(studentUser, true))
                .thenReturn(List.of());

        AiSupportSettings tightBudget = AiSupportSettings.builder()
                .includeStudentProgress(true)
                .includeGradingScale(true)
                .includeMaterials(true)
                .includeCtfTasks(true)
                .maxContextChars(1000)
                .systemPrompt(AiSupportDefaults.DEFAULT_SYSTEM_PROMPT)
                .build();

        String truncated = contextBuilder.buildPlatformContext(studentUser, tightBudget);

        assertThat(truncated.length()).isLessThanOrEqualTo(1000);
        assertThat(truncated).contains("Петров Пётр");
    }

    @Test
    void fullSystemPromptAlwaysIncludesSafetyGuard() {
        when(studentRepository.findByUserId(studentUser.getId())).thenReturn(Optional.empty());
        when(gradebookService.getMyGradebookRow("ivanov_ii")).thenReturn(Optional.empty());
        when(attendanceService.getStudentAttendanceByUserId(studentUser.getId())).thenReturn(Optional.empty());

        AiSupportSettings settings = AiSupportSettings.builder()
                .includeStudentProgress(true)
                .includeGradingScale(false)
                .includeMaterials(false)
                .includeCtfTasks(false)
                .maxContextChars(6000)
                .systemPrompt("Отвечай как строгий наставник по кибербезопасности.")
                .build();

        String fullPrompt = contextBuilder.buildFullSystemPrompt(studentUser, settings);

        assertThat(fullPrompt).contains("Отвечай как строгий наставник по кибербезопасности.");
        assertThat(fullPrompt).contains(AiSupportDefaults.SAFETY_GUARD_INSTRUCTIONS);
        assertThat(fullPrompt).contains("Профиль студента к аккаунту не привязан");

        AiSupportSettings blankPromptNoContext = AiSupportSettings.builder()
                .includeStudentProgress(false)
                .includeGradingScale(false)
                .includeMaterials(false)
                .includeCtfTasks(false)
                .maxContextChars(6000)
                .systemPrompt("   ")
                .build();
        String fallbackPrompt = contextBuilder.buildFullSystemPrompt(studentUser, blankPromptNoContext);
        assertThat(fallbackPrompt).contains(AiSupportDefaults.DEFAULT_SYSTEM_PROMPT);
        assertThat(fallbackPrompt).contains(AiSupportDefaults.SAFETY_GUARD_INSTRUCTIONS);
        assertThat(fallbackPrompt).doesNotContain("Справочный контекст платформы");

        Map<AiProvider, String> defaults = AiSupportDefaults.providerDefaults();
        assertThat(defaults).containsEntry(AiProvider.OPENROUTER, AiProvider.OPENROUTER.defaultModel());
        assertThat(defaults).containsEntry(AiProvider.GEMINI, AiProvider.GEMINI.defaultModel());
        assertThat(defaults).containsEntry(AiProvider.OPENAI_COMPATIBLE, AiProvider.OPENAI_COMPATIBLE.defaultModel());
    }

    @Test
    void handlesNonFiniteScoresWithoutThrowing() {
        UUID studentId = UUID.randomUUID();
        GradebookRowDto rowWithNonFinite = new GradebookRowDto(
                studentId,
                1,
                null,
                "Сидоров Сидор",
                "CODE-2",
                UUID.randomUUID(),
                "ИБ-33",
                "ACTIVE",
                Map.of(1, new GradebookRowDto.LabCellDto(1, Double.NaN, 10.0, 0.0, 0.0, 0.0, 0.0, 0.0, false)),
                Double.NaN,
                0,
                false,
                Double.POSITIVE_INFINITY,
                0.0, 0.0, 0.0, 0.0, 0.0, 80.0, Double.NaN,
                0,
                Double.NEGATIVE_INFINITY,
                Double.NaN,
                "TOK-2",
                Double.POSITIVE_INFINITY,
                null,
                2,
                2
        );
        StudentAttendanceRowDto attendanceWithNonFinite = new StudentAttendanceRowDto(
                studentId,
                1,
                null,
                "Сидоров Сидор",
                "ИБ-33",
                Map.of(),
                Map.of(),
                0,
                0,
                0,
                Double.NaN
        );

        when(studentRepository.findByUserId(studentUser.getId())).thenReturn(Optional.empty());
        when(gradebookService.getMyGradebookRow("ivanov_ii")).thenReturn(Optional.of(rowWithNonFinite));
        when(attendanceService.getStudentAttendanceByUserId(studentUser.getId()))
                .thenReturn(Optional.of(attendanceWithNonFinite));

        AiSupportSettings settings = AiSupportSettings.builder()
                .includeStudentProgress(true)
                .includeGradingScale(false)
                .includeMaterials(false)
                .includeCtfTasks(false)
                .maxContextChars(6000)
                .systemPrompt(AiSupportDefaults.DEFAULT_SYSTEM_PROMPT)
                .build();

        String context = contextBuilder.buildPlatformContext(studentUser, settings);

        assertThat(context).contains("Сидоров Сидор");
        assertThat(context).contains("0 баллов");
        assertThat(context).doesNotContain("NaN");
        assertThat(context).doesNotContain("Infinity");
    }

    @Test
    void scopesSolvedStatusPerCompetitionWhenTaskIsSharedBetweenTestAndRealCompetitions() {
        UUID studentId = UUID.randomUUID();
        UUID sharedTaskId = UUID.randomUUID();
        UUID testCompId = UUID.randomUUID();
        UUID realCompId = UUID.randomUUID();

        Student student = Student.builder()
                .id(studentId)
                .userId(studentUser.getId())
                .firstName("Иван")
                .lastName("Иванов")
                .status(StudentStatus.ACTIVE)
                .build();

        CtfTaskResponse sharedTask = new CtfTaskResponse(
                sharedTaskId,
                "Shared Challenge",
                "Description",
                "WEB",
                "EASY",
                100,
                Instant.now()
        );
        CompetitionResponse testComp = new CompetitionResponse(
                testCompId,
                "Test CTF",
                "Practice",
                Instant.now().minusSeconds(3600),
                Instant.now().plusSeconds(3600),
                CompetitionStatus.ACTIVE,
                Instant.now(),
                false,
                false,
                List.of(),
                List.of(sharedTask),
                List.of(sharedTaskId),
                1,
                com.arcx.ctfplatform.common.visibility.VisibilityScope.ALL,
                List.of(),
                List.of(),
                List.of(),
                List.of(),
                true
        );
        CompetitionResponse realComp = new CompetitionResponse(
                realCompId,
                "Real CTF",
                "Rated",
                Instant.now().minusSeconds(3600),
                Instant.now().plusSeconds(3600),
                CompetitionStatus.ACTIVE,
                Instant.now(),
                false,
                false,
                List.of(),
                List.of(sharedTask),
                List.of(sharedTaskId),
                1,
                com.arcx.ctfplatform.common.visibility.VisibilityScope.ALL,
                List.of(),
                List.of(),
                List.of(),
                List.of(),
                false
        );

        Attempt testSolve = Attempt.builder()
                .id(UUID.randomUUID())
                .studentId(studentId)
                .taskId(sharedTaskId)
                .competitionId(testCompId)
                .isCorrect(true)
                .scoreAwarded(100)
                .build();

        when(studentRepository.findByUserId(studentUser.getId())).thenReturn(Optional.of(student));
        when(competitionService.getCompetitionsForUser(studentUser, true))
                .thenReturn(List.of(testComp, realComp));
        when(attemptRepository.findAllByStudentId(studentId))
                .thenReturn(List.of(testSolve));

        AiSupportSettings settings = AiSupportSettings.builder()
                .includeStudentProgress(false)
                .includeGradingScale(false)
                .includeMaterials(false)
                .includeCtfTasks(true)
                .maxContextChars(6000)
                .systemPrompt(AiSupportDefaults.DEFAULT_SYSTEM_PROMPT)
                .build();

        String context = contextBuilder.buildPlatformContext(studentUser, settings);

        int testIdx = context.indexOf("### Соревнование: Test CTF");
        int realIdx = context.indexOf("### Соревнование: Real CTF");
        assertThat(testIdx).isGreaterThanOrEqualTo(0);
        assertThat(realIdx).isGreaterThan(testIdx);

        String testSection = context.substring(testIdx, realIdx);
        String realSection = context.substring(realIdx);
        assertThat(testSection).contains("Shared Challenge [РЕШЕНО]");
        assertThat(realSection).contains("Shared Challenge [НЕ РЕШЕНО]");
    }
}
