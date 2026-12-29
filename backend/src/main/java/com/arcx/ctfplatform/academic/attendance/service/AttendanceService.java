package com.arcx.ctfplatform.academic.attendance.service;

import java.text.Collator;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.arcx.ctfplatform.academic.attendance.dto.StudentAttendanceRowDto;
import com.arcx.ctfplatform.academic.attendance.entity.AttendanceStatus;
import com.arcx.ctfplatform.academic.attendance.entity.SessionType;
import com.arcx.ctfplatform.academic.attendance.entity.StudentAttendance;
import com.arcx.ctfplatform.academic.attendance.repository.StudentAttendanceRepository;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;

import lombok.RequiredArgsConstructor;

/**
 * Attendance accounting with per-group dynamic lecture and practice counts (default 8 + 8).
 * SELF_MARKED ("О") marks are excluded from attendance counts and percentage until confirmed by a teacher.
 */
@Service
@RequiredArgsConstructor
public class AttendanceService {

    public static final int MIN_CYCLE_NUMBER = AcademicGroup.MIN_ATTENDANCE_SESSIONS;
    public static final int MAX_CYCLE_NUMBER = AcademicGroup.MAX_ATTENDANCE_SESSIONS;
    public static final int DEFAULT_LECTURES_COUNT = AcademicGroup.DEFAULT_LECTURES_COUNT;
    public static final int DEFAULT_PRACTICES_COUNT = AcademicGroup.DEFAULT_PRACTICES_COUNT;

    private static final String RUSSIAN_LOCALE = "ru-RU";

    private final StudentRepository studentRepository;
    private final StudentAttendanceRepository attendanceRepository;

    @Autowired(required = false)
    private AcademicGroupRepository academicGroupRepository;

    public void setAcademicGroupRepository(AcademicGroupRepository academicGroupRepository) {
        this.academicGroupRepository = academicGroupRepository;
    }

    @Transactional(readOnly = true)
    public List<StudentAttendanceRowDto> getGroupAttendanceSheet(UUID groupId, UUID streamId) {
        List<Student> students = loadStudents(groupId, streamId);
        if (students.isEmpty()) {
            return List.of();
        }

        List<UUID> studentIds = students.stream().map(Student::getId).toList();
        Map<UUID, List<StudentAttendance>> attendanceByStudent = attendanceRepository.findByStudentIdIn(studentIds)
                .stream()
                .collect(Collectors.groupingBy(StudentAttendance::getStudentId));

        sortByFullName(students);

        List<StudentAttendanceRowDto> rows = new ArrayList<>(students.size());
        for (int index = 0; index < students.size(); index++) {
            Student student = students.get(index);
            List<StudentAttendance> records = attendanceByStudent.getOrDefault(student.getId(), List.of());
            rows.add(toRow(student, index + 1, records));
        }
        return rows;
    }

    /**
     * Builds the attendance sheet of an academic group (or of all students when {@code groupId} is null).
     * Students are ordered alphabetically by full name.
     */
    @Transactional(readOnly = true)
    public List<StudentAttendanceRowDto> getGroupAttendanceSheet(UUID groupId) {
        return getGroupAttendanceSheet(groupId, null);
    }

    @Transactional(readOnly = true)
    public java.util.Optional<StudentAttendanceRowDto> getStudentAttendanceByUserId(UUID userId) {
        if (userId == null) {
            return java.util.Optional.empty();
        }
        return studentRepository.findByUserId(userId)
                .filter(s -> s.getStatus() != com.arcx.ctfplatform.academic.entity.StudentStatus.PENDING_BINDING_VERIFICATION
                        && s.getStatus() != com.arcx.ctfplatform.academic.entity.StudentStatus.BLOCKED)
                .map(this::buildStudentRow);
    }

    @Transactional(readOnly = true)
    public byte[] exportAttendanceCsv(UUID groupId, UUID streamId) {
        List<StudentAttendanceRowDto> rows = getGroupAttendanceSheet(groupId, streamId);
        int maxLectures = resolveExportLecturesCount(rows, groupId);
        int maxPractices = resolveExportPracticesCount(rows, groupId);
        List<String> headers = buildExportHeaders(maxLectures, maxPractices);
        StringBuilder sb = new StringBuilder();
        sb.append('\uFEFF');
        sb.append(String.join(",", headers.stream().map(this::escapeCsv).toList())).append("\n");

        for (StudentAttendanceRowDto r : rows) {
            List<String> cols = new ArrayList<>();
            cols.add(String.valueOf(r.rowNumber()));
            cols.add(r.pairNumber() != null ? String.valueOf(r.pairNumber()) : "");
            cols.add(escapeCsv(r.fullName()));
            cols.add(escapeCsv(r.groupName() != null ? r.groupName() : ""));
            for (int c = MIN_CYCLE_NUMBER; c <= maxLectures; c++) {
                cols.add(formatStatus(r.lectures() != null ? r.lectures().get(c) : null));
            }
            for (int c = MIN_CYCLE_NUMBER; c <= maxPractices; c++) {
                cols.add(formatStatus(r.practices() != null ? r.practices().get(c) : null));
            }
            cols.add(String.valueOf(r.lecturesPresentCount()));
            cols.add(String.valueOf(r.practicesPresentCount()));
            cols.add(String.valueOf(r.excusedCount()));
            cols.add(String.format(Locale.US, "%.1f", r.attendancePercent()));
            sb.append(String.join(",", cols)).append("\n");
        }
        return sb.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8);
    }

    @Transactional(readOnly = true)
    public byte[] exportAttendanceXlsx(UUID groupId, UUID streamId) {
        List<StudentAttendanceRowDto> rows = getGroupAttendanceSheet(groupId, streamId);
        int maxLectures = resolveExportLecturesCount(rows, groupId);
        int maxPractices = resolveExportPracticesCount(rows, groupId);
        List<String> headers = buildExportHeaders(maxLectures, maxPractices);
        List<List<Object>> sheetRows = new ArrayList<>(rows.size());

        for (StudentAttendanceRowDto r : rows) {
            List<Object> cols = new ArrayList<>();
            cols.add(r.rowNumber());
            cols.add(r.pairNumber() != null ? r.pairNumber() : "");
            cols.add(r.fullName());
            cols.add(r.groupName() != null ? r.groupName() : "");
            for (int c = MIN_CYCLE_NUMBER; c <= maxLectures; c++) {
                cols.add(formatStatus(r.lectures() != null ? r.lectures().get(c) : null));
            }
            for (int c = MIN_CYCLE_NUMBER; c <= maxPractices; c++) {
                cols.add(formatStatus(r.practices() != null ? r.practices().get(c) : null));
            }
            cols.add(r.lecturesPresentCount());
            cols.add(r.practicesPresentCount());
            cols.add(r.excusedCount());
            cols.add(r.attendancePercent());
            sheetRows.add(cols);
        }

        return com.arcx.ctfplatform.common.util.SimpleXlsxUtil.writeSheet("Посещаемость", headers, sheetRows);
    }

    private int resolveExportLecturesCount(List<StudentAttendanceRowDto> rows, UUID groupId) {
        if (rows != null && !rows.isEmpty()) {
            return rows.stream()
                    .mapToInt(StudentAttendanceRowDto::lecturesCount)
                    .filter(c -> c >= MIN_CYCLE_NUMBER && c <= MAX_CYCLE_NUMBER)
                    .max()
                    .orElse(DEFAULT_LECTURES_COUNT);
        }
        AcademicGroup group = loadGroup(groupId);
        return group != null ? AcademicGroup.resolveLecturesCount(group) : DEFAULT_LECTURES_COUNT;
    }

    private int resolveExportPracticesCount(List<StudentAttendanceRowDto> rows, UUID groupId) {
        if (rows != null && !rows.isEmpty()) {
            return rows.stream()
                    .mapToInt(StudentAttendanceRowDto::practicesCount)
                    .filter(c -> c >= MIN_CYCLE_NUMBER && c <= MAX_CYCLE_NUMBER)
                    .max()
                    .orElse(DEFAULT_PRACTICES_COUNT);
        }
        AcademicGroup group = loadGroup(groupId);
        return group != null ? AcademicGroup.resolvePracticesCount(group) : DEFAULT_PRACTICES_COUNT;
    }

    private List<String> buildExportHeaders(int maxLectures, int maxPractices) {
        List<String> headers = new ArrayList<>();
        headers.add("№ п/п");
        headers.add("Пара");
        headers.add("ФИО студента");
        headers.add("Группа");
        for (int c = MIN_CYCLE_NUMBER; c <= maxLectures; c++) {
            headers.add("Л" + c);
        }
        for (int c = MIN_CYCLE_NUMBER; c <= maxPractices; c++) {
            headers.add("П" + c);
        }
        headers.add("Лекций (из " + maxLectures + ")");
        headers.add("Практик (из " + maxPractices + ")");
        headers.add("Уваж. пропуск");
        headers.add("Посещаемость %");
        return headers;
    }

    private String formatStatus(AttendanceStatus status) {
        if (status == null) return "";
        return switch (status) {
            case PRESENT -> "+";
            case ABSENT -> "н";
            case EXCUSED -> "у";
            case SELF_MARKED -> "о";
        };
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

    /**
     * Updates a single attendance cell. A {@code null} status clears the cell,
     * a {@code null} comment keeps the previously stored comment.
     *
     * @return the recalculated sheet row of the student
     */
    @Transactional
    public StudentAttendanceRowDto updateCell(UUID studentId, SessionType sessionType, int cycleNumber,
                                              AttendanceStatus status, String comment, UUID adminId) {
        Student student = studentRepository.findByIdWithLock(studentId)
                .orElseThrow(() -> new IllegalArgumentException("Student not found: " + studentId));
        validateSessionForGroup(sessionType, cycleNumber, student.getAcademicGroup());

        StudentAttendance record = attendanceRepository
                .findCell(studentId, sessionType, cycleNumber)
                .orElse(null);

        if (status == null) {
            if (record != null) {
                attendanceRepository.delete(record);
                attendanceRepository.flush();
            }
        } else {
            if (record == null) {
                record = StudentAttendance.builder()
                        .student(student)
                        .sessionType(sessionType)
                        .cycleNumber(cycleNumber)
                        .build();
            }
            record.setStatus(status);
            if (status == AttendanceStatus.SELF_MARKED) {
                if (record.getSelfMarkedAt() == null) {
                    record.setSelfMarkedAt(Instant.now());
                }
            }
            if (comment != null) {
                String trimmed = comment.trim();
                record.setComment(trimmed.isBlank() ? null : trimmed);
            }
            record.setUpdatedBy(adminId);
            record.setUpdatedAt(Instant.now());
            attendanceRepository.save(record);
            attendanceRepository.flush();
        }

        return buildStudentRow(student);
    }

    /**
     * Marks a whole group for one session at once ("mark all present" quick button),
     * so the teacher only has to click the few absent students afterwards.
     * A {@code null} default status resets every cell of the session.
     *
     * @return the recalculated attendance sheet of the group
     */
    @Transactional
    public List<StudentAttendanceRowDto> bulkMarkGroup(UUID groupId, SessionType sessionType, int cycleNumber,
                                                       AttendanceStatus defaultStatus, UUID adminId) {
        AcademicGroup group = loadGroup(groupId);
        validateSessionForGroup(sessionType, cycleNumber, group);
        List<Student> students = loadStudentsWithLock(groupId);
        if (students.isEmpty()) {
            return List.of();
        }

        List<UUID> studentIds = students.stream().map(Student::getId).toList();
        Map<UUID, StudentAttendance> cells = attendanceRepository.findCells(studentIds, sessionType, cycleNumber)
                .stream()
                .collect(Collectors.toMap(
                        StudentAttendance::getStudentId,
                        record -> record,
                        (existing, replacement) -> existing
                ));

        List<StudentAttendance> toSave = new ArrayList<>();
        List<StudentAttendance> toDelete = new ArrayList<>();

        for (Student student : students) {
            StudentAttendance record = cells.get(student.getId());
            if (defaultStatus == null) {
                if (record != null) {
                    toDelete.add(record);
                }
                continue;
            }
            if (record == null) {
                record = StudentAttendance.builder()
                        .student(student)
                        .sessionType(sessionType)
                        .cycleNumber(cycleNumber)
                        .build();
            }
            record.setStatus(defaultStatus);
            record.setUpdatedBy(adminId);
            record.setUpdatedAt(Instant.now());
            toSave.add(record);
        }

        if (!toDelete.isEmpty()) {
            attendanceRepository.deleteAll(toDelete);
        }
        if (!toSave.isEmpty()) {
            attendanceRepository.saveAll(toSave);
        }
        attendanceRepository.flush();

        return getGroupAttendanceSheet(groupId);
    }

    /**
     * Converts all SELF_MARKED ("О") cells for the given group and session to PRESENT ("П").
     * Untouched, ABSENT, and EXCUSED cells are left unchanged.
     */
    @Transactional
    public List<StudentAttendanceRowDto> confirmSelfMarkedGroup(UUID groupId, SessionType sessionType, int cycleNumber,
                                                                UUID adminId) {
        AcademicGroup group = loadGroup(groupId);
        validateSessionForGroup(sessionType, cycleNumber, group);
        List<Student> students = loadStudentsWithLock(groupId);
        if (students.isEmpty()) {
            return List.of();
        }

        List<UUID> studentIds = students.stream().map(Student::getId).toList();
        List<StudentAttendance> cells = attendanceRepository.findCells(studentIds, sessionType, cycleNumber);
        List<StudentAttendance> toConfirm = new ArrayList<>();
        Instant now = Instant.now();
        for (StudentAttendance record : cells) {
            if (record.getStatus() == AttendanceStatus.SELF_MARKED) {
                record.setStatus(AttendanceStatus.PRESENT);
                record.setUpdatedBy(adminId);
                record.setUpdatedAt(now);
                toConfirm.add(record);
            }
        }
        if (!toConfirm.isEmpty()) {
            attendanceRepository.saveAll(toConfirm);
            attendanceRepository.flush();
        }
        return getGroupAttendanceSheet(groupId);
    }

    /**
     * Student self check-in ("О"). Cannot overwrite a final status set by a teacher.
     */
    @Transactional
    public StudentAttendance selfMarkPresent(UUID studentId, SessionType sessionType, int cycleNumber, UUID actorUserId) {
        Student student = studentRepository.findByIdWithLock(studentId)
                .orElseThrow(() -> new IllegalArgumentException("Student not found: " + studentId));
        validateSessionForGroup(sessionType, cycleNumber, student.getAcademicGroup());

        StudentAttendance record = attendanceRepository
                .findCell(studentId, sessionType, cycleNumber)
                .orElse(null);

        if (record != null && record.getStatus() != null && record.getStatus() != AttendanceStatus.SELF_MARKED) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Преподаватель уже выставил отметку по этому занятию"
            );
        }

        Instant now = Instant.now();
        if (record == null) {
            record = StudentAttendance.builder()
                    .student(student)
                    .sessionType(sessionType)
                    .cycleNumber(cycleNumber)
                    .build();
        }
        record.setStatus(AttendanceStatus.SELF_MARKED);
        record.setSelfMarkedAt(now);
        record.setUpdatedBy(actorUserId);
        record.setUpdatedAt(now);
        StudentAttendance saved = attendanceRepository.save(record);
        attendanceRepository.flush();
        return saved;
    }

    /**
     * Cancels a student's own SELF_MARKED ("О") check-in. Rejects if teacher already confirmed/changed status.
     */
    @Transactional
    public void cancelSelfMark(UUID studentId, SessionType sessionType, int cycleNumber) {
        Student student = studentRepository.findByIdWithLock(studentId)
                .orElseThrow(() -> new IllegalArgumentException("Student not found: " + studentId));
        validateSessionForGroup(sessionType, cycleNumber, student.getAcademicGroup());

        StudentAttendance record = attendanceRepository
                .findCell(studentId, sessionType, cycleNumber)
                .orElse(null);

        if (record == null) {
            return;
        }
        if (record.getStatus() != AttendanceStatus.SELF_MARKED) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Нельзя отменить отметку: преподаватель уже подтвердил или изменил статус"
            );
        }
        attendanceRepository.delete(record);
        attendanceRepository.flush();
    }

    private AcademicGroup loadGroup(UUID groupId) {
        if (groupId == null || academicGroupRepository == null) {
            return null;
        }
        return academicGroupRepository.findById(groupId).orElse(null);
    }

    private List<Student> loadStudents(UUID groupId, UUID streamId) {
        List<Student> students;
        if (groupId != null) {
            students = studentRepository.findByAcademicGroupId(groupId);
        } else if (streamId != null) {
            students = studentRepository.findByAcademicFlowId(streamId);
        } else {
            students = studentRepository.findAllWithAcademicGroup();
        }
        return new ArrayList<>(students);
    }

    private List<Student> loadStudents(UUID groupId) {
        return loadStudents(groupId, null);
    }

    private List<Student> loadStudentsWithLock(UUID groupId) {
        List<Student> students = groupId != null
                ? studentRepository.findByAcademicGroupIdWithLock(groupId)
                : studentRepository.findAllWithLock();
        return new ArrayList<>(students);
    }

    private StudentAttendanceRowDto buildStudentRow(Student student) {
        if (student.getGroupId() == null) {
            return toRow(student, 1, attendanceRepository.findByStudentId(student.getId()));
        }
        List<Student> cohort = loadStudents(student.getGroupId());
        sortByFullName(cohort);

        int rowNumber = 1;
        for (int index = 0; index < cohort.size(); index++) {
            if (cohort.get(index).getId().equals(student.getId())) {
                rowNumber = index + 1;
                break;
            }
        }

        return toRow(student, rowNumber, attendanceRepository.findByStudentId(student.getId()));
    }

    private StudentAttendanceRowDto toRow(Student student, int rowNumber, List<StudentAttendance> records) {
        AcademicGroup group = student.getAcademicGroup();
        int lecturesCount = AcademicGroup.resolveLecturesCount(group);
        int practicesCount = AcademicGroup.resolvePracticesCount(group);

        Map<Integer, AttendanceStatus> lectures = emptyCycleMap(lecturesCount);
        Map<Integer, AttendanceStatus> practices = emptyCycleMap(practicesCount);
        Map<Integer, String> lectureComments = new LinkedHashMap<>();
        Map<Integer, String> practiceComments = new LinkedHashMap<>();

        for (StudentAttendance record : records) {
            if (record.getCycleNumber() == null || record.getStatus() == null) {
                continue;
            }
            int cycle = record.getCycleNumber();
            boolean isLecture = record.getSessionType() == SessionType.LECTURE;
            int maxCycle = isLecture ? lecturesCount : practicesCount;
            if (cycle < MIN_CYCLE_NUMBER || cycle > maxCycle) {
                continue;
            }
            Map<Integer, AttendanceStatus> target = isLecture ? lectures : practices;
            target.put(cycle, record.getStatus());

            if (record.getComment() != null && !record.getComment().isBlank()) {
                if (isLecture) {
                    lectureComments.put(cycle, record.getComment());
                } else {
                    practiceComments.put(cycle, record.getComment());
                }
            }
        }

        int lecturesPresent = (int) lectures.values().stream()
                .filter(status -> status == AttendanceStatus.PRESENT)
                .count();
        int practicesPresent = (int) practices.values().stream()
                .filter(status -> status == AttendanceStatus.PRESENT)
                .count();
        int excused = (int) Stream.concat(lectures.values().stream(), practices.values().stream())
                .filter(status -> status == AttendanceStatus.EXCUSED)
                .count();
        int absent = (int) Stream.concat(lectures.values().stream(), practices.values().stream())
                .filter(status -> status == AttendanceStatus.ABSENT)
                .count();

        // SELF_MARKED ("О") is excluded until confirmed by the teacher.
        // Excused absences (EXCUSED) do not penalise attendance: they are excluded from the denominator.
        int attended = lecturesPresent + practicesPresent;
        int effectiveConducted = attended + absent;
        double percent;
        if (effectiveConducted > 0) {
            percent = Math.round(attended * 1000.0 / effectiveConducted) / 10.0;
        } else {
            percent = excused > 0 ? 100.0 : 0.0;
        }
        String groupName = group != null ? group.getName() : null;

        return new StudentAttendanceRowDto(
                student.getId(),
                rowNumber,
                student.getPairNumber(),
                fullName(student),
                groupName,
                lectures,
                practices,
                lectureComments,
                practiceComments,
                lecturesPresent,
                practicesPresent,
                excused,
                percent,
                lecturesCount,
                practicesCount
        );
    }

    private static Map<Integer, AttendanceStatus> emptyCycleMap(int count) {
        Map<Integer, AttendanceStatus> cycles = new LinkedHashMap<>();
        for (int cycle = MIN_CYCLE_NUMBER; cycle <= count; cycle++) {
            cycles.put(cycle, null);
        }
        return cycles;
    }

    private static void sortByFullName(List<Student> students) {
        Collator collator = Collator.getInstance(Locale.forLanguageTag(RUSSIAN_LOCALE));
        students.sort((first, second) -> collator.compare(fullName(first), fullName(second)));
    }

    private static String fullName(Student student) {
        return String.join(" ", Stream.of(student.getLastName(), student.getFirstName(), student.getMiddleName())
                .filter(part -> part != null && !part.isBlank())
                .toList());
    }

    private static void validateSessionForGroup(SessionType sessionType, int cycleNumber, AcademicGroup group) {
        if (sessionType == null) {
            throw new IllegalArgumentException("Session type is required");
        }
        int maxAllowed = group != null
                ? (sessionType == SessionType.LECTURE
                        ? AcademicGroup.resolveLecturesCount(group)
                        : AcademicGroup.resolvePracticesCount(group))
                : MAX_CYCLE_NUMBER;
        if (cycleNumber < MIN_CYCLE_NUMBER || cycleNumber > maxAllowed) {
            throw new IllegalArgumentException("Cycle number must be between "
                    + MIN_CYCLE_NUMBER + " and " + maxAllowed);
        }
    }

}
