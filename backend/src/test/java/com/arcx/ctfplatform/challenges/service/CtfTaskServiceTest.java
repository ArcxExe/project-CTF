package com.arcx.ctfplatform.challenges.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.attempts.repository.AttemptRepository;
import com.arcx.ctfplatform.attempts.repository.StudentTaskOpenRepository;
import com.arcx.ctfplatform.challenges.dto.CtfTaskRequest;
import com.arcx.ctfplatform.challenges.dto.CtfTaskResponse;
import com.arcx.ctfplatform.challenges.dto.TaskMaterialContentResponse;
import com.arcx.ctfplatform.challenges.entity.CtfTask;
import com.arcx.ctfplatform.challenges.entity.CtfTaskMaterial;
import com.arcx.ctfplatform.challenges.entity.TaskType;
import com.arcx.ctfplatform.challenges.repository.CtfTaskMaterialRepository;
import com.arcx.ctfplatform.challenges.repository.CtfTaskRepository;
import com.arcx.ctfplatform.common.security.FlagHashService;
import com.arcx.ctfplatform.common.storage.FileStorageService;
import com.arcx.ctfplatform.materials.entity.CourseMaterial;
import com.arcx.ctfplatform.materials.repository.CourseMaterialRepository;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;
import com.arcx.ctfplatform.competitions.repository.CompetitionRepository;
import com.arcx.ctfplatform.tests.entity.QuizAttempt;
import com.arcx.ctfplatform.tests.entity.QuizAttemptStatus;
import com.arcx.ctfplatform.tests.entity.TestStatus;
import com.arcx.ctfplatform.tests.repository.QuizAttemptRepository;
import com.arcx.ctfplatform.tests.repository.TestRepository;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.test.util.ReflectionTestUtils;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

@ExtendWith(MockitoExtension.class)
class CtfTaskServiceTest {

    @Mock
    private CtfTaskRepository ctfTaskRepository;
    @Mock
    private AttemptRepository attemptRepository;
    @Mock
    private CompetitionRepository competitionRepository;
    @Mock
    private TestRepository testRepository;
    @Mock
    private StudentRepository studentRepository;
    @Mock
    private QuizAttemptRepository quizAttemptRepository;
    @Mock
    private StudentTaskOpenRepository studentTaskOpenRepository;

    private CtfTaskService ctfTaskService;

    @BeforeEach
    void setUp() {
        ctfTaskService = new CtfTaskService(
                ctfTaskRepository,
                new CtfTaskResponse.Mapper(),
                competitionRepository,
                testRepository,
                attemptRepository,
                studentRepository,
                quizAttemptRepository,
                null
        );
        ctfTaskService.setStudentTaskOpenRepository(studentTaskOpenRepository);
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    @DisplayName("Issue #32: getTaskById populates solvedCount and firstBloodTaken")
    void getTaskByIdPopulatesSolveStats() {
        UUID taskId = UUID.randomUUID();
        CtfTask task = new CtfTask();
        task.setId(taskId);
        task.setTitle("First Blood Challenge");
        task.setFirstBloodOnly(true);
        task.setBaseScore(300);

        when(ctfTaskRepository.findById(taskId)).thenReturn(Optional.of(task));
        when(attemptRepository.countByTaskIdAndIsCorrect(taskId, true)).thenReturn(1L);

        CtfTaskResponse response = ctfTaskService.getTaskById(taskId);
        assertThat(response.isFirstBloodOnly()).isTrue();
        assertThat(response.solvedCount()).isEqualTo(1L);
        assertThat(response.firstBloodTaken()).isTrue();
    }

    @Test
    @DisplayName("Issue #32: getAllTasks populates solvedCount and firstBloodTaken in a single batch query")
    void getAllTasksPopulatesSolveStatsInBatch() {
        UUID solvedId = UUID.randomUUID();
        UUID unsolvedId = UUID.randomUUID();

        CtfTask solved = new CtfTask();
        solved.setId(solvedId);
        solved.setTitle("Solved FB");
        solved.setFirstBloodOnly(true);

        CtfTask unsolved = new CtfTask();
        unsolved.setId(unsolvedId);
        unsolved.setTitle("Unsolved FB");
        unsolved.setFirstBloodOnly(true);

        when(ctfTaskRepository.findAll()).thenReturn(List.of(solved, unsolved));
        when(attemptRepository.countCorrectAttemptsByTaskIdIn(List.of(solvedId, unsolvedId)))
                .thenReturn(List.<Object[]>of(new Object[] { solvedId, 3L }));

        List<CtfTaskResponse> responses = ctfTaskService.getAllTasks();
        assertThat(responses).hasSize(2);
        assertThat(responses.get(0).solvedCount()).isEqualTo(3L);
        assertThat(responses.get(0).firstBloodTaken()).isTrue();
        assertThat(responses.get(1).solvedCount()).isZero();
        assertThat(responses.get(1).firstBloodTaken()).isFalse();
    }

    @Test
    @DisplayName("Issue #45 & #78: PENDING/DISQUALIFIED students get no tasks; PUBLISHED test tasks require active QuizAttempt")
    void studentVisibilityEnforcesStudentStatusAndActiveQuizAttempt() {
        UUID userId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID testId = UUID.randomUUID();
        UUID testTaskId = UUID.randomUUID();

        User studentUser = User.builder().id(userId).role(Role.STUDENT).build();
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(studentUser, null, studentUser.getAuthorities())
        );

        CtfTask testTask = new CtfTask();
        testTask.setId(testTaskId);
        testTask.setTitle("Secret Timed KT Task");
        testTask.setPool("MAIN");

        com.arcx.ctfplatform.tests.entity.Test publishedTest = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(testId)
                .title("KT 1")
                .status(TestStatus.PUBLISHED)
                .timeLimitMinutes(30)
                .tasks(Set.of(testTask))
                .build();

        // 1. PENDING_BINDING_VERIFICATION student cannot view any tasks (#78)
        Student pendingStudent = Student.builder()
                .id(studentId)
                .userId(userId)
                .status(StudentStatus.PENDING_BINDING_VERIFICATION)
                .build();
        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(pendingStudent));
        when(ctfTaskRepository.findById(testTaskId)).thenReturn(Optional.of(testTask));

        assertThat(ctfTaskService.getStudentVisibleTasks()).isEmpty();
        verify(ctfTaskRepository, never()).findAll();
        assertThatThrownBy(() -> ctfTaskService.getStudentVisibleTaskById(testTaskId))
                .isInstanceOf(AccessDeniedException.class);

        // 2. ACTIVE student BEFORE starting QuizAttempt cannot view timed test tasks (#45)
        Student activeStudent = Student.builder()
                .id(studentId)
                .userId(userId)
                .status(StudentStatus.ACTIVE)
                .build();
        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(activeStudent));
        when(competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE)).thenReturn(List.of());
        when(competitionRepository.findAll()).thenReturn(List.of());
        when(quizAttemptRepository.findAllByStudentId(studentId)).thenReturn(List.of());

        assertThat(ctfTaskService.getStudentVisibleTasks()).isEmpty();

        // 3. Once QuizAttempt is IN_PROGRESS and non-expired, task is fetched via findAllById; frozen leaderboard hides solvedCount (#45, #78)
        QuizAttempt activeAttempt = QuizAttempt.builder()
                .id(UUID.randomUUID())
                .quizId(testId)
                .studentId(studentId)
                .startedAt(Instant.now().minus(5, ChronoUnit.MINUTES))
                .status(QuizAttemptStatus.IN_PROGRESS)
                .build();
        Competition frozenComp = Competition.builder()
                .id(UUID.randomUUID())
                .title("Frozen")
                .status(CompetitionStatus.ACTIVE)
                .leaderboardHidden(true)
                .tasks(new LinkedHashSet<>())
                .build();

        when(competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE)).thenReturn(List.of(frozenComp));
        when(quizAttemptRepository.findAllByStudentId(studentId)).thenReturn(List.of(activeAttempt));
        when(testRepository.findAllByStatus(TestStatus.PUBLISHED)).thenReturn(List.of(publishedTest));
        when(ctfTaskRepository.findAllById(any())).thenReturn(List.of(testTask));

        List<CtfTaskResponse> visible = ctfTaskService.getStudentVisibleTasks();
        assertThat(visible).hasSize(1);
        assertThat(visible.get(0).id()).isEqualTo(testTaskId);
        assertThat(visible.get(0).solvedCount()).isZero();
        verify(ctfTaskRepository, never()).findAll();
    }

    @Test
    @DisplayName("getStudentVisibleTaskById records first open for unsolved accessible task")
    void recordsFirstOpenWhenStudentViewsUnsolvedTask() {
        UUID userId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();

        User studentUser = User.builder().id(userId).username("stud1").role(Role.STUDENT).build();
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(studentUser, null, studentUser.getAuthorities()));

        Student student = Student.builder()
                .id(studentId)
                .userId(userId)
                .status(StudentStatus.ACTIVE)
                .build();
        CtfTask task = new CtfTask();
        task.setId(taskId);
        task.setTitle("Task 1");
        task.setPool("MAIN");

        Competition activeComp = Competition.builder()
                .id(UUID.randomUUID())
                .title("CTF 1")
                .status(CompetitionStatus.ACTIVE)
                .tasks(new LinkedHashSet<>(Set.of(task)))
                .build();

        when(ctfTaskRepository.findById(taskId)).thenReturn(Optional.of(task));
        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(student));
        when(competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE)).thenReturn(List.of(activeComp));
        when(attemptRepository.existsByTaskIdAndStudentIdAndIsCorrect(taskId, studentId, true)).thenReturn(false);

        CtfTaskResponse response = ctfTaskService.getStudentVisibleTaskById(taskId);

        assertThat(response.id()).isEqualTo(taskId);
        verify(studentTaskOpenRepository).recordFirstOpenIfAbsent(any(UUID.class), org.mockito.ArgumentMatchers.eq(studentId), org.mockito.ArgumentMatchers.eq(taskId), any(Instant.class));
    }

    @Test
    @DisplayName("getStudentVisibleTaskById does not record first open when task is already solved")
    void doesNotRecordOpenForAlreadySolvedTask() {
        UUID userId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();

        User studentUser = User.builder().id(userId).username("stud1").role(Role.STUDENT).build();
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(studentUser, null, studentUser.getAuthorities()));

        Student student = Student.builder()
                .id(studentId)
                .userId(userId)
                .status(StudentStatus.ACTIVE)
                .build();
        CtfTask task = new CtfTask();
        task.setId(taskId);
        task.setTitle("Task 1");
        task.setPool("MAIN");

        Competition activeComp = Competition.builder()
                .id(UUID.randomUUID())
                .title("CTF 1")
                .status(CompetitionStatus.ACTIVE)
                .tasks(new LinkedHashSet<>(Set.of(task)))
                .build();

        when(ctfTaskRepository.findById(taskId)).thenReturn(Optional.of(task));
        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(student));
        when(competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE)).thenReturn(List.of(activeComp));
        when(attemptRepository.existsByTaskIdAndStudentIdAndIsCorrect(taskId, studentId, true)).thenReturn(true);

        ctfTaskService.getStudentVisibleTaskById(taskId);

        verify(studentTaskOpenRepository, never()).recordFirstOpenIfAbsent(any(), any(), any(), any());
    }

    @Test
    @DisplayName("getStudentVisibleTaskById does not record first open when access is denied")
    void doesNotRecordOpenWhenAccessDenied() {
        UUID userId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();

        User studentUser = User.builder().id(userId).username("stud1").role(Role.STUDENT).build();
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(studentUser, null, studentUser.getAuthorities()));

        Student pending = Student.builder()
                .id(studentId)
                .userId(userId)
                .status(StudentStatus.PENDING_BINDING_VERIFICATION)
                .build();
        CtfTask task = new CtfTask();
        task.setId(taskId);
        task.setTitle("Task 1");
        task.setPool("MAIN");

        when(ctfTaskRepository.findById(taskId)).thenReturn(Optional.of(task));
        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(pending));

        assertThatThrownBy(() -> ctfTaskService.getStudentVisibleTaskById(taskId))
                .isInstanceOf(AccessDeniedException.class);
        verify(studentTaskOpenRepository, never()).recordFirstOpenIfAbsent(any(), any(), any(), any());
    }

    @Test
    @DisplayName("createTask hashes flag, getTaskAdminSecrets redacts hash, and updateTask preserves blank flag")
    void hashedFlagCreateSecretsAndUpdatePreserveBehavior() {
        FlagHashService flagHashService = new FlagHashService(
                "test-pepper",
                "Y3RmLWRldi1zZWNyZXQta2V5LWNoYW5nZS1tZS1iZWZvcmUtcHJvZA=="
        );
        ctfTaskService.setFlagHashService(flagHashService);

        when(ctfTaskRepository.save(any(CtfTask.class))).thenAnswer(inv -> {
            CtfTask t = inv.getArgument(0);
            if (t.getId() == null) {
                t.setId(UUID.randomUUID());
            }
            return t;
        });

        CtfTaskRequest createReq = new CtfTaskRequest(
                "Task 1", "Desc", "Web", "easy", 100, "CTF{secret}",
                false, 100, TaskType.FLAG, List.of(), "WEB-1", "GLOBAL", "MAIN", 1, "notes"
        );
        ctfTaskService.createTask(createReq);

        org.mockito.ArgumentCaptor<CtfTask> captor = org.mockito.ArgumentCaptor.forClass(CtfTask.class);
        verify(ctfTaskRepository).save(captor.capture());
        CtfTask savedTask = captor.getValue();
        assertThat(flagHashService.isHashed(savedTask.getFlag())).isTrue();
        assertThat(flagHashService.matches("CTF{secret}", savedTask.getFlag())).isTrue();

        when(ctfTaskRepository.findById(savedTask.getId())).thenReturn(Optional.of(savedTask));
        var secrets = ctfTaskService.getTaskAdminSecrets(savedTask.getId());
        assertThat(secrets.get("flag")).isEqualTo("");
        assertThat(secrets.get("flagHashed")).isEqualTo(true);
        assertThat(secrets.get("solutionInternal")).isEqualTo("notes");

        String originalHash = savedTask.getFlag();
        CtfTaskRequest updateWithoutFlag = new CtfTaskRequest(
                "Task 1 Updated", "Desc", "Web", "easy", 150, "",
                false, 150, TaskType.FLAG, List.of(), "WEB-1", "GLOBAL", "MAIN", 1, "notes"
        );
        ctfTaskService.updateTask(savedTask.getId(), updateWithoutFlag);
        assertThat(savedTask.getFlag()).isEqualTo(originalHash);

        CtfTaskRequest updateWithNewFlag = new CtfTaskRequest(
                "Task 1 Updated", "Desc", "Web", "easy", 150, "CTF{rotated}",
                false, 150, TaskType.FLAG, List.of(), "WEB-1", "GLOBAL", "MAIN", 1, "notes"
        );
        ctfTaskService.updateTask(savedTask.getId(), updateWithNewFlag);
        assertThat(savedTask.getFlag()).isNotEqualTo(originalHash);
        assertThat(flagHashService.matches("CTF{rotated}", savedTask.getFlag())).isTrue();
    }

    @Test
    @DisplayName("createTask and updateTask reject FILE_UPLOAD task type")
    @SuppressWarnings("deprecation")
    void rejectsFileUploadTaskType() {
        CtfTaskRequest fileUploadReq = new CtfTaskRequest(
                "Legacy Upload", "Desc", "Forensics", "medium", 100, "",
                false, 100, TaskType.FILE_UPLOAD, List.of(), "FOR-1", "GLOBAL", "MAIN", 1, null
        );

        assertThatThrownBy(() -> ctfTaskService.createTask(fileUploadReq))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("FILE_UPLOAD task type is not supported");

        UUID existingId = UUID.randomUUID();
        CtfTask existing = new CtfTask();
        existing.setId(existingId);
        existing.setTaskType(TaskType.FLAG);
        existing.setFlag("CTF{existing}");
        when(ctfTaskRepository.findById(existingId)).thenReturn(Optional.of(existing));

        assertThatThrownBy(() -> ctfTaskService.updateTask(existingId, fileUploadReq))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("FILE_UPLOAD task type is not supported");
    }

    @Test
    @DisplayName("cloneTask preserves flag hash, solutionInternal, attachments, clears taskCode, and sets pool=RESERVE")
    void cloneTaskCopiesFieldsSafely() {
        UUID sourceId = UUID.randomUUID();
        CtfTask source = new CtfTask();
        source.setId(sourceId);
        source.setTitle("SQLi Challenge");
        source.setDescription("Find the flag");
        source.setCategory("Web");
        source.setDifficulty("hard");
        source.setBaseScore(300);
        source.setMaxScore(400);
        source.setFirstBloodOnly(true);
        source.setTaskType(TaskType.FLAG);
        source.setFlag("sha256:abcdef123456");
        source.setTaskCode("WEB-001");
        source.setBankId("G1");
        source.setPool("MAIN");
        source.setWave(2);
        source.setSolutionInternal("Use union select");
        source.setAttachments(new java.util.HashMap<>(java.util.Map.of("files", List.of("https://example.com/a.zip"))));

        final CtfTask[] savedHolder = new CtfTask[1];
        when(ctfTaskRepository.findById(sourceId)).thenReturn(Optional.of(source));
        when(ctfTaskRepository.save(any(CtfTask.class))).thenAnswer(inv -> {
            CtfTask t = inv.getArgument(0);
            t.setId(UUID.randomUUID());
            savedHolder[0] = t;
            return t;
        });

        CtfTaskResponse copy = ctfTaskService.cloneTask(sourceId);

        assertThat(copy.id()).isNotEqualTo(sourceId);
        assertThat(copy.title()).isEqualTo("SQLi Challenge (копия)");
        assertThat(copy.description()).isEqualTo("Find the flag");
        assertThat(copy.category()).isEqualTo("Web");
        assertThat(copy.difficulty()).isEqualTo("hard");
        assertThat(copy.baseScore()).isEqualTo(300);
        assertThat(copy.maxScore()).isEqualTo(400);
        assertThat(copy.isFirstBloodOnly()).isTrue();
        assertThat(copy.taskCode()).isNull();
        assertThat(copy.bankId()).isEqualTo("G1");
        assertThat(copy.pool()).isEqualTo("RESERVE");
        assertThat(copy.wave()).isEqualTo(2);
        assertThat(copy.attachments()).containsExactly("https://example.com/a.zip");
        assertThat(savedHolder[0].getFlag()).isEqualTo("sha256:abcdef123456");
        assertThat(savedHolder[0].getSolutionInternal()).isEqualTo("Use union select");
    }

    @Test
    @DisplayName("getStudentVisibleTaskById with testCompId uses testComp solve stats, freeze flag, and skips task open recording")
    void getStudentVisibleTaskByIdScopesToTestCompetition() {
        UUID userId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        UUID testCompId = UUID.randomUUID();
        UUID ratedCompId = UUID.randomUUID();

        User studentUser = User.builder().id(userId).username("stud1").role(Role.STUDENT).build();
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(studentUser, null, studentUser.getAuthorities()));

        Student student = Student.builder()
                .id(studentId)
                .userId(userId)
                .status(StudentStatus.ACTIVE)
                .build();
        CtfTask task = new CtfTask();
        task.setId(taskId);
        task.setTitle("Shared Task");
        task.setPool("MAIN");

        Competition testComp = Competition.builder()
                .id(testCompId)
                .title("Test CTF")
                .status(CompetitionStatus.ACTIVE)
                .testMode(true)
                .leaderboardHidden(false)
                .tasks(new LinkedHashSet<>(Set.of(task)))
                .build();
        Competition ratedComp = Competition.builder()
                .id(ratedCompId)
                .title("Rated CTF")
                .status(CompetitionStatus.ACTIVE)
                .testMode(false)
                .leaderboardHidden(true)
                .tasks(new LinkedHashSet<>(Set.of(task)))
                .build();

        when(ctfTaskRepository.findById(taskId)).thenReturn(Optional.of(task));
        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(student));
        when(competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE)).thenReturn(List.of(ratedComp, testComp));
        when(attemptRepository.countByTaskIdAndCompetitionIdAndIsCorrect(taskId, testCompId, true)).thenReturn(2L);

        CtfTaskResponse response = ctfTaskService.getStudentVisibleTaskById(taskId, testCompId);

        assertThat(response.solvedCount()).isEqualTo(2L);
        assertThat(response.firstBloodTaken()).isTrue();
        verify(attemptRepository).countByTaskIdAndCompetitionIdAndIsCorrect(taskId, testCompId, true);
        verify(attemptRepository, never()).countByTaskIdAndCompetitionIdAndIsCorrect(taskId, ratedCompId, true);
        verify(studentTaskOpenRepository, never()).recordFirstOpenIfAbsent(any(), any(), any(), any());
    }

    @Test
    @DisplayName("getStudentVisibleTaskById with ratedCompId checks competition-scoped solve before recording open")
    void getStudentVisibleTaskByIdRecordsOpenForRatedCompetitionWhenOnlySolvedInTest() {
        UUID userId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        UUID ratedCompId = UUID.randomUUID();

        User studentUser = User.builder().id(userId).username("stud1").role(Role.STUDENT).build();
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(studentUser, null, studentUser.getAuthorities()));

        Student student = Student.builder()
                .id(studentId)
                .userId(userId)
                .status(StudentStatus.ACTIVE)
                .build();
        CtfTask task = new CtfTask();
        task.setId(taskId);
        task.setTitle("Shared Task");
        task.setPool("MAIN");

        Competition ratedComp = Competition.builder()
                .id(ratedCompId)
                .title("Rated CTF")
                .status(CompetitionStatus.ACTIVE)
                .testMode(false)
                .tasks(new LinkedHashSet<>(Set.of(task)))
                .build();

        when(ctfTaskRepository.findById(taskId)).thenReturn(Optional.of(task));
        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(student));
        when(competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE)).thenReturn(List.of(ratedComp));
        when(attemptRepository.existsByTaskIdAndStudentIdAndCompetitionIdAndIsCorrect(taskId, studentId, ratedCompId, true))
                .thenReturn(false);
        when(attemptRepository.countByTaskIdAndCompetitionIdAndIsCorrect(taskId, ratedCompId, true)).thenReturn(0L);

        CtfTaskResponse response = ctfTaskService.getStudentVisibleTaskById(taskId, ratedCompId);

        assertThat(response.solvedCount()).isZero();
        verify(attemptRepository).existsByTaskIdAndStudentIdAndCompetitionIdAndIsCorrect(taskId, studentId, ratedCompId, true);
        verify(studentTaskOpenRepository).recordFirstOpenIfAbsent(
                any(UUID.class),
                org.mockito.ArgumentMatchers.eq(studentId),
                org.mockito.ArgumentMatchers.eq(taskId),
                any(Instant.class)
        );
    }

    @Test
    @DisplayName("getStudentVisibleTaskById with invalid or inactive competitionId throws AccessDeniedException")
    void getStudentVisibleTaskByIdRejectsInvalidCompetitionId() {
        UUID userId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        UUID otherCompId = UUID.randomUUID();

        User studentUser = User.builder().id(userId).username("stud1").role(Role.STUDENT).build();
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(studentUser, null, studentUser.getAuthorities()));

        Student student = Student.builder()
                .id(studentId)
                .userId(userId)
                .status(StudentStatus.ACTIVE)
                .build();
        CtfTask task = new CtfTask();
        task.setId(taskId);
        task.setTitle("Shared Task");
        task.setPool("MAIN");

        Competition endedComp = Competition.builder()
                .id(otherCompId)
                .title("Ended CTF")
                .status(CompetitionStatus.ACTIVE)
                .startDate(Instant.now().minus(3, ChronoUnit.HOURS))
                .endDate(Instant.now().minus(1, ChronoUnit.HOURS))
                .tasks(new LinkedHashSet<>(Set.of(task)))
                .build();

        when(ctfTaskRepository.findById(taskId)).thenReturn(Optional.of(task));
        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(student));
        when(competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE)).thenReturn(List.of(endedComp));

        assertThatThrownBy(() -> ctfTaskService.getStudentVisibleTaskById(taskId, otherCompId))
                .isInstanceOf(AccessDeniedException.class);
        verify(studentTaskOpenRepository, never()).recordFirstOpenIfAbsent(any(), any(), any(), any());
    }

    @Test
    @DisplayName("Excludes tasks from locked competitions until required test is COMPLETED with passing score")
    void blocksTaskInLockedCompetitionUntilPrerequisitePassed() {
        UUID userId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID compId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        UUID reqTestId = UUID.randomUUID();

        User studentUser = User.builder().id(userId).role(Role.STUDENT).build();
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(studentUser, null, List.of())
        );
        Student student = Student.builder()
                .id(studentId)
                .userId(userId)
                .status(StudentStatus.ACTIVE)
                .build();
        CtfTask task = new CtfTask();
        task.setId(taskId);
        task.setTitle("Gated Task");
        task.setPool("MAIN");

        Competition gatedComp = Competition.builder()
                .id(compId)
                .title("Gated CTF")
                .status(CompetitionStatus.ACTIVE)
                .startDate(Instant.now().minus(1, ChronoUnit.HOURS))
                .endDate(Instant.now().plus(2, ChronoUnit.HOURS))
                .tasks(new LinkedHashSet<>(Set.of(task)))
                .build();
        com.arcx.ctfplatform.tests.entity.Test reqTest = com.arcx.ctfplatform.tests.entity.Test.builder()
                .id(reqTestId)
                .competitionId(compId)
                .title("Entry Test")
                .status(TestStatus.PUBLISHED)
                .requiredForCtfAccess(true)
                .passingScore(50)
                .build();

        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(student));
        when(competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE)).thenReturn(List.of(gatedComp));
        when(testRepository.findAllByStatus(TestStatus.PUBLISHED)).thenReturn(List.of(reqTest));
        when(ctfTaskRepository.findById(taskId)).thenReturn(Optional.of(task));
        when(quizAttemptRepository.findAllByStudentId(studentId)).thenReturn(List.of());

        assertThat(ctfTaskService.getStudentVisibleTasks()).isEmpty();
        assertThatThrownBy(() -> ctfTaskService.getTaskById(taskId))
                .isInstanceOf(AccessDeniedException.class);

        when(quizAttemptRepository.findAllByStudentId(studentId)).thenReturn(List.of(
                QuizAttempt.builder().quizId(reqTestId).studentId(studentId).status(QuizAttemptStatus.COMPLETED).score(50.0).build()
        ));
        when(ctfTaskRepository.findAllById(Set.of(taskId))).thenReturn(List.of(task));

        assertThat(ctfTaskService.getStudentVisibleTasks()).hasSize(1);
        assertThat(ctfTaskService.getTaskById(taskId).id()).isEqualTo(taskId);
    }

    @Test
    @DisplayName("Task materials: attaches hidden markdown material and rejects non-markdown")
    void attachMaterialsValidatesMarkdownOnlyAndReturnsMeta(@TempDir Path tempDir) throws Exception {
        CtfTaskMaterialRepository taskMaterialRepo = org.mockito.Mockito.mock(CtfTaskMaterialRepository.class);
        CourseMaterialRepository materialRepo = org.mockito.Mockito.mock(CourseMaterialRepository.class);
        FileStorageService storageService = new FileStorageService();
        ReflectionTestUtils.setField(storageService, "uploadDir", tempDir.toString());

        ctfTaskService.setCtfTaskMaterialRepository(taskMaterialRepo);
        ctfTaskService.setCourseMaterialRepository(materialRepo);
        ctfTaskService.setFileStorageService(storageService);

        UUID taskId = UUID.randomUUID();
        UUID mdId = UUID.randomUUID();
        UUID pdfId = UUID.randomUUID();

        CourseMaterial mdMat = CourseMaterial.builder()
                .id(mdId)
                .title("SQLi Cheat Sheet")
                .category("CTF Web")
                .published(false)
                .originalFilename("sqli.md")
                .storedPath("materials/sqli.md")
                .contentType("text/markdown; charset=utf-8")
                .fileSize(42L)
                .build();

        CourseMaterial pdfMat = CourseMaterial.builder()
                .id(pdfId)
                .title("PDF Guide")
                .category("LECTURE")
                .published(true)
                .originalFilename("guide.pdf")
                .storedPath("materials/guide.pdf")
                .contentType("application/pdf")
                .fileSize(1024L)
                .build();

        CtfTask savedTask = new CtfTask();
        savedTask.setId(taskId);
        savedTask.setTitle("Web Task");
        savedTask.setBaseScore(100);
        savedTask.setTaskType(TaskType.FLAG);
        savedTask.setFlag("CTF{ok}");

        when(ctfTaskRepository.save(any(CtfTask.class))).thenReturn(savedTask);
        when(materialRepo.findById(mdId)).thenReturn(Optional.of(mdMat));
        when(materialRepo.findById(pdfId)).thenReturn(Optional.of(pdfMat));

        CtfTaskMaterial link = new CtfTaskMaterial();
        link.setTaskId(taskId);
        link.setMaterialId(mdId);
        link.setMaterial(mdMat);
        link.setSortOrder(0);
        when(taskMaterialRepo.findByTaskIdInWithMaterialOrderBySortOrderAsc(List.of(taskId)))
                .thenReturn(List.of(link));

        CtfTaskRequest okReq = new CtfTaskRequest(
                "Web Task", "desc", "Web", "easy", 100, "CTF{ok}",
                false, 100, TaskType.FLAG, List.of("https://tacto.space/login"),
                null, "GLOBAL", "MAIN", null, null, List.of(mdId)
        );
        CtfTaskResponse created = ctfTaskService.createTask(okReq);
        assertThat(created.attachedMaterials()).hasSize(1);
        assertThat(created.attachedMaterials().get(0).id()).isEqualTo(mdId);
        assertThat(created.attachedMaterials().get(0).category()).isEqualTo("CTF Web");
        verify(taskMaterialRepo).deleteByTaskId(taskId);
        verify(taskMaterialRepo).save(any(CtfTaskMaterial.class));

        CtfTaskRequest badReq = new CtfTaskRequest(
                "Web Task", "desc", "Web", "easy", 100, "CTF{ok}",
                false, 100, TaskType.FLAG, List.of(),
                null, "GLOBAL", "MAIN", null, null, List.of(pdfId)
        );
        assertThatThrownBy(() -> ctfTaskService.createTask(badReq))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Markdown");
    }

    @Test
    @DisplayName("Task materials: student can read hidden attached markdown only if task is accessible")
    void studentReadsHiddenAttachedMarkdownWhenTaskAccessible(@TempDir Path tempDir) throws Exception {
        CtfTaskMaterialRepository taskMaterialRepo = org.mockito.Mockito.mock(CtfTaskMaterialRepository.class);
        CourseMaterialRepository materialRepo = org.mockito.Mockito.mock(CourseMaterialRepository.class);
        FileStorageService storageService = new FileStorageService();
        ReflectionTestUtils.setField(storageService, "uploadDir", tempDir.toString());

        ctfTaskService.setCtfTaskMaterialRepository(taskMaterialRepo);
        ctfTaskService.setCourseMaterialRepository(materialRepo);
        ctfTaskService.setFileStorageService(storageService);

        Path materialsDir = tempDir.resolve("materials");
        Files.createDirectories(materialsDir);
        Files.writeString(materialsDir.resolve("secret.md"), "# Secret Hint\nRead only", StandardCharsets.UTF_8);

        UUID userId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        UUID taskId = UUID.randomUUID();
        UUID matId = UUID.randomUUID();
        UUID compId = UUID.randomUUID();

        User studentUser = User.builder().id(userId).role(Role.STUDENT).build();
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(studentUser, null, List.of())
        );
        Student student = Student.builder().id(studentId).userId(userId).status(StudentStatus.ACTIVE).build();

        CtfTask task = new CtfTask();
        task.setId(taskId);
        task.setTitle("Task 1");
        task.setPool("MAIN");

        CourseMaterial hiddenMd = CourseMaterial.builder()
                .id(matId)
                .title("Hidden MD")
                .category("CTF Web")
                .published(false)
                .originalFilename("secret.md")
                .storedPath("materials/secret.md")
                .contentType("text/markdown; charset=utf-8")
                .fileSize(24L)
                .build();

        CtfTaskMaterial link = new CtfTaskMaterial();
        link.setTaskId(taskId);
        link.setMaterialId(matId);
        link.setMaterial(hiddenMd);

        Competition comp = Competition.builder()
                .id(compId)
                .title("Active CTF")
                .status(CompetitionStatus.ACTIVE)
                .startDate(Instant.now().minus(1, ChronoUnit.HOURS))
                .endDate(Instant.now().plus(2, ChronoUnit.HOURS))
                .tasks(new LinkedHashSet<>(Set.of(task)))
                .build();

        when(ctfTaskRepository.findById(taskId)).thenReturn(Optional.of(task));
        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(student));
        when(competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE)).thenReturn(List.of(comp));
        when(taskMaterialRepo.findByTaskIdAndMaterialIdWithMaterial(taskId, matId)).thenReturn(Optional.of(link));

        TaskMaterialContentResponse content = ctfTaskService.getAttachedMaterialContent(taskId, matId, null);
        assertThat(content.title()).isEqualTo("Hidden MD");
        assertThat(content.content()).isEqualTo("# Secret Hint\nRead only");

        // Unattached material throws NoSuchElementException
        UUID otherMatId = UUID.randomUUID();
        when(taskMaterialRepo.findByTaskIdAndMaterialIdWithMaterial(taskId, otherMatId)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> ctfTaskService.getAttachedMaterialContent(taskId, otherMatId, null))
                .isInstanceOf(NoSuchElementException.class);

        // Student without task access gets AccessDeniedException
        when(competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE)).thenReturn(List.of());
        assertThatThrownBy(() -> ctfTaskService.getAttachedMaterialContent(taskId, matId, null))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    @DisplayName("Task materials: cloneTask copies attached material links")
    void cloneTaskCopiesAttachedMaterials() {
        CtfTaskMaterialRepository taskMaterialRepo = org.mockito.Mockito.mock(CtfTaskMaterialRepository.class);
        ctfTaskService.setCtfTaskMaterialRepository(taskMaterialRepo);

        UUID sourceId = UUID.randomUUID();
        UUID copyId = UUID.randomUUID();
        UUID matId = UUID.randomUUID();

        CtfTask source = new CtfTask();
        source.setId(sourceId);
        source.setTitle("Original");
        source.setBaseScore(100);
        source.setFlag("CTF{x}");

        CtfTask savedCopy = new CtfTask();
        savedCopy.setId(copyId);
        savedCopy.setTitle("Original (копия)");
        savedCopy.setBaseScore(100);

        CtfTaskMaterial sourceLink = new CtfTaskMaterial();
        sourceLink.setTaskId(sourceId);
        sourceLink.setMaterialId(matId);
        sourceLink.setSortOrder(0);

        when(ctfTaskRepository.findById(sourceId)).thenReturn(Optional.of(source));
        when(ctfTaskRepository.save(any(CtfTask.class))).thenReturn(savedCopy);
        when(taskMaterialRepo.findByTaskIdWithMaterialOrderBySortOrderAsc(sourceId))
                .thenReturn(List.of(sourceLink));

        ctfTaskService.cloneTask(sourceId);
        verify(taskMaterialRepo).save(any(CtfTaskMaterial.class));
    }
}
