package com.arcx.ctfplatform.academic.schedule.service;

import com.arcx.ctfplatform.academic.attendance.entity.AttendanceStatus;
import com.arcx.ctfplatform.academic.attendance.entity.SessionType;
import com.arcx.ctfplatform.academic.attendance.entity.StudentAttendance;
import com.arcx.ctfplatform.academic.attendance.repository.StudentAttendanceRepository;
import com.arcx.ctfplatform.academic.attendance.service.AttendanceService;
import com.arcx.ctfplatform.academic.dto.StudentDashboardResponse.ScheduleSessionHighlight;
import com.arcx.ctfplatform.academic.entity.AcademicFlow;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.AcademicFlowRepository;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.academic.schedule.dto.ScheduleMaterialRefDto;
import com.arcx.ctfplatform.academic.schedule.dto.ScheduleSessionDto;
import com.arcx.ctfplatform.academic.schedule.dto.ScheduleSessionRequest;
import com.arcx.ctfplatform.academic.schedule.dto.StudentScheduleOverviewDto;
import com.arcx.ctfplatform.academic.schedule.entity.ScheduleScope;
import com.arcx.ctfplatform.academic.schedule.entity.ScheduleSession;
import com.arcx.ctfplatform.academic.schedule.entity.ScheduleSessionMaterial;
import com.arcx.ctfplatform.academic.schedule.repository.ScheduleSessionMaterialRepository;
import com.arcx.ctfplatform.academic.schedule.repository.ScheduleSessionRepository;
import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.materials.entity.CourseMaterial;
import com.arcx.ctfplatform.materials.entity.MaterialVisibilityScope;
import com.arcx.ctfplatform.materials.repository.CourseMaterialRepository;
import com.arcx.ctfplatform.notifications.entity.NotificationType;
import com.arcx.ctfplatform.notifications.service.NotificationService;
import com.arcx.ctfplatform.notifications.service.NotificationTimeFormatter;
import com.arcx.ctfplatform.users.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ScheduleService {

    public static final Duration CHECK_IN_EARLY_WINDOW = Duration.ofMinutes(15);
    private static final DateTimeFormatter ICS_UTC_FORMAT =
            DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'").withZone(ZoneOffset.UTC);

    private final ScheduleSessionRepository sessionRepository;
    private final ScheduleSessionMaterialRepository sessionMaterialRepository;
    private final AcademicGroupRepository groupRepository;
    private final AcademicFlowRepository flowRepository;
    private final StudentRepository studentRepository;
    private final StudentAttendanceRepository attendanceRepository;
    private final AttendanceService attendanceService;
    private final CourseMaterialRepository materialRepository;

    @Autowired(required = false)
    private NotificationService notificationService;

    @Autowired(required = false)
    private NotificationTimeFormatter timeFormatter;

    @Autowired(required = false)
    private AuditService auditService;

    public void setNotificationService(NotificationService notificationService) {
        this.notificationService = notificationService;
    }

    public void setTimeFormatter(NotificationTimeFormatter timeFormatter) {
        this.timeFormatter = timeFormatter;
    }

    public void setAuditService(AuditService auditService) {
        this.auditService = auditService;
    }

    public record DashboardScheduleHighlights(
            ScheduleSessionHighlight currentSession,
            ScheduleSessionHighlight nextSession
    ) {
    }

    @Transactional(readOnly = true)
    public List<ScheduleSessionDto> listForAdmin(UUID groupId, UUID flowId, SessionType sessionType) {
        List<ScheduleSession> sessions = sessionRepository.findForAdmin(groupId, flowId, sessionType);
        if (sessions.isEmpty()) {
            return List.of();
        }
        Map<UUID, List<CourseMaterial>> materialsBySession = loadMaterialsBySession(sessions);
        Map<UUID, List<Student>> studentsByGroup = new HashMap<>();
        Map<UUID, List<Student>> studentsByFlow = new HashMap<>();
        Map<UUID, List<StudentAttendance>> attendanceByStudent = new HashMap<>();

        Set<UUID> allStudentIds = new LinkedHashSet<>();
        for (ScheduleSession session : sessions) {
            List<Student> targetStudents = resolveTargetStudentsCached(session, studentsByGroup, studentsByFlow);
            for (Student st : targetStudents) {
                if (st.getId() != null) {
                    allStudentIds.add(st.getId());
                }
            }
        }
        if (!allStudentIds.isEmpty()) {
            for (StudentAttendance att : attendanceRepository.findByStudentIdIn(allStudentIds)) {
                attendanceByStudent.computeIfAbsent(att.getStudentId(), ignored -> new ArrayList<>()).add(att);
            }
        }

        Instant now = Instant.now();
        List<ScheduleSessionDto> result = new ArrayList<>(sessions.size());
        for (ScheduleSession session : sessions) {
            List<Student> targetStudents = resolveTargetStudentsCached(session, studentsByGroup, studentsByFlow);
            int selfMarkedCount = 0;
            int presentCount = 0;
            for (Student st : targetStudents) {
                List<StudentAttendance> recs = attendanceByStudent.getOrDefault(st.getId(), List.of());
                for (StudentAttendance att : recs) {
                    if (att.getSessionType() == session.getSessionType()
                            && Objects.equals(att.getCycleNumber(), session.getCycleNumber())) {
                        if (att.getStatus() == AttendanceStatus.SELF_MARKED) {
                            selfMarkedCount++;
                        } else if (att.getStatus() == AttendanceStatus.PRESENT) {
                            presentCount++;
                        }
                        break;
                    }
                }
            }
            List<ScheduleMaterialRefDto> mats = toMaterialRefs(materialsBySession.getOrDefault(session.getId(), List.of()));
            result.add(toAdminDto(session, mats, now, selfMarkedCount, presentCount));
        }
        return result;
    }

    @Transactional
    public ScheduleSessionDto createSession(ScheduleSessionRequest request, UUID adminId) {
        validateRequest(request);
        AcademicGroup group = null;
        AcademicFlow flow = null;
        if (request.scope() == ScheduleScope.GROUP) {
            group = groupRepository.findById(request.groupId())
                    .orElseThrow(() -> new IllegalArgumentException("Группа не найдена"));
            validateCycleWithinGroup(request.sessionType(), request.cycleNumber(), group);
        } else {
            flow = flowRepository.findById(request.flowId())
                    .orElseThrow(() -> new IllegalArgumentException("Поток не найден"));
        }

        ScheduleSession session = ScheduleSession.builder()
                .scope(request.scope())
                .academicGroup(group)
                .academicFlow(flow)
                .sessionType(request.sessionType())
                .cycleNumber(request.cycleNumber())
                .title(request.title().trim())
                .location(normalizeNullable(request.location()))
                .description(normalizeNullable(request.description()))
                .startsAt(request.startsAt())
                .endsAt(request.endsAt())
                .createdBy(adminId)
                .build();

        ScheduleSession saved = sessionRepository.saveAndFlush(session);
        List<CourseMaterial> attached = replaceMaterials(saved.getId(), request.materialIds());

        logAudit("SCHEDULE_CREATE", "SCHEDULE:" + saved.getId(), null,
                saved.getSessionType() + " #" + saved.getCycleNumber() + " " + saved.getTitle());

        if (!Boolean.FALSE.equals(request.notifyStudents())) {
            notifyTargetStudents(saved, NotificationType.CLASS_SCHEDULED);
        }

        return toAdminDto(saved, toMaterialRefs(attached), Instant.now(), 0, 0);
    }

    @Transactional
    public ScheduleSessionDto updateSession(UUID id, ScheduleSessionRequest request, UUID adminId) {
        validateRequest(request);
        ScheduleSession session = sessionRepository.findByIdWithTargets(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Занятие не найдено"));

        AcademicGroup group = null;
        AcademicFlow flow = null;
        if (request.scope() == ScheduleScope.GROUP) {
            group = groupRepository.findById(request.groupId())
                    .orElseThrow(() -> new IllegalArgumentException("Группа не найдена"));
            validateCycleWithinGroup(request.sessionType(), request.cycleNumber(), group);
        } else {
            flow = flowRepository.findById(request.flowId())
                    .orElseThrow(() -> new IllegalArgumentException("Поток не найден"));
        }

        String oldVal = session.getSessionType() + " #" + session.getCycleNumber() + " " + session.getTitle();
        session.setScope(request.scope());
        session.setAcademicGroup(group);
        session.setAcademicFlow(flow);
        session.setSessionType(request.sessionType());
        session.setCycleNumber(request.cycleNumber());
        session.setTitle(request.title().trim());
        session.setLocation(normalizeNullable(request.location()));
        session.setDescription(normalizeNullable(request.description()));
        session.setStartsAt(request.startsAt());
        session.setEndsAt(request.endsAt());
        ScheduleSession saved = sessionRepository.saveAndFlush(session);

        List<CourseMaterial> attached = replaceMaterials(saved.getId(), request.materialIds());

        logAudit("SCHEDULE_UPDATE", "SCHEDULE:" + saved.getId(), oldVal,
                saved.getSessionType() + " #" + saved.getCycleNumber() + " " + saved.getTitle());

        if (Boolean.TRUE.equals(request.notifyStudents())) {
            notifyTargetStudents(saved, NotificationType.CLASS_UPDATED);
        }

        return toAdminDto(saved, toMaterialRefs(attached), Instant.now(), 0, 0);
    }

    @Transactional
    public void deleteSession(UUID id, UUID adminId) {
        ScheduleSession session = sessionRepository.findByIdWithTargets(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Занятие не найдено"));
        String oldVal = session.getSessionType() + " #" + session.getCycleNumber() + " " + session.getTitle();
        sessionRepository.delete(session);
        logAudit("SCHEDULE_DELETE", "SCHEDULE:" + id, oldVal, null);
    }

    @Transactional(readOnly = true)
    public StudentScheduleOverviewDto getStudentSchedule(UUID userId) {
        Student student = requireEligibleStudent(userId);
        AcademicGroup group = student.getAcademicGroup();
        UUID groupId = group != null ? group.getId() : null;
        AcademicFlow flow = group != null ? group.getAcademicFlow() : null;
        UUID flowId = flow != null ? flow.getId() : null;

        int lecturesCount = AcademicGroup.resolveLecturesCount(group);
        int practicesCount = AcademicGroup.resolvePracticesCount(group);

        if (groupId == null && flowId == null) {
            return new StudentScheduleOverviewDto(lecturesCount, practicesCount, null, null, List.of());
        }

        List<ScheduleSession> sessions = sessionRepository.findVisibleForStudent(groupId, flowId);
        if (sessions.isEmpty()) {
            return new StudentScheduleOverviewDto(
                    lecturesCount,
                    practicesCount,
                    group != null ? group.getName() : null,
                    flow != null ? flow.getName() : null,
                    List.of()
            );
        }

        Map<UUID, List<CourseMaterial>> materialsBySession = loadMaterialsBySession(sessions);
        List<StudentAttendance> myRecords = attendanceRepository.findByStudentId(student.getId());
        Instant now = Instant.now();

        List<ScheduleSessionDto> dtos = new ArrayList<>(sessions.size());
        for (ScheduleSession session : sessions) {
            StudentAttendance att = findAttendance(myRecords, session.getSessionType(), session.getCycleNumber());
            List<CourseMaterial> visibleMats = filterVisibleMaterials(
                    materialsBySession.getOrDefault(session.getId(), List.of()),
                    flowId,
                    groupId
            );
            dtos.add(toStudentDto(session, toMaterialRefs(visibleMats), att, now));
        }

        return new StudentScheduleOverviewDto(
                lecturesCount,
                practicesCount,
                group != null ? group.getName() : null,
                flow != null ? flow.getName() : null,
                dtos
        );
    }

    @Transactional(readOnly = true)
    public ScheduleSessionDto getStudentSession(UUID userId, UUID sessionId) {
        Student student = requireEligibleStudent(userId);
        ScheduleSession session = requireVisibleSessionForStudent(sessionId, student);
        AcademicGroup group = student.getAcademicGroup();
        UUID groupId = group != null ? group.getId() : null;
        UUID flowId = (group != null && group.getAcademicFlow() != null) ? group.getAcademicFlow().getId() : null;

        Map<UUID, List<CourseMaterial>> materialsBySession = loadMaterialsBySession(List.of(session));
        List<CourseMaterial> visibleMats = filterVisibleMaterials(
                materialsBySession.getOrDefault(session.getId(), List.of()),
                flowId,
                groupId
        );
        StudentAttendance att = attendanceRepository
                .findCell(student.getId(), session.getSessionType(), session.getCycleNumber())
                .orElse(null);

        return toStudentDto(session, toMaterialRefs(visibleMats), att, Instant.now());
    }

    @Transactional
    public ScheduleSessionDto checkIn(UUID userId, UUID sessionId) {
        Student student = requireEligibleStudent(userId);
        ScheduleSession session = requireVisibleSessionForStudent(sessionId, student);
        Instant now = Instant.now();
        validateCheckInWindow(session, now);

        StudentAttendance saved = attendanceService.selfMarkPresent(
                student.getId(),
                session.getSessionType(),
                session.getCycleNumber(),
                userId
        );

        AcademicGroup group = student.getAcademicGroup();
        UUID groupId = group != null ? group.getId() : null;
        UUID flowId = (group != null && group.getAcademicFlow() != null) ? group.getAcademicFlow().getId() : null;
        Map<UUID, List<CourseMaterial>> materialsBySession = loadMaterialsBySession(List.of(session));
        List<CourseMaterial> visibleMats = filterVisibleMaterials(
                materialsBySession.getOrDefault(session.getId(), List.of()),
                flowId,
                groupId
        );
        return toStudentDto(session, toMaterialRefs(visibleMats), saved, now);
    }

    @Transactional
    public ScheduleSessionDto cancelCheckIn(UUID userId, UUID sessionId) {
        Student student = requireEligibleStudent(userId);
        ScheduleSession session = requireVisibleSessionForStudent(sessionId, student);
        Instant now = Instant.now();
        validateCheckInWindow(session, now);

        attendanceService.cancelSelfMark(
                student.getId(),
                session.getSessionType(),
                session.getCycleNumber()
        );

        AcademicGroup group = student.getAcademicGroup();
        UUID groupId = group != null ? group.getId() : null;
        UUID flowId = (group != null && group.getAcademicFlow() != null) ? group.getAcademicFlow().getId() : null;
        Map<UUID, List<CourseMaterial>> materialsBySession = loadMaterialsBySession(List.of(session));
        List<CourseMaterial> visibleMats = filterVisibleMaterials(
                materialsBySession.getOrDefault(session.getId(), List.of()),
                flowId,
                groupId
        );
        return toStudentDto(session, toMaterialRefs(visibleMats), null, now);
    }

    @Transactional(readOnly = true)
    public byte[] exportSessionIcs(UUID userId, UUID sessionId) {
        Student student = requireEligibleStudent(userId);
        ScheduleSession session = requireVisibleSessionForStudent(sessionId, student);
        return buildIcs(List.of(session));
    }

    @Transactional(readOnly = true)
    public byte[] exportAllIcs(UUID userId) {
        Student student = requireEligibleStudent(userId);
        AcademicGroup group = student.getAcademicGroup();
        UUID groupId = group != null ? group.getId() : null;
        UUID flowId = (group != null && group.getAcademicFlow() != null) ? group.getAcademicFlow().getId() : null;
        List<ScheduleSession> sessions = (groupId == null && flowId == null)
                ? List.of()
                : sessionRepository.findVisibleForStudent(groupId, flowId);
        return buildIcs(sessions);
    }

    @Transactional(readOnly = true)
    public DashboardScheduleHighlights getDashboardScheduleHighlights(Student student, Instant now) {
        if (student == null) {
            return new DashboardScheduleHighlights(null, null);
        }
        AcademicGroup group = student.getAcademicGroup();
        UUID groupId = group != null ? group.getId() : null;
        UUID flowId = (group != null && group.getAcademicFlow() != null) ? group.getAcademicFlow().getId() : null;
        if (groupId == null && flowId == null) {
            return new DashboardScheduleHighlights(null, null);
        }

        List<ScheduleSession> sessions = sessionRepository.findCurrentAndUpcomingForStudent(groupId, flowId, now);
        if (sessions.isEmpty()) {
            return new DashboardScheduleHighlights(null, null);
        }

        ScheduleSession current = null;
        ScheduleSession next = null;
        for (ScheduleSession s : sessions) {
            if (!now.isBefore(s.getStartsAt()) && !now.isAfter(s.getEndsAt())) {
                if (current == null) {
                    current = s;
                }
            } else if (now.isBefore(s.getStartsAt())) {
                if (next == null) {
                    next = s;
                }
            }
        }

        List<ScheduleSession> relevant = new ArrayList<>();
        if (current != null) relevant.add(current);
        if (next != null) relevant.add(next);

        Map<UUID, List<CourseMaterial>> materialsBySession = loadMaterialsBySession(relevant);
        List<StudentAttendance> myRecords = attendanceRepository.findByStudentId(student.getId());

        ScheduleSessionHighlight currentDto = current != null
                ? toHighlight(current, filterVisibleMaterials(materialsBySession.getOrDefault(current.getId(), List.of()), flowId, groupId),
                        findAttendance(myRecords, current.getSessionType(), current.getCycleNumber()), now)
                : null;
        ScheduleSessionHighlight nextDto = next != null
                ? toHighlight(next, filterVisibleMaterials(materialsBySession.getOrDefault(next.getId(), List.of()), flowId, groupId),
                        findAttendance(myRecords, next.getSessionType(), next.getCycleNumber()), now)
                : null;

        return new DashboardScheduleHighlights(currentDto, nextDto);
    }

    private ScheduleSessionHighlight toHighlight(
            ScheduleSession session,
            List<CourseMaterial> visibleMaterials,
            StudentAttendance attendance,
            Instant now
    ) {
        AttendanceStatus status = attendance != null ? attendance.getStatus() : null;
        boolean inWindow = isWithinCheckInWindow(session, now);
        boolean canCheckIn = inWindow && status == null;
        return new ScheduleSessionHighlight(
                session.getId(),
                session.getSessionType(),
                session.getCycleNumber(),
                session.getTitle(),
                session.getLocation(),
                session.getDescription(),
                session.getStartsAt(),
                session.getEndsAt(),
                status,
                canCheckIn,
                visibleMaterials.size()
        );
    }

    private void validateRequest(ScheduleSessionRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("Запрос пуст");
        }
        if (request.scope() == ScheduleScope.GROUP && request.groupId() == null) {
            throw new IllegalArgumentException("Выберите академическую группу");
        }
        if (request.scope() == ScheduleScope.STREAM && request.flowId() == null) {
            throw new IllegalArgumentException("Выберите учебный поток");
        }
        if (request.startsAt() == null || request.endsAt() == null || !request.endsAt().isAfter(request.startsAt())) {
            throw new IllegalArgumentException("Время окончания должно быть позже времени начала");
        }
        if (request.cycleNumber() == null
                || request.cycleNumber() < AcademicGroup.MIN_ATTENDANCE_SESSIONS
                || request.cycleNumber() > AcademicGroup.MAX_ATTENDANCE_SESSIONS) {
            throw new IllegalArgumentException("Номер занятия должен быть от 1 до 30");
        }
        if (request.title() == null || request.title().isBlank()) {
            throw new IllegalArgumentException("Название занятия обязательно");
        }
    }

    private void validateCycleWithinGroup(SessionType sessionType, int cycleNumber, AcademicGroup group) {
        int maxAllowed = sessionType == SessionType.LECTURE
                ? AcademicGroup.resolveLecturesCount(group)
                : AcademicGroup.resolvePracticesCount(group);
        if (cycleNumber < 1 || cycleNumber > maxAllowed) {
            throw new IllegalArgumentException("Для группы «" + group.getName() + "» номер занятия должен быть от 1 до " + maxAllowed);
        }
    }

    private void validateCheckInWindow(ScheduleSession session, Instant now) {
        Instant opensAt = session.getStartsAt().minus(CHECK_IN_EARLY_WINDOW);
        if (now.isBefore(opensAt)) {
            String formatted = timeFormatter != null
                    ? timeFormatter.format(opensAt)
                    : NotificationTimeFormatter.formatDefault(opensAt);
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Отметить присутствие можно за 15 минут до начала занятия (с " + formatted + ")"
            );
        }
        if (now.isAfter(session.getEndsAt())) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Занятие уже завершилось, самоотметка недоступна"
            );
        }
    }

    private boolean isWithinCheckInWindow(ScheduleSession session, Instant now) {
        Instant opensAt = session.getStartsAt().minus(CHECK_IN_EARLY_WINDOW);
        return !now.isBefore(opensAt) && !now.isAfter(session.getEndsAt());
    }

    private Student requireEligibleStudent(UUID userId) {
        if (userId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Требуется авторизация");
        }
        Student student = studentRepository.findByUserId(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Профиль студента не найден"));
        if (student.getStatus() == StudentStatus.PENDING_BINDING_VERIFICATION
                || student.getStatus() == StudentStatus.BLOCKED) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Доступ к расписанию ограничен для текущего статуса профиля");
        }
        return student;
    }

    private ScheduleSession requireVisibleSessionForStudent(UUID sessionId, Student student) {
        ScheduleSession session = sessionRepository.findByIdWithTargets(sessionId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Занятие не найдено"));
        AcademicGroup group = student.getAcademicGroup();
        UUID groupId = group != null ? group.getId() : null;
        UUID flowId = (group != null && group.getAcademicFlow() != null) ? group.getAcademicFlow().getId() : null;

        boolean visible = (session.getScope() == ScheduleScope.GROUP
                && groupId != null
                && session.getAcademicGroup() != null
                && groupId.equals(session.getAcademicGroup().getId()))
                || (session.getScope() == ScheduleScope.STREAM
                && flowId != null
                && session.getAcademicFlow() != null
                && flowId.equals(session.getAcademicFlow().getId()));
        if (!visible) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Это занятие недоступно для вашей группы");
        }
        return session;
    }

    private List<CourseMaterial> replaceMaterials(UUID sessionId, List<UUID> rawIds) {
        sessionMaterialRepository.deleteBySessionId(sessionId);
        if (rawIds == null || rawIds.isEmpty()) {
            return List.of();
        }
        List<UUID> uniqueIds = rawIds.stream()
                .filter(Objects::nonNull)
                .distinct()
                .toList();
        if (uniqueIds.isEmpty()) {
            return List.of();
        }
        Map<UUID, CourseMaterial> byId = new HashMap<>();
        for (CourseMaterial m : materialRepository.findAllById(uniqueIds)) {
            byId.put(m.getId(), m);
        }
        List<ScheduleSessionMaterial> links = new ArrayList<>();
        List<CourseMaterial> ordered = new ArrayList<>();
        int sortOrder = 0;
        for (UUID materialId : uniqueIds) {
            CourseMaterial material = byId.get(materialId);
            if (material != null) {
                links.add(ScheduleSessionMaterial.builder()
                        .sessionId(sessionId)
                        .materialId(materialId)
                        .sortOrder(sortOrder++)
                        .build());
                ordered.add(material);
            }
        }
        if (!links.isEmpty()) {
            sessionMaterialRepository.saveAll(links);
        }
        return ordered;
    }

    private Map<UUID, List<CourseMaterial>> loadMaterialsBySession(Collection<ScheduleSession> sessions) {
        if (sessions == null || sessions.isEmpty()) {
            return Collections.emptyMap();
        }
        List<UUID> ids = sessions.stream().map(ScheduleSession::getId).filter(Objects::nonNull).toList();
        if (ids.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<UUID, List<CourseMaterial>> result = new HashMap<>();
        for (ScheduleSessionMaterial sm : sessionMaterialRepository.findBySessionIdInWithMaterial(ids)) {
            if (sm.getMaterial() != null) {
                result.computeIfAbsent(sm.getSessionId(), ignored -> new ArrayList<>()).add(sm.getMaterial());
            }
        }
        return result;
    }

    private List<CourseMaterial> filterVisibleMaterials(List<CourseMaterial> materials, UUID flowId, UUID groupId) {
        if (materials == null || materials.isEmpty()) {
            return List.of();
        }
        List<CourseMaterial> visible = new ArrayList<>();
        for (CourseMaterial m : materials) {
            if (!m.isPublished()) {
                continue;
            }
            if (m.getVisibilityScope() == MaterialVisibilityScope.ALL) {
                visible.add(m);
            } else if (m.getVisibilityScope() == MaterialVisibilityScope.STREAM
                    && flowId != null
                    && m.getAcademicFlow() != null
                    && flowId.equals(m.getAcademicFlow().getId())) {
                visible.add(m);
            } else if (m.getVisibilityScope() == MaterialVisibilityScope.GROUP
                    && groupId != null
                    && m.getAcademicGroup() != null
                    && groupId.equals(m.getAcademicGroup().getId())) {
                visible.add(m);
            }
        }
        return visible;
    }

    private List<ScheduleMaterialRefDto> toMaterialRefs(List<CourseMaterial> materials) {
        if (materials == null || materials.isEmpty()) {
            return List.of();
        }
        return materials.stream()
                .map(m -> new ScheduleMaterialRefDto(
                        m.getId(),
                        m.getTitle(),
                        m.getCategory(),
                        m.getOriginalFilename(),
                        m.getContentType(),
                        m.getFileSize()
                ))
                .toList();
    }

    private List<Student> resolveTargetStudentsCached(
            ScheduleSession session,
            Map<UUID, List<Student>> studentsByGroup,
            Map<UUID, List<Student>> studentsByFlow
    ) {
        if (session.getScope() == ScheduleScope.GROUP && session.getAcademicGroup() != null) {
            UUID gid = session.getAcademicGroup().getId();
            return studentsByGroup.computeIfAbsent(gid, studentRepository::findByAcademicGroupId);
        }
        if (session.getScope() == ScheduleScope.STREAM && session.getAcademicFlow() != null) {
            UUID fid = session.getAcademicFlow().getId();
            return studentsByFlow.computeIfAbsent(fid, studentRepository::findByAcademicFlowId);
        }
        return List.of();
    }

    private void notifyTargetStudents(ScheduleSession session, NotificationType type) {
        if (notificationService == null) {
            return;
        }
        List<Student> students;
        if (session.getScope() == ScheduleScope.GROUP && session.getAcademicGroup() != null) {
            students = studentRepository.findByAcademicGroupId(session.getAcademicGroup().getId());
        } else if (session.getScope() == ScheduleScope.STREAM && session.getAcademicFlow() != null) {
            students = studentRepository.findByAcademicFlowId(session.getAcademicFlow().getId());
        } else {
            return;
        }

        List<UUID> recipientUserIds = students.stream()
                .filter(s -> s.getUserId() != null)
                .filter(s -> s.getStatus() != StudentStatus.BLOCKED
                        && s.getStatus() != StudentStatus.PENDING_BINDING_VERIFICATION)
                .map(Student::getUserId)
                .distinct()
                .toList();
        if (recipientUserIds.isEmpty()) {
            return;
        }

        boolean isLecture = session.getSessionType() == SessionType.LECTURE;
        String typeLabel = isLecture ? "Лекция" : "Практика";
        String verb = type == NotificationType.CLASS_UPDATED
                ? (isLecture ? "Обновлена лекция: " : "Обновлена практика: ")
                : (isLecture ? "Назначена лекция: " : "Назначена практика: ");
        String title = verb + session.getTitle();

        String range = timeFormatter != null
                ? timeFormatter.formatRange(session.getStartsAt(), session.getEndsAt())
                : NotificationTimeFormatter.formatDefault(session.getStartsAt());

        StringBuilder body = new StringBuilder();
        body.append(typeLabel).append(" №").append(session.getCycleNumber());
        if (!range.isBlank()) {
            body.append(" · ").append(range);
        }
        if (session.getLocation() != null && !session.getLocation().isBlank()) {
            body.append("\nГде: ").append(session.getLocation());
        }
        if (session.getDescription() != null && !session.getDescription().isBlank()) {
            String desc = session.getDescription().trim();
            body.append("\n").append(desc.length() > 300 ? desc.substring(0, 299) + "…" : desc);
        }

        String link = "/participant/schedule?session=" + session.getId();
        notificationService.notifyUsers(recipientUserIds, type, title, body.toString(), link);
    }

    private ScheduleSessionDto toAdminDto(
            ScheduleSession session,
            List<ScheduleMaterialRefDto> materials,
            Instant now,
            int selfMarkedCount,
            int presentCount
    ) {
        boolean isOngoing = !now.isBefore(session.getStartsAt()) && !now.isAfter(session.getEndsAt());
        Instant checkInOpensAt = session.getStartsAt().minus(CHECK_IN_EARLY_WINDOW);
        AcademicGroup g = session.getAcademicGroup();
        AcademicFlow f = session.getAcademicFlow();
        return new ScheduleSessionDto(
                session.getId(),
                session.getScope(),
                g != null ? g.getId() : null,
                g != null ? g.getName() : null,
                f != null ? f.getId() : (g != null && g.getAcademicFlow() != null ? g.getAcademicFlow().getId() : null),
                f != null ? f.getName() : (g != null && g.getAcademicFlow() != null ? g.getAcademicFlow().getName() : null),
                session.getSessionType(),
                session.getCycleNumber(),
                session.getTitle(),
                session.getLocation(),
                session.getDescription(),
                session.getStartsAt(),
                session.getEndsAt(),
                materials,
                null,
                null,
                false,
                false,
                isOngoing,
                checkInOpensAt,
                selfMarkedCount,
                presentCount
        );
    }

    private ScheduleSessionDto toStudentDto(
            ScheduleSession session,
            List<ScheduleMaterialRefDto> materials,
            StudentAttendance attendance,
            Instant now
    ) {
        AttendanceStatus status = attendance != null ? attendance.getStatus() : null;
        Instant selfMarkedAt = attendance != null ? attendance.getSelfMarkedAt() : null;
        boolean inWindow = isWithinCheckInWindow(session, now);
        boolean isOngoing = !now.isBefore(session.getStartsAt()) && !now.isAfter(session.getEndsAt());
        boolean canCheckIn = inWindow && status == null;
        boolean canCancelCheckIn = inWindow && status == AttendanceStatus.SELF_MARKED;
        Instant checkInOpensAt = session.getStartsAt().minus(CHECK_IN_EARLY_WINDOW);
        AcademicGroup g = session.getAcademicGroup();
        AcademicFlow f = session.getAcademicFlow();
        return new ScheduleSessionDto(
                session.getId(),
                session.getScope(),
                g != null ? g.getId() : null,
                g != null ? g.getName() : null,
                f != null ? f.getId() : (g != null && g.getAcademicFlow() != null ? g.getAcademicFlow().getId() : null),
                f != null ? f.getName() : (g != null && g.getAcademicFlow() != null ? g.getAcademicFlow().getName() : null),
                session.getSessionType(),
                session.getCycleNumber(),
                session.getTitle(),
                session.getLocation(),
                session.getDescription(),
                session.getStartsAt(),
                session.getEndsAt(),
                materials,
                status,
                selfMarkedAt,
                canCheckIn,
                canCancelCheckIn,
                isOngoing,
                checkInOpensAt,
                null,
                null
        );
    }

    private StudentAttendance findAttendance(List<StudentAttendance> records, SessionType type, int cycleNumber) {
        if (records == null) return null;
        for (StudentAttendance att : records) {
            if (att.getSessionType() == type && Objects.equals(att.getCycleNumber(), cycleNumber)) {
                return att;
            }
        }
        return null;
    }

    private byte[] buildIcs(List<ScheduleSession> sessions) {
        StringBuilder sb = new StringBuilder();
        sb.append("BEGIN:VCALENDAR\r\n");
        sb.append("VERSION:2.0\r\n");
        sb.append("PRODID:-//CTF Platform//Schedule//RU\r\n");
        sb.append("CALSCALE:GREGORIAN\r\n");
        sb.append("METHOD:PUBLISH\r\n");

        String dtStamp = ICS_UTC_FORMAT.format(Instant.now());
        for (ScheduleSession s : sessions) {
            String prefix = s.getSessionType() == SessionType.LECTURE ? "Лекция" : "Практика";
            String summary = prefix + " №" + s.getCycleNumber() + ": " + s.getTitle();
            sb.append("BEGIN:VEVENT\r\n");
            sb.append("UID:").append(s.getId()).append("@ctf-platform\r\n");
            sb.append("DTSTAMP:").append(dtStamp).append("\r\n");
            sb.append("DTSTART:").append(ICS_UTC_FORMAT.format(s.getStartsAt())).append("\r\n");
            sb.append("DTEND:").append(ICS_UTC_FORMAT.format(s.getEndsAt())).append("\r\n");
            sb.append("SUMMARY:").append(escapeIcs(summary)).append("\r\n");
            if (s.getLocation() != null && !s.getLocation().isBlank()) {
                sb.append("LOCATION:").append(escapeIcs(s.getLocation())).append("\r\n");
            }
            if (s.getDescription() != null && !s.getDescription().isBlank()) {
                sb.append("DESCRIPTION:").append(escapeIcs(s.getDescription())).append("\r\n");
            }
            sb.append("END:VEVENT\r\n");
        }

        sb.append("END:VCALENDAR\r\n");
        return sb.toString().getBytes(StandardCharsets.UTF_8);
    }

    private static String escapeIcs(String value) {
        if (value == null) return "";
        return value
                .replace("\\", "\\\\")
                .replace("\r\n", "\\n")
                .replace("\n", "\\n")
                .replace("\r", "\\n")
                .replace(";", "\\;")
                .replace(",", "\\,");
    }

    private static String normalizeNullable(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private void logAudit(String action, String target, String oldVal, String newVal) {
        if (auditService == null) {
            return;
        }
        UUID actorId = null;
        String username = "ADMIN";
        String role = "ADMIN";
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof User u) {
            actorId = u.getId();
            if (u.getUsername() != null && !u.getUsername().isBlank()) {
                username = u.getUsername();
            } else if (u.getEmail() != null && !u.getEmail().isBlank()) {
                username = u.getEmail();
            }
            if (u.getRole() != null) {
                role = u.getRole().name();
            }
        }
        auditService.logEvent(actorId, username, role, action, target, oldVal, newVal, null);
    }
}
