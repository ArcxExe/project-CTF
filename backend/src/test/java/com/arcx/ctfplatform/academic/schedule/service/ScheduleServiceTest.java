package com.arcx.ctfplatform.academic.schedule.service;

import com.arcx.ctfplatform.academic.attendance.entity.AttendanceStatus;
import com.arcx.ctfplatform.academic.attendance.entity.SessionType;
import com.arcx.ctfplatform.academic.attendance.entity.StudentAttendance;
import com.arcx.ctfplatform.academic.attendance.repository.StudentAttendanceRepository;
import com.arcx.ctfplatform.academic.attendance.service.AttendanceService;
import com.arcx.ctfplatform.academic.entity.AcademicFlow;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.AcademicFlowRepository;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.academic.schedule.dto.ScheduleSessionDto;
import com.arcx.ctfplatform.academic.schedule.dto.ScheduleSessionRequest;
import com.arcx.ctfplatform.academic.schedule.dto.StudentScheduleOverviewDto;
import com.arcx.ctfplatform.academic.schedule.entity.ScheduleScope;
import com.arcx.ctfplatform.academic.schedule.entity.ScheduleSession;
import com.arcx.ctfplatform.academic.schedule.entity.ScheduleSessionMaterial;
import com.arcx.ctfplatform.academic.schedule.repository.ScheduleSessionMaterialRepository;
import com.arcx.ctfplatform.academic.schedule.repository.ScheduleSessionRepository;
import com.arcx.ctfplatform.materials.entity.CourseMaterial;
import com.arcx.ctfplatform.materials.entity.MaterialCategory;
import com.arcx.ctfplatform.materials.entity.MaterialVisibilityScope;
import com.arcx.ctfplatform.materials.repository.CourseMaterialRepository;
import com.arcx.ctfplatform.notifications.entity.NotificationType;
import com.arcx.ctfplatform.notifications.service.NotificationService;
import com.arcx.ctfplatform.notifications.service.NotificationTimeFormatter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ScheduleServiceTest {

    @Mock
    private ScheduleSessionRepository sessionRepository;
    @Mock
    private ScheduleSessionMaterialRepository sessionMaterialRepository;
    @Mock
    private AcademicGroupRepository groupRepository;
    @Mock
    private AcademicFlowRepository flowRepository;
    @Mock
    private StudentRepository studentRepository;
    @Mock
    private StudentAttendanceRepository attendanceRepository;
    @Mock
    private AttendanceService attendanceService;
    @Mock
    private CourseMaterialRepository materialRepository;
    @Mock
    private NotificationService notificationService;

    private ScheduleService scheduleService;

    private AcademicFlow flow;
    private AcademicGroup group;
    private AcademicGroup otherGroup;
    private Student student;
    private UUID userId;

    @BeforeEach
    void setUp() {
        scheduleService = new ScheduleService(
                sessionRepository,
                sessionMaterialRepository,
                groupRepository,
                flowRepository,
                studentRepository,
                attendanceRepository,
                attendanceService,
                materialRepository
        );
        scheduleService.setNotificationService(notificationService);
        scheduleService.setTimeFormatter(new NotificationTimeFormatter("UTC"));

        flow = AcademicFlow.builder().id(UUID.randomUUID()).name("Поток 1").build();
        group = AcademicGroup.builder()
                .id(UUID.randomUUID())
                .name("ИБ-101")
                .academicFlow(flow)
                .lecturesCount(10)
                .practicesCount(12)
                .build();
        otherGroup = AcademicGroup.builder()
                .id(UUID.randomUUID())
                .name("ИБ-102")
                .academicFlow(flow)
                .lecturesCount(8)
                .practicesCount(8)
                .build();
        userId = UUID.randomUUID();
        student = Student.builder()
                .id(UUID.randomUUID())
                .userId(userId)
                .firstName("Иван")
                .lastName("Петров")
                .academicGroup(group)
                .status(StudentStatus.ACTIVE)
                .build();
    }

    @Test
    void createSessionSendsNotificationToEligibleStudents() {
        Instant start = Instant.now().plus(Duration.ofHours(2));
        Instant end = start.plus(Duration.ofMinutes(90));
        Student blocked = Student.builder()
                .id(UUID.randomUUID())
                .userId(UUID.randomUUID())
                .academicGroup(group)
                .status(StudentStatus.BLOCKED)
                .build();
        when(groupRepository.findById(group.getId())).thenReturn(Optional.of(group));
        when(sessionRepository.saveAndFlush(any(ScheduleSession.class))).thenAnswer(inv -> {
            ScheduleSession s = inv.getArgument(0);
            s.setId(UUID.randomUUID());
            return s;
        });
        when(studentRepository.findByAcademicGroupId(group.getId())).thenReturn(List.of(student, blocked));

        ScheduleSessionRequest request = new ScheduleSessionRequest(
                ScheduleScope.GROUP,
                group.getId(),
                null,
                SessionType.PRACTICE,
                9,
                "SQL Injection Lab",
                "Ауд. 402",
                "Принести ноутбуки",
                start,
                end,
                List.of(),
                true
        );

        ScheduleSessionDto created = scheduleService.createSession(request, UUID.randomUUID());

        assertEquals(9, created.cycleNumber());
        assertEquals("SQL Injection Lab", created.title());
        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<UUID>> recipientsCaptor = ArgumentCaptor.forClass(List.class);
        ArgumentCaptor<String> bodyCaptor = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<String> linkCaptor = ArgumentCaptor.forClass(String.class);
        verify(notificationService).notifyUsers(
                recipientsCaptor.capture(),
                eq(NotificationType.CLASS_SCHEDULED),
                contains("SQL Injection Lab"),
                bodyCaptor.capture(),
                linkCaptor.capture()
        );
        assertEquals(List.of(userId), recipientsCaptor.getValue());
        assertTrue(bodyCaptor.getValue().contains("Практика №9"));
        assertTrue(bodyCaptor.getValue().contains("Ауд. 402"));
        assertTrue(linkCaptor.getValue().startsWith("/participant/schedule?session="));
    }

    @Test
    void createSessionRejectsCycleExceedingGroupLimit() {
        when(groupRepository.findById(group.getId())).thenReturn(Optional.of(group));
        Instant start = Instant.now().plus(Duration.ofHours(1));
        ScheduleSessionRequest request = new ScheduleSessionRequest(
                ScheduleScope.GROUP,
                group.getId(),
                null,
                SessionType.LECTURE,
                11, // group has lecturesCount = 10
                "Extra",
                null,
                null,
                start,
                start.plus(Duration.ofMinutes(90)),
                List.of(),
                true
        );

        assertThrows(IllegalArgumentException.class, () -> scheduleService.createSession(request, UUID.randomUUID()));
    }

    @Test
    void getStudentScheduleFiltersUnpublishedAndOtherGroupMaterials() {
        Instant now = Instant.now();
        ScheduleSession session = ScheduleSession.builder()
                .id(UUID.randomUUID())
                .scope(ScheduleScope.GROUP)
                .academicGroup(group)
                .sessionType(SessionType.PRACTICE)
                .cycleNumber(1)
                .title("Практика 1")
                .startsAt(now.minus(Duration.ofMinutes(10)))
                .endsAt(now.plus(Duration.ofMinutes(80)))
                .build();

        CourseMaterial pubAll = CourseMaterial.builder()
                .id(UUID.randomUUID()).title("Общий").published(true)
                .category(MaterialCategory.LAB).visibilityScope(MaterialVisibilityScope.ALL)
                .originalFilename("all.pdf").contentType("application/pdf").fileSize(100).build();
        CourseMaterial draft = CourseMaterial.builder()
                .id(UUID.randomUUID()).title("Черновик").published(false)
                .category(MaterialCategory.LAB).visibilityScope(MaterialVisibilityScope.ALL)
                .originalFilename("draft.pdf").contentType("application/pdf").fileSize(100).build();
        CourseMaterial otherGrpMat = CourseMaterial.builder()
                .id(UUID.randomUUID()).title("Чужая группа").published(true)
                .category(MaterialCategory.LAB).visibilityScope(MaterialVisibilityScope.GROUP)
                .academicGroup(otherGroup)
                .originalFilename("other.pdf").contentType("application/pdf").fileSize(100).build();

        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(student));
        when(sessionRepository.findVisibleForStudent(group.getId(), flow.getId())).thenReturn(List.of(session));
        when(sessionMaterialRepository.findBySessionIdInWithMaterial(List.of(session.getId()))).thenReturn(List.of(
                ScheduleSessionMaterial.builder().sessionId(session.getId()).materialId(pubAll.getId()).material(pubAll).sortOrder(0).build(),
                ScheduleSessionMaterial.builder().sessionId(session.getId()).materialId(draft.getId()).material(draft).sortOrder(1).build(),
                ScheduleSessionMaterial.builder().sessionId(session.getId()).materialId(otherGrpMat.getId()).material(otherGrpMat).sortOrder(2).build()
        ));
        when(attendanceRepository.findByStudentId(student.getId())).thenReturn(List.of());

        StudentScheduleOverviewDto overview = scheduleService.getStudentSchedule(userId);

        assertEquals(10, overview.lecturesCount());
        assertEquals(12, overview.practicesCount());
        assertEquals(1, overview.sessions().size());
        assertEquals(1, overview.sessions().get(0).materials().size());
        assertEquals("Общий", overview.sessions().get(0).materials().get(0).title());
        assertTrue(overview.sessions().get(0).canCheckIn());
    }

    @Test
    void checkInRejectsBefore15MinuteWindowAndAfterEnd() {
        Instant now = Instant.now();
        ScheduleSession tooEarly = ScheduleSession.builder()
                .id(UUID.randomUUID())
                .scope(ScheduleScope.GROUP)
                .academicGroup(group)
                .sessionType(SessionType.LECTURE)
                .cycleNumber(1)
                .title("Early")
                .startsAt(now.plus(Duration.ofMinutes(20)))
                .endsAt(now.plus(Duration.ofMinutes(110)))
                .build();
        ScheduleSession ended = ScheduleSession.builder()
                .id(UUID.randomUUID())
                .scope(ScheduleScope.GROUP)
                .academicGroup(group)
                .sessionType(SessionType.LECTURE)
                .cycleNumber(2)
                .title("Ended")
                .startsAt(now.minus(Duration.ofMinutes(120)))
                .endsAt(now.minus(Duration.ofMinutes(1)))
                .build();

        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(student));
        when(sessionRepository.findByIdWithTargets(tooEarly.getId())).thenReturn(Optional.of(tooEarly));
        when(sessionRepository.findByIdWithTargets(ended.getId())).thenReturn(Optional.of(ended));

        ResponseStatusException earlyEx = assertThrows(
                ResponseStatusException.class,
                () -> scheduleService.checkIn(userId, tooEarly.getId())
        );
        assertEquals(HttpStatus.BAD_REQUEST, earlyEx.getStatusCode());

        ResponseStatusException endedEx = assertThrows(
                ResponseStatusException.class,
                () -> scheduleService.checkIn(userId, ended.getId())
        );
        assertEquals(HttpStatus.BAD_REQUEST, endedEx.getStatusCode());

        verify(attendanceService, never()).selfMarkPresent(any(), any(), anyInt(), any());
    }

    @Test
    void checkInSucceedsInsideWindow() {
        Instant now = Instant.now();
        ScheduleSession active = ScheduleSession.builder()
                .id(UUID.randomUUID())
                .scope(ScheduleScope.GROUP)
                .academicGroup(group)
                .sessionType(SessionType.LECTURE)
                .cycleNumber(3)
                .title("Active")
                .startsAt(now.plus(Duration.ofMinutes(10)))
                .endsAt(now.plus(Duration.ofMinutes(100)))
                .build();

        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(student));
        when(sessionRepository.findByIdWithTargets(active.getId())).thenReturn(Optional.of(active));
        when(attendanceService.selfMarkPresent(student.getId(), SessionType.LECTURE, 3, userId))
                .thenReturn(StudentAttendance.builder()
                        .student(student)
                        .sessionType(SessionType.LECTURE)
                        .cycleNumber(3)
                        .status(AttendanceStatus.SELF_MARKED)
                        .selfMarkedAt(now)
                        .build());
        when(sessionMaterialRepository.findBySessionIdInWithMaterial(List.of(active.getId()))).thenReturn(List.of());

        ScheduleSessionDto result = scheduleService.checkIn(userId, active.getId());

        assertEquals(AttendanceStatus.SELF_MARKED, result.myAttendanceStatus());
        assertFalse(result.canCheckIn());
        assertTrue(result.canCancelCheckIn());
    }

    @Test
    void exportAllIcsGeneratesValidVCalendar() {
        ScheduleSession s = ScheduleSession.builder()
                .id(UUID.randomUUID())
                .scope(ScheduleScope.GROUP)
                .academicGroup(group)
                .sessionType(SessionType.LECTURE)
                .cycleNumber(1)
                .title("Intro, Crypto; Test")
                .location("Ауд. 101")
                .description("Line1\nLine2")
                .startsAt(Instant.parse("2026-12-30T10:00:00Z"))
                .endsAt(Instant.parse("2026-12-30T11:30:00Z"))
                .build();
        when(studentRepository.findByUserId(userId)).thenReturn(Optional.of(student));
        when(sessionRepository.findVisibleForStudent(group.getId(), flow.getId())).thenReturn(List.of(s));

        String ics = new String(scheduleService.exportAllIcs(userId), StandardCharsets.UTF_8);

        assertTrue(ics.contains("BEGIN:VCALENDAR\r\n"));
        assertTrue(ics.contains("BEGIN:VEVENT\r\n"));
        assertTrue(ics.contains("SUMMARY:Лекция №1: Intro\\, Crypto\\; Test\r\n"));
        assertTrue(ics.contains("LOCATION:Ауд. 101\r\n"));
        assertTrue(ics.contains("DESCRIPTION:Line1\\nLine2\r\n"));
        assertTrue(ics.contains("DTSTART:20261230T100000Z\r\n"));
        assertTrue(ics.contains("DTEND:20261230T113000Z\r\n"));
        assertTrue(ics.contains("END:VCALENDAR\r\n"));
    }
}
