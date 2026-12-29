package com.arcx.ctfplatform.students.service.lab;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.Collator;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.arcx.ctfplatform.students.dto.lab.LabScoreResponse;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.model.GroupCurriculum;
import com.arcx.ctfplatform.students.entity.lab.LabHistorySource;
import com.arcx.ctfplatform.students.entity.lab.LabScore;
import com.arcx.ctfplatform.students.entity.lab.LabScoreHistory;
import com.arcx.ctfplatform.students.entity.lab.StudentLab;
import com.arcx.ctfplatform.students.entity.lab.StudentLabHistory;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.students.repository.lab.LabScoreHistoryRepository;
import com.arcx.ctfplatform.students.repository.lab.LabScoreRepository;
import com.arcx.ctfplatform.students.repository.lab.StudentLabHistoryRepository;
import com.arcx.ctfplatform.students.repository.lab.StudentLabRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class LabScoreService {

    private final LabScoreRepository labScoreRepository;
    private final LabScoreHistoryRepository labScoreHistoryRepository;
    private final StudentLabRepository studentLabRepository;
    private final StudentRepository studentRepository;

    @org.springframework.beans.factory.annotation.Autowired
    @org.springframework.context.annotation.Lazy
    private com.arcx.ctfplatform.leaderboard.service.LeaderboardService leaderboardService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.arcx.ctfplatform.users.repository.UserRepository userRepository;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.arcx.ctfplatform.audit.service.AuditService auditService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private StudentLabHistoryRepository studentLabHistoryRepository;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private org.springframework.context.ApplicationEventPublisher eventPublisher;

    public void setStudentLabHistoryRepository(StudentLabHistoryRepository studentLabHistoryRepository) {
        this.studentLabHistoryRepository = studentLabHistoryRepository;
    }

    public void setEventPublisher(org.springframework.context.ApplicationEventPublisher eventPublisher) {
        this.eventPublisher = eventPublisher;
    }

    private void publishLabNotification(Student student, String title, String body) {
        if (eventPublisher == null || student == null || student.getUserId() == null) {
            return;
        }
        eventPublisher.publishEvent(com.arcx.ctfplatform.notifications.event.NotificationEvent.forUser(
                student.getUserId(),
                com.arcx.ctfplatform.notifications.entity.NotificationType.LAB_UPDATED,
                title,
                body,
                "/participant/rating?tab=labs"
        ));
    }

    private static String formatLabScore(double value) {
        double rounded = roundToTwoDecimals(value);
        if (Math.abs(rounded - Math.rint(rounded)) < 1e-9) {
            return String.format(Locale.US, "%.0f", rounded);
        }
        String formatted = String.format(Locale.US, "%.2f", rounded);
        return formatted.endsWith("0") ? formatted.substring(0, formatted.length() - 1) : formatted;
    }

    public record ActorInfo(UUID userId, String displayName) {
    }

    public ActorInfo resolveCurrentActor() {
        org.springframework.security.core.Authentication auth =
                org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) {
            return new ActorInfo(null, "Система");
        }
        if (auth.getPrincipal() instanceof com.arcx.ctfplatform.users.entity.User u) {
            String displayName = (u.getUsername() != null && !u.getUsername().isBlank())
                    ? u.getUsername()
                    : (u.getEmail() != null && !u.getEmail().isBlank() ? u.getEmail() : "Администратор");
            return new ActorInfo(u.getId(), displayName);
        }
        String name = auth.getName();
        if (name != null && !name.isBlank() && !"anonymousUser".equalsIgnoreCase(name)) {
            if (userRepository != null) {
                Optional<com.arcx.ctfplatform.users.entity.User> userOpt = name.contains("@")
                        ? userRepository.findByEmail(name).or(() -> userRepository.findByUsername(name))
                        : userRepository.findByUsername(name).or(() -> userRepository.findByEmail(name));
                if (userOpt.isPresent()) {
                    com.arcx.ctfplatform.users.entity.User u = userOpt.get();
                    String resolvedName = (u.getUsername() != null && !u.getUsername().isBlank())
                            ? u.getUsername()
                            : (u.getEmail() != null && !u.getEmail().isBlank() ? u.getEmail() : name.trim());
                    return new ActorInfo(u.getId(), resolvedName);
                }
            }
            return new ActorInfo(null, name.trim());
        }
        return new ActorInfo(null, "Система");
    }

    public void recordLabHistory(
            Student student,
            int labNumber,
            LabHistorySource source,
            Double oldScore,
            Double newScore,
            double delta,
            Boolean oldAccepted,
            Boolean newAccepted,
            String reason,
            UUID actorUserId,
            String actorName
    ) {
        if (student == null || studentLabHistoryRepository == null
                || labNumber < GroupCurriculum.MIN_LABS_COUNT || labNumber > GroupCurriculum.MAX_LABS_COUNT) {
            return;
        }
        LabHistorySource safeSource = source != null ? source : LabHistorySource.GRADEBOOK;
        double roundedDelta = roundToTwoDecimals(delta);
        if (Math.abs(roundedDelta) < 0.005 && Objects.equals(oldAccepted, newAccepted)) {
            return;
        }
        BigDecimal oldScoreBd = oldScore != null ? BigDecimal.valueOf(roundToTwoDecimals(oldScore)) : null;
        BigDecimal newScoreBd = newScore != null ? BigDecimal.valueOf(roundToTwoDecimals(newScore)) : null;
        BigDecimal deltaBd = BigDecimal.valueOf(roundedDelta);
        String safeReason = (reason != null && !reason.isBlank()) ? reason.trim() : "Изменение оценки ЛР";
        String safeActorName = (actorName != null && !actorName.isBlank())
                ? actorName.trim()
                : (safeSource.isSystemSource() ? "Система" : "Администратор");

        StudentLabHistory entry = StudentLabHistory.builder()
                .student(student)
                .labNumber(labNumber)
                .source(safeSource)
                .oldScore(oldScoreBd)
                .newScore(newScoreBd)
                .delta(deltaBd)
                .oldAccepted(oldAccepted)
                .newAccepted(newAccepted)
                .reason(safeReason)
                .actorUserId(actorUserId)
                .actorName(safeActorName)
                .build();
        studentLabHistoryRepository.save(entry);
    }

    private final ThreadLocal<Boolean> suppressBroadcast = new ThreadLocal<>();

    public void setSuppressBroadcast(boolean suppress) {
        if (suppress) {
            suppressBroadcast.set(Boolean.TRUE);
        } else {
            suppressBroadcast.remove();
        }
    }

    public void broadcastAfterBulkUpdate() {
        if (!Boolean.TRUE.equals(suppressBroadcast.get()) && leaderboardService != null) {
            leaderboardService.broadcastUpdate();
        }
    }

    @Transactional(readOnly = true)
    public UUID resolveStudentIdForAuth(org.springframework.security.core.Authentication auth) {
        if (auth == null) {
            return null;
        }
        if (auth.getPrincipal() instanceof com.arcx.ctfplatform.users.entity.User u && u.getId() != null) {
            return studentRepository.findByUserId(u.getId())
                    .filter(s -> s.getStatus() != com.arcx.ctfplatform.academic.entity.StudentStatus.PENDING_BINDING_VERIFICATION
                            && s.getStatus() != com.arcx.ctfplatform.academic.entity.StudentStatus.BLOCKED)
                    .map(Student::getId)
                    .orElse(null);
        }
        String name = auth.getName();
        if (name != null && !name.isBlank() && userRepository != null) {
            String normalized = name.trim();
            Optional<com.arcx.ctfplatform.users.entity.User> userOpt = normalized.contains("@")
                    ? userRepository.findByEmail(normalized).or(() -> userRepository.findByUsername(normalized))
                    : userRepository.findByUsername(normalized).or(() -> userRepository.findByEmail(normalized));
            return userOpt
                    .flatMap(u -> studentRepository.findByUserId(u.getId()))
                    .filter(s -> s.getStatus() != com.arcx.ctfplatform.academic.entity.StudentStatus.PENDING_BINDING_VERIFICATION
                            && s.getStatus() != com.arcx.ctfplatform.academic.entity.StudentStatus.BLOCKED)
                    .map(Student::getId)
                    .orElse(null);
        }
        return null;
    }

    public record LabSpec(int labNumber, double maxRawScore, double maxDefenseScore) {
        public double maxTotal() {
            return maxRawScore + maxDefenseScore;
        }
    }

    public static final Map<Integer, LabSpec> LAB_SPECS = Map.of(
            1, new LabSpec(1, 8.0, 2.0),
            2, new LabSpec(2, 10.0, 2.0),
            3, new LabSpec(3, 10.0, 2.0),
            4, new LabSpec(4, 12.0, 3.0),
            5, new LabSpec(5, 20.0, 4.0),
            6, new LabSpec(6, 24.0, 4.0),
            7, new LabSpec(7, 16.0, 4.0),
            8, new LabSpec(8, 18.0, 4.0)
    );

    public static LabSpec getLabSpec(int labNumber) {
        return getLabSpec(labNumber, GroupCurriculum.DEFAULT);
    }

    public static LabSpec getLabSpec(int labNumber, GroupCurriculum curriculum) {
        GroupCurriculum safe = curriculum != null ? curriculum : GroupCurriculum.DEFAULT;
        GroupCurriculum.GroupLabConfig cfg = safe.labConfig(labNumber);
        return new LabSpec(cfg.labNumber(), cfg.maxRawScore(), cfg.maxDefenseScore());
    }

    public static LabSpec getLabSpecForStudent(Student student, int labNumber) {
        return getLabSpec(labNumber, GroupCurriculum.resolveForStudent(student, null));
    }

    public static double roundToTwoDecimals(double value) {
        if (Double.isNaN(value) || Double.isInfinite(value)) {
            return 0.0;
        }
        return BigDecimal.valueOf(value).setScale(2, RoundingMode.HALF_UP).doubleValue();
    }

    /**
     * Returns total score for student's 8 laboratory works, accounting for late penalties.
     */
    public record StudentLabSummary(double finalScore, boolean isEligible) {
    }

    public record LabScoreImportReport(int updatedCount, int skippedCount, List<String> errors) {
    }

    @Transactional(readOnly = true)
    public double getFinalLabScore(UUID studentId) {
        return getFinalLabScore(studentId, resolveCurriculumForStudent(studentId));
    }

    @Transactional(readOnly = true)
    public double getFinalLabScore(UUID studentId, GroupCurriculum curriculum) {
        GroupCurriculum safeCurriculum = curriculum != null ? curriculum : GroupCurriculum.DEFAULT;
        List<StudentLab> labs = studentLabRepository.findAllByStudentId(studentId);
        LabScore labScore = labScoreRepository.findByStudentId(studentId).orElse(null);
        return computeFinalLabScore(labs, labScore, safeCurriculum);
    }

    @Transactional(readOnly = true)
    public Map<UUID, StudentLabSummary> getLabSummariesForStudents(Collection<UUID> studentIds) {
        if (studentIds == null || studentIds.isEmpty()) {
            return Collections.emptyMap();
        }
        Map<UUID, GroupCurriculum> curriculumByStudent = new HashMap<>();
        List<Student> students = studentRepository.findAllWithAcademicGroupByIdIn(studentIds);
        if (students != null) {
            for (Student s : students) {
                if (s != null && s.getId() != null) {
                    curriculumByStudent.put(s.getId(), GroupCurriculum.resolveForStudent(s, null));
                }
            }
        }
        return getLabSummariesForStudents(studentIds, curriculumByStudent);
    }

    @Transactional(readOnly = true)
    public Map<UUID, StudentLabSummary> getLabSummariesForStudents(
            Collection<UUID> studentIds,
            Map<UUID, GroupCurriculum> curriculumByStudent
    ) {
        if (studentIds == null || studentIds.isEmpty()) {
            return Collections.emptyMap();
        }
        List<StudentLab> allLabs = studentLabRepository.findAllByStudentIdIn(studentIds);
        List<LabScore> allLabScores = labScoreRepository.findAllByStudentIdIn(studentIds);

        Map<UUID, List<StudentLab>> labsByStudent = new HashMap<>();
        if (allLabs != null) {
            for (StudentLab lab : allLabs) {
                if (lab != null && lab.getStudent() != null && lab.getStudent().getId() != null) {
                    labsByStudent.computeIfAbsent(lab.getStudent().getId(), k -> new ArrayList<>()).add(lab);
                }
            }
        }

        Map<UUID, LabScore> labScoreByStudent = new HashMap<>();
        if (allLabScores != null) {
            for (LabScore ls : allLabScores) {
                if (ls != null && ls.getStudent() != null && ls.getStudent().getId() != null) {
                    labScoreByStudent.putIfAbsent(ls.getStudent().getId(), ls);
                }
            }
        }

        Map<UUID, StudentLabSummary> result = new HashMap<>(studentIds.size());
        for (UUID sid : studentIds) {
            if (sid == null) {
                continue;
            }
            GroupCurriculum curriculum = curriculumByStudent != null
                    ? curriculumByStudent.getOrDefault(sid, GroupCurriculum.DEFAULT)
                    : GroupCurriculum.DEFAULT;
            List<StudentLab> labs = labsByStudent.getOrDefault(sid, Collections.emptyList());
            LabScore ls = labScoreByStudent.get(sid);
            result.put(sid, new StudentLabSummary(
                    computeFinalLabScore(labs, ls, curriculum),
                    computeEligibility(labs, ls, curriculum)
            ));
        }
        return result;
    }

    private GroupCurriculum resolveCurriculumForStudent(UUID studentId) {
        if (studentId == null) {
            return GroupCurriculum.DEFAULT;
        }
        Optional<Student> withGroup = studentRepository.findByIdWithAcademicGroup(studentId);
        if (withGroup != null && withGroup.isPresent()) {
            return GroupCurriculum.resolveForStudent(withGroup.get(), null);
        }
        Optional<Student> fallback = studentRepository.findById(studentId);
        if (fallback != null && fallback.isPresent()) {
            return GroupCurriculum.resolveForStudent(fallback.get(), null);
        }
        return GroupCurriculum.DEFAULT;
    }

    private GroupCurriculum resolveCurriculumForStudent(Student student) {
        if (student == null) {
            return GroupCurriculum.DEFAULT;
        }
        if (student.getAcademicGroup() != null && org.hibernate.Hibernate.isInitialized(student.getAcademicGroup())) {
            return GroupCurriculum.resolve(student.getAcademicGroup());
        }
        return resolveCurriculumForStudent(student.getId());
    }

    private Optional<Student> findStudentWithGroupOptional(UUID studentId) {
        if (studentId == null) {
            return Optional.empty();
        }
        Optional<Student> withGroup = studentRepository.findByIdWithAcademicGroup(studentId);
        if (withGroup != null && withGroup.isPresent()) {
            return withGroup;
        }
        Optional<Student> fallback = studentRepository.findById(studentId);
        return fallback != null ? fallback : Optional.empty();
    }

    private List<StudentLab> filterActiveLabs(List<StudentLab> labs, GroupCurriculum curriculum) {
        if (labs == null || labs.isEmpty()) {
            return Collections.emptyList();
        }
        GroupCurriculum safe = curriculum != null ? curriculum : GroupCurriculum.DEFAULT;
        return labs.stream()
                .filter(l -> l != null && safe.hasLab(l.getLabNumber()))
                .toList();
    }

    private double computeFinalLabScore(List<StudentLab> labs, LabScore labScore, GroupCurriculum curriculum) {
        if (labScore != null && labScore.isManualScoreOverride()) {
            return roundToTwoDecimals((double) labScore.getScore());
        }
        if (labs != null && !labs.isEmpty()) {
            GroupCurriculum safe = curriculum != null ? curriculum : GroupCurriculum.DEFAULT;
            double allSum = roundToTwoDecimals(labs.stream().mapToDouble(StudentLab::getScore).sum());
            double activeSum = roundToTwoDecimals(
                    filterActiveLabs(labs, safe).stream().mapToDouble(StudentLab::getScore).sum()
            );
            if (labScore != null
                    && labScore.getScore() != (int) Math.round(allSum)
                    && labScore.getScore() != (int) Math.round(activeSum)) {
                return roundToTwoDecimals((double) labScore.getScore());
            }
            return Math.max(0.0, activeSum);
        }
        return labScore != null
                ? roundToTwoDecimals((double) labScore.getScore())
                : 0.0;
    }

    private boolean computeEligibility(List<StudentLab> labs, LabScore labScore, GroupCurriculum curriculum) {
        if (labScore != null && labScore.isManualEligibilityOverride()) {
            return labScore.isEligible();
        }
        if (labs != null && !labs.isEmpty()) {
            GroupCurriculum safe = curriculum != null ? curriculum : GroupCurriculum.DEFAULT;
            return areAllLabsAccepted(labs, safe.labsCount());
        }
        return labScore != null && labScore.isEligible();
    }

    private boolean areAllLabsAccepted(List<StudentLab> labs, int labsCount) {
        if (labs == null || labs.isEmpty() || labsCount <= 0) {
            return false;
        }
        Set<Integer> acceptedLabNumbers = labs.stream()
                .filter(StudentLab::isAccepted)
                .map(StudentLab::getLabNumber)
                .collect(Collectors.toSet());
        for (int i = 1; i <= labsCount; i++) {
            if (!acceptedLabNumbers.contains(i)) {
                return false;
            }
        }
        return true;
    }

    @Transactional(readOnly = true)
    public double calculateTotalLabScore(UUID studentId) {
        return getFinalLabScore(studentId);
    }

    @Transactional(readOnly = true)
    public int getLabScore(UUID studentId) {
        return (int) Math.round(getFinalLabScore(studentId));
    }

    /**
     * Checks if all 8 laboratory works are accepted.
     * Criteria for acceptance of each lab:
     * - >= 40% raw score (raw_score >= 0.40 * max_raw_score)
     * - >= 50% individual defense score (defense_score >= 0.50 * max_defense_score)
     */
    @Transactional(readOnly = true)
    public boolean isEligible(UUID studentId) {
        return isEligible(studentId, resolveCurriculumForStudent(studentId));
    }

    @Transactional(readOnly = true)
    public boolean isEligible(UUID studentId, GroupCurriculum curriculum) {
        GroupCurriculum safeCurriculum = curriculum != null ? curriculum : GroupCurriculum.DEFAULT;
        List<StudentLab> labs = studentLabRepository.findAllByStudentId(studentId);
        LabScore labScore = labScoreRepository.findByStudentId(studentId).orElse(null);
        return computeEligibility(labs, labScore, safeCurriculum);
    }

    @Transactional(readOnly = true)
    public boolean checkEligibility(UUID studentId) {
        return isEligible(studentId);
    }

    @Transactional(readOnly = true)
    public boolean isAdmitted(UUID studentId) {
        return isEligible(studentId);
    }

    /**
     * Records or updates a laboratory work score and computes acceptance status.
     */
    @Transactional
    public void recordLab(UUID studentId, int labNumber, double rawScore, double maxRawScore,
                          double defenseScore, double maxDefenseScore, double penaltyCoefficient) {
        recordLab(studentId, labNumber, rawScore, maxRawScore, defenseScore, maxDefenseScore, penaltyCoefficient, true);
    }

    @Transactional
    public void recordLab(UUID studentId, int labNumber, double rawScore, double maxRawScore,
                          double defenseScore, double maxDefenseScore, double penaltyCoefficient, boolean recordHistory) {
        recordLab(studentId, labNumber, rawScore, maxRawScore, defenseScore, maxDefenseScore, penaltyCoefficient, recordHistory, true);
    }

    @Transactional
    public void recordLab(UUID studentId, int labNumber, double rawScore, double maxRawScore,
                          double defenseScore, double maxDefenseScore, double penaltyCoefficient, boolean recordHistory, boolean notify) {
        Optional<Student> studentOpt = findStudentWithGroupOptional(studentId);
        GroupCurriculum curriculum = studentOpt
                .map(s -> GroupCurriculum.resolveForStudent(s, null))
                .orElse(GroupCurriculum.DEFAULT);
        LabSpec spec = getLabSpec(labNumber, curriculum);
        Student student = studentOpt
                .orElseThrow(() -> new IllegalArgumentException("Student not found"));

        if (maxRawScore <= 0 && maxDefenseScore <= 0) {
            maxRawScore = spec.maxRawScore();
            maxDefenseScore = spec.maxDefenseScore();
        }

        maxRawScore = Math.max(0.0, maxRawScore);
        maxDefenseScore = Math.max(0.0, maxDefenseScore);
        rawScore = Math.max(0.0, maxRawScore > 0 ? Math.min(rawScore, maxRawScore) : rawScore);
        defenseScore = Math.max(0.0, maxDefenseScore > 0 ? Math.min(defenseScore, maxDefenseScore) : defenseScore);
        penaltyCoefficient = Math.max(0.0, Math.min(penaltyCoefficient, 1.0));

        double maxTotal = maxRawScore + maxDefenseScore;
        double totalRaw = rawScore + defenseScore;
        double calculatedScore = totalRaw * penaltyCoefficient;
        if (maxTotal > 0) {
            calculatedScore = Math.max(0.0, Math.min(calculatedScore, maxTotal));
        }

        boolean defensePassed = (maxDefenseScore <= 0) || (defenseScore >= 0.50 * maxDefenseScore);
        if (!defensePassed) {
            calculatedScore = Math.min(calculatedScore, 0.60 * maxTotal);
        }

        calculatedScore = roundToTwoDecimals(calculatedScore);

        boolean rawPassed = (maxRawScore <= 0 || rawScore >= 0.40 * maxRawScore) &&
                            (maxTotal <= 0 || totalRaw >= 0.40 * maxTotal);
        boolean accepted = rawPassed && defensePassed;

        Optional<StudentLab> existingOpt = studentLabRepository.findByStudentIdAndLabNumber(studentId, labNumber);
        double oldScore = existingOpt.map(StudentLab::getScore).orElse(0.0);
        boolean oldAccepted = existingOpt.map(StudentLab::isAccepted).orElse(false);

        StudentLab lab = existingOpt
                .orElseGet(() -> StudentLab.builder().student(student).labNumber(labNumber).build());

        lab.setRawScore(rawScore);
        lab.setMaxRawScore(maxRawScore);
        lab.setDefenseScore(defenseScore);
        lab.setMaxDefenseScore(maxDefenseScore);
        lab.setPenaltyCoefficient(penaltyCoefficient);
        lab.setAccepted(accepted);
        lab.setScore(calculatedScore);

        studentLabRepository.save(lab);
        boolean scoreChanged = existingOpt.isEmpty() || Math.abs(oldScore - calculatedScore) >= 0.005;
        boolean acceptedChanged = oldAccepted != accepted;
        if (recordHistory) {
            ActorInfo actor = resolveCurrentActor();
            String reason = String.format(
                    Locale.US,
                    "Выполнение %.2f/%.2f, защита %.2f/%.2f, коэфф. %.2f",
                    rawScore, maxRawScore, defenseScore, maxDefenseScore, penaltyCoefficient
            );
            recordLabHistory(
                    student,
                    labNumber,
                    LabHistorySource.DEFENSE,
                    oldScore,
                    calculatedScore,
                    calculatedScore - oldScore,
                    oldAccepted,
                    accepted,
                    reason,
                    actor.userId(),
                    actor.displayName()
            );
        }
        if (notify && (scoreChanged || acceptedChanged)) {
            String title = "Обновлена лабораторная №" + labNumber + ": " + formatLabScore(calculatedScore)
                    + (accepted ? " (зачтена)" : "");
            String body = scoreChanged
                    ? "Было " + formatLabScore(oldScore) + " → стало " + formatLabScore(calculatedScore)
                            + (accepted ? ", зачтена" : ", не зачтена")
                    : (accepted ? "Лабораторная зачтена" : "Зачёт снят");
            publishLabNotification(student, title, body);
        }
        updateAggregatedLabScore(student);
        broadcastAfterBulkUpdate();
    }

    @Transactional
    public void recordLab(UUID studentId, int labNumber, double rawScore, double defenseScore, double penaltyCoefficient) {
        recordLab(studentId, labNumber, rawScore, defenseScore, penaltyCoefficient, true);
    }

    @Transactional
    public void recordLab(UUID studentId, int labNumber, double rawScore, double defenseScore,
                          double penaltyCoefficient, boolean recordHistory) {
        recordLab(studentId, labNumber, rawScore, defenseScore, penaltyCoefficient, recordHistory, true);
    }

    @Transactional
    public void recordLab(UUID studentId, int labNumber, double rawScore, double defenseScore,
                          double penaltyCoefficient, boolean recordHistory, boolean notify) {
        GroupCurriculum curriculum = resolveCurriculumForStudent(studentId);
        LabSpec spec = getLabSpec(labNumber, curriculum);
        recordLab(studentId, labNumber, rawScore, spec.maxRawScore(), defenseScore, spec.maxDefenseScore(), penaltyCoefficient, recordHistory, notify);
    }

    public static boolean isSummaryScoreAccepted(double clampedScore, LabSpec spec) {
        if (spec == null || spec.maxTotal() <= 0) {
            return false;
        }
        return clampedScore + 1e-9 >= 0.40 * spec.maxTotal();
    }

    @Transactional
    public void recordLab(UUID studentId, int labNumber, double score, boolean accepted) {
        recordLab(studentId, labNumber, score, accepted, LabHistorySource.GRADEBOOK, "Обновление оценки в ведомости");
    }

    @Transactional
    public void recordLab(UUID studentId, int labNumber, double score, boolean accepted,
                          LabHistorySource source, String reason) {
        Optional<Student> studentOpt = findStudentWithGroupOptional(studentId);
        GroupCurriculum curriculum = studentOpt
                .map(s -> GroupCurriculum.resolveForStudent(s, null))
                .orElse(GroupCurriculum.DEFAULT);
        LabSpec spec = getLabSpec(labNumber, curriculum);
        Student student = studentOpt
                .orElseThrow(() -> new IllegalArgumentException("Student not found"));

        Optional<StudentLab> existingOpt = studentLabRepository.findByStudentIdAndLabNumber(studentId, labNumber);
        double oldScore = existingOpt.map(StudentLab::getScore).orElse(0.0);
        boolean oldAccepted = existingOpt.map(StudentLab::isAccepted).orElse(false);

        StudentLab lab = existingOpt
                .orElseGet(() -> StudentLab.builder().student(student).labNumber(labNumber).build());

        double maxRaw = lab.getMaxRawScore() > 0 ? lab.getMaxRawScore() : spec.maxRawScore();
        double maxDef = lab.getMaxDefenseScore() > 0 ? lab.getMaxDefenseScore() : spec.maxDefenseScore();
        lab.setMaxRawScore(maxRaw);
        lab.setMaxDefenseScore(maxDef);

        double maxTotal = maxRaw + maxDef;
        double clampedScore = roundToTwoDecimals(Math.max(0.0, maxTotal > 0 ? Math.min(score, maxTotal) : score));
        double ratio = maxTotal > 0 ? (clampedScore / maxTotal) : 0.0;
        double recalculatedRaw = roundToTwoDecimals(maxRaw * ratio);
        double recalculatedDefense = roundToTwoDecimals(
                Math.min(maxDef, Math.max(0.0, clampedScore - recalculatedRaw))
        );

        lab.setRawScore(recalculatedRaw);
        lab.setDefenseScore(recalculatedDefense);
        lab.setPenaltyCoefficient(1.0);
        lab.setScore(clampedScore);
        lab.setAccepted(accepted);
        studentLabRepository.save(lab);

        boolean scoreChanged = existingOpt.isEmpty() || Math.abs(oldScore - clampedScore) >= 0.005;
        boolean acceptedChanged = oldAccepted != accepted;

        ActorInfo actor = resolveCurrentActor();
        recordLabHistory(
                student,
                labNumber,
                source != null ? source : LabHistorySource.GRADEBOOK,
                oldScore,
                clampedScore,
                clampedScore - oldScore,
                oldAccepted,
                accepted,
                reason,
                actor.userId(),
                actor.displayName()
        );
        if (scoreChanged || acceptedChanged) {
            String title = "Обновлена лабораторная №" + labNumber + ": " + formatLabScore(clampedScore)
                    + (accepted ? " (зачтена)" : "");
            String body = (reason != null && !reason.isBlank() ? reason.trim() + " · " : "")
                    + "Было " + formatLabScore(oldScore) + " → стало " + formatLabScore(clampedScore);
            publishLabNotification(student, title, body);
        }

        updateAggregatedLabScore(student);
        broadcastAfterBulkUpdate();
    }

    @Transactional
    public void setEligibility(UUID studentId, boolean isEligible) {
        Student student = findStudentWithGroupOptional(studentId)
                .orElseThrow(() -> new IllegalArgumentException("Student not found"));
        GroupCurriculum curriculum = GroupCurriculum.resolveForStudent(student, null);
        Optional<LabScore> existingLabScoreOpt = labScoreRepository.findByStudentId(studentId);
        boolean oldEligible = existingLabScoreOpt.map(LabScore::isEligible).orElse(false);
        List<StudentLab> existingLabs = studentLabRepository.findAllByStudentId(studentId);
        ActorInfo actor = resolveCurrentActor();
        int changedLabs = 0;
        if (existingLabs != null && !existingLabs.isEmpty()) {
            Map<Integer, StudentLab> byNum = existingLabs.stream()
                    .collect(Collectors.toMap(StudentLab::getLabNumber, l -> l, (a, b) -> b));
            for (int i = 1; i <= curriculum.labsCount(); i++) {
                LabSpec spec = getLabSpec(i, curriculum);
                StudentLab sl = byNum.get(i);
                boolean prevAccepted = sl != null && sl.isAccepted();
                double curScore = sl != null ? sl.getScore() : 0.0;
                if (sl == null && isEligible) {
                    sl = StudentLab.builder()
                            .student(student)
                            .labNumber(i)
                            .maxRawScore(spec.maxRawScore())
                            .maxDefenseScore(spec.maxDefenseScore())
                            .isAccepted(true)
                            .score(0.0)
                            .build();
                } else if (sl != null) {
                    sl.setAccepted(isEligible);
                }
                if (sl != null) {
                    studentLabRepository.save(sl);
                    if (prevAccepted != isEligible) {
                        changedLabs++;
                        recordLabHistory(
                                student,
                                i,
                                isEligible ? LabHistorySource.ADMIN_CREDIT : LabHistorySource.ADMIN_REVOKE,
                                curScore,
                                curScore,
                                0.0,
                                prevAccepted,
                                isEligible,
                                isEligible ? "Массовое подтверждение зачёта (допуск)" : "Массовое снятие зачёта (допуск)",
                                actor.userId(),
                                actor.displayName()
                        );
                    }
                }
            }
        }
        LabScore labScore = existingLabScoreOpt
                .orElseGet(() -> LabScore.builder().student(student).build());
        labScore.setEligible(isEligible);
        labScore.setManualEligibilityOverride(true);
        labScoreRepository.save(labScore);
        if (oldEligible != isEligible || changedLabs > 0) {
            String title = isEligible
                    ? "Получен допуск по лабораторным работам"
                    : "Допуск по лабораторным работам снят";
            String body = changedLabs > 0
                    ? "Изменён статус лабораторных работ: " + changedLabs
                    : (isEligible ? "Преподаватель подтвердил допуск" : "Преподаватель снял допуск");
            publishLabNotification(student, title, body);
        }
        broadcastAfterBulkUpdate();
    }

    public void updateAggregatedLabScore(Student student) {
        GroupCurriculum curriculum = resolveCurriculumForStudent(student);
        List<StudentLab> labs = studentLabRepository.findAllByStudentId(student.getId());
        double totalScore = filterActiveLabs(labs, curriculum).stream().mapToDouble(StudentLab::getScore).sum();
        totalScore = roundToTwoDecimals(Math.max(0.0, Math.min(totalScore, curriculum.maxLabScore())));

        LabScore labScore = labScoreRepository.findByStudentId(student.getId())
                .orElseGet(() -> LabScore.builder().student(student).build());
        labScore.setScore((int) Math.round(totalScore));
        labScore.setManualScoreOverride(false);
        if (!labScore.isManualEligibilityOverride()) {
            labScore.setEligible(areAllLabsAccepted(labs, curriculum.labsCount()));
        }
        labScoreRepository.save(labScore);
    }

    @Transactional
    public void recalculateAggregatedLabScoresForGroup(UUID groupId) {
        if (groupId == null) {
            return;
        }
        List<Student> students = studentRepository.findByAcademicGroupId(groupId);
        if (students == null || students.isEmpty()) {
            return;
        }
        for (Student student : students) {
            if (student == null || student.getId() == null) {
                continue;
            }
            GroupCurriculum curriculum = GroupCurriculum.resolveForStudent(student, null);
            List<StudentLab> labs = studentLabRepository.findAllByStudentId(student.getId());
            Optional<LabScore> existingOpt = labScoreRepository.findByStudentId(student.getId());
            if ((labs == null || labs.isEmpty()) && existingOpt.isEmpty()) {
                continue;
            }
            LabScore labScore = existingOpt.orElseGet(() -> LabScore.builder().student(student).build());
            boolean changed = false;
            if (!labScore.isManualScoreOverride()) {
                double activeSum = filterActiveLabs(labs, curriculum).stream().mapToDouble(StudentLab::getScore).sum();
                int nextScore = (int) Math.round(roundToTwoDecimals(Math.max(0.0, Math.min(activeSum, curriculum.maxLabScore()))));
                if (existingOpt.isEmpty() || labScore.getScore() != nextScore) {
                    labScore.setScore(nextScore);
                    changed = true;
                }
            }
            if (!labScore.isManualEligibilityOverride()) {
                boolean nextEligible = areAllLabsAccepted(labs, curriculum.labsCount());
                if (existingOpt.isEmpty() || labScore.isEligible() != nextEligible) {
                    labScore.setEligible(nextEligible);
                    changed = true;
                }
            }
            if (changed) {
                labScoreRepository.save(labScore);
            }
        }
    }

    @Transactional
    public void setScore(UUID studentId, int score, String reason, UUID adminUserId) {
        Optional<LabScore> existingOpt = labScoreRepository.findByStudentId(studentId);
        boolean eligible;
        boolean manualEligibilityOverride;
        if (existingOpt.isPresent()) {
            LabScore existing = existingOpt.get();
            eligible = existing.isEligible();
            manualEligibilityOverride = existing.isManualEligibilityOverride();
        } else {
            GroupCurriculum curriculum = resolveCurriculumForStudent(studentId);
            List<StudentLab> existingLabs = studentLabRepository.findAllByStudentId(studentId);
            eligible = areAllLabsAccepted(existingLabs, curriculum.labsCount());
            manualEligibilityOverride = false;
        }
        saveManualScore(studentId, score, eligible, manualEligibilityOverride, reason, adminUserId);
    }

    @Transactional
    public void setScore(UUID studentId, int score, boolean isEligible, String reason, UUID adminUserId) {
        saveManualScore(studentId, score, isEligible, true, reason, adminUserId);
    }

    private void saveManualScore(UUID studentId, int score, boolean isEligible,
                                 boolean manualEligibilityOverride, String reason, UUID adminUserId) {
        Student student = findStudentWithGroupOptional(studentId)
                .orElseThrow(() -> new IllegalArgumentException("Student not found"));
        GroupCurriculum curriculum = GroupCurriculum.resolveForStudent(student, null);
        int maxLabScore = Math.max(1, (int) Math.round(curriculum.maxLabScore()));
        int clampedScore = Math.max(0, Math.min(score, maxLabScore));

        Optional<LabScore> existingScoreOpt = labScoreRepository.findByStudentId(studentId);
        int oldScore = existingScoreOpt.map(LabScore::getScore).orElse(0);
        boolean oldEligible = existingScoreOpt.map(LabScore::isEligible).orElse(false);

        LabScore labScore = existingScoreOpt.orElseGet(() -> LabScore.builder().student(student).build());
        labScore.setScore(clampedScore);
        labScore.setManualScoreOverride(true);
        labScore.setEligible(isEligible);
        labScore.setManualEligibilityOverride(manualEligibilityOverride);

        labScoreRepository.save(labScore);

        LabScoreHistory history = LabScoreHistory.builder()
                .student(student)
                .oldScore(oldScore)
                .newScore(clampedScore)
                .changedByUserId(adminUserId)
                .reason(reason != null && !reason.isBlank() ? reason : "Manual update")
                .build();
        labScoreHistoryRepository.save(history);
        if (auditService != null) {
            AuditActor actor = resolveAuditActor(adminUserId);
            auditService.logEvent(
                    adminUserId,
                    actor.username(),
                    actor.role(),
                    "LAB_SCORE_UPDATE",
                    "STUDENT:" + studentId,
                    String.valueOf(oldScore),
                    String.valueOf(clampedScore),
                    null
            );
        }
        if (existingScoreOpt.isEmpty() || oldScore != clampedScore || oldEligible != isEligible) {
            String title = (existingScoreOpt.isEmpty() || oldScore != clampedScore)
                    ? "Изменён балл за лабораторные: " + oldScore + " → " + clampedScore
                    : (isEligible ? "Получен допуск по лабораторным работам" : "Допуск по лабораторным работам снят");
            String body = (reason != null && !reason.isBlank()) ? reason.trim() : null;
            publishLabNotification(student, title, body);
        }
        broadcastAfterBulkUpdate();
    }

    private record AuditActor(String username, String role) {
    }

    private AuditActor resolveAuditActor(UUID adminUserId) {
        if (adminUserId != null && userRepository != null) {
            Optional<com.arcx.ctfplatform.users.entity.User> userOpt = userRepository.findById(adminUserId);
            if (userOpt.isPresent()) {
                com.arcx.ctfplatform.users.entity.User actor = userOpt.get();
                return new AuditActor(
                        actor.getUsername(),
                        actor.getRole() != null ? actor.getRole().name() : null
                );
            }
        }
        org.springframework.security.core.Authentication auth =
                org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof com.arcx.ctfplatform.users.entity.User principal) {
            return new AuditActor(
                    principal.getUsername(),
                    principal.getRole() != null ? principal.getRole().name() : null
            );
        }
        return new AuditActor("UNKNOWN", null);
    }

    @Transactional
    public LabScoreImportReport importLabScores(InputStream csvStream, UUID adminUserId) {
        setSuppressBroadcast(true);
        int updatedCount = 0;
        int skippedCount = 0;
        List<String> errors = new ArrayList<>();
        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(csvStream, java.nio.charset.StandardCharsets.UTF_8))) {
            String line;
            int lineNumber = 0;
            while ((line = reader.readLine()) != null) {
                lineNumber++;
                if (lineNumber == 1 && line.startsWith("\uFEFF")) {
                    line = line.substring(1);
                }
                if (line.trim().isEmpty()) {
                    continue;
                }
                String[] parts = line.split("[,;]", -1);
                if (lineNumber == 1 && parts.length >= 2 && parts[1].trim().chars().anyMatch(Character::isLetter)) {
                    continue; // Skip text header row
                }
                if (parts.length < 2) {
                    skippedCount++;
                    errors.add("Строка " + lineNumber + ": ожидаются шифр студента и баллы");
                    continue;
                }
                String studentCode = parts[0].replace("\uFEFF", "").trim();
                String rawScore = parts[1].trim();
                int score;
                try {
                    score = Integer.parseInt(rawScore);
                } catch (NumberFormatException e) {
                    skippedCount++;
                    errors.add("Строка " + lineNumber + ": некорректный балл '" + rawScore + "' для студента '" + studentCode + "'");
                    continue;
                }

                if (score < 0) {
                    skippedCount++;
                    errors.add("Строка " + lineNumber + ": отрицательный балл (" + score + ") для студента '" + studentCode + "'");
                    continue;
                }

                Optional<Student> studentOpt = studentRepository.findByStudentCode(studentCode);
                if (studentOpt.isEmpty()) {
                    skippedCount++;
                    errors.add("Строка " + lineNumber + ": студент '" + studentCode + "' не найден");
                    continue;
                }

                setScore(studentOpt.get().getId(), score, "CSV Import", adminUserId);
                updatedCount++;
            }
            return new LabScoreImportReport(updatedCount, skippedCount, errors);
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalArgumentException("Failed to import CSV: " + e.getMessage(), e);
        } finally {
            setSuppressBroadcast(false);
            if (updatedCount > 0) {
                broadcastAfterBulkUpdate();
            }
        }
    }

    @Transactional(readOnly = true)
    public double calculateV1(UUID studentId, String scopeType, UUID scopeId) {
        Student student = studentRepository.findById(studentId)
                .orElseThrow(() -> new IllegalArgumentException("Student not found"));
        if (student.getStatus() == com.arcx.ctfplatform.academic.entity.StudentStatus.DISQUALIFIED) {
            return 0.0;
        }

        double exactScore = getFinalLabScore(student.getId());
        if (exactScore <= 0.0) {
            return 0.0;
        }
        return roundToTwoDecimals(Math.min(
                Math.max(exactScore / com.arcx.ctfplatform.academic.service.StudentScoreCalculator.MAX_LAB_SCORE, 0.0),
                1.0
        ));
    }

    @Transactional(readOnly = true)
    public Optional<LabScoreResponse> getLabScoreForStudent(UUID studentId, String scopeType, UUID scopeId) {
        if (studentId == null) {
            return Optional.empty();
        }
        Optional<Student> studentOpt = studentRepository.findById(studentId);
        if (studentOpt.isEmpty()) {
            return Optional.empty();
        }
        Student student = studentOpt.get();
        if (scopeType != null && scopeId != null) {
            if ("GROUP".equalsIgnoreCase(scopeType) && !scopeId.equals(student.getGroupId())) {
                return Optional.empty();
            }
            if ("FLOW".equalsIgnoreCase(scopeType)
                    && (student.getAcademicGroup() == null || !scopeId.equals(student.getAcademicGroup().getStreamId()))) {
                return Optional.empty();
            }
        }
        double exactScore = getFinalLabScore(student.getId());
        return Optional.of(toLabScoreResponse(student, exactScore));
    }

    @Transactional(readOnly = true)
    public List<LabScoreResponse> getAllLabScores(String scopeType, UUID scopeId) {
        List<Student> allStudents = studentRepository.findAll();
        if (!allStudents.isEmpty()) {
            if (scopeType != null && scopeId != null) {
                if ("GROUP".equalsIgnoreCase(scopeType)) {
                    allStudents = allStudents.stream()
                            .filter(s -> scopeId.equals(s.getGroupId()))
                            .toList();
                } else if ("FLOW".equalsIgnoreCase(scopeType)) {
                    allStudents = allStudents.stream()
                            .filter(s -> s.getAcademicGroup() != null && scopeId.equals(s.getAcademicGroup().getStreamId()))
                            .toList();
                }
            }
            List<UUID> studentIds = allStudents.stream().map(Student::getId).toList();
            Map<UUID, StudentLabSummary> summaries = getLabSummariesForStudents(studentIds);
            List<LabScoreResponse> responses = allStudents.stream()
                    .map(student -> {
                        StudentLabSummary summary = summaries.get(student.getId());
                        double exactScore = summary != null ? summary.finalScore() : getFinalLabScore(student.getId());
                        return toLabScoreResponse(student, exactScore);
                    })
                    .collect(Collectors.toCollection(ArrayList::new));
            sortLabScoresAlphabetically(responses);
            return responses;
        }

        List<LabScore> scores = labScoreRepository.findAll();
        List<LabScoreResponse> responses = scores.stream()
                .map(score -> {
                    double v1 = roundToTwoDecimals(Math.min(Math.max(score.getScore() / 143.0, 0.0), 1.0));
                    String studentName = score.getStudent().getFullName();
                    if (studentName == null || studentName.isBlank()) {
                        studentName = score.getStudent().getFirstName() + " " + score.getStudent().getLastName();
                    }
                    String groupName = score.getStudent().getAcademicGroup() != null ? score.getStudent().getAcademicGroup().getName() : "";
                    String statusStr = score.getStudent().getStatus() != null ? score.getStudent().getStatus().name().toLowerCase() : "";

                    return LabScoreResponse.builder()
                            .studentId(score.getStudent().getId())
                            .studentCode(score.getStudent().getStudentCode())
                            .studentName(studentName)
                            .groupName(groupName)
                            .status(statusStr)
                            .score(score.getScore())
                            .v1Coefficient(v1)
                            .build();
                })
                .collect(Collectors.toCollection(ArrayList::new));
        sortLabScoresAlphabetically(responses);
        return responses;
    }

    private void sortLabScoresAlphabetically(List<LabScoreResponse> responses) {
        Collator collator = Collator.getInstance(Locale.forLanguageTag("ru-RU"));
        collator.setStrength(Collator.SECONDARY);
        responses.sort(
                Comparator.comparing((LabScoreResponse r) -> {
                            String name = r.studentName();
                            return name != null ? name.trim() : "";
                        }, collator)
                        .thenComparing(LabScoreResponse::studentId, Comparator.nullsLast(Comparator.naturalOrder()))
        );
    }

    private LabScoreResponse toLabScoreResponse(Student student, double exactScore) {
        int roundedScore = (int) Math.round(exactScore);
        double v1 = roundToTwoDecimals(Math.min(Math.max(exactScore / 143.0, 0.0), 1.0));
        String studentName = student.getFullName();
        if (studentName == null || studentName.isBlank()) {
            studentName = (student.getFirstName() != null ? student.getFirstName() : "") + " "
                    + (student.getLastName() != null ? student.getLastName() : "");
        }
        String groupName = student.getAcademicGroup() != null ? student.getAcademicGroup().getName() : "";
        String statusStr = student.getStatus() != null ? student.getStatus().name().toLowerCase() : "";

        return LabScoreResponse.builder()
                .studentId(student.getId())
                .studentCode(student.getStudentCode())
                .studentName(studentName.trim())
                .groupName(groupName)
                .status(statusStr)
                .score(roundedScore)
                .v1Coefficient(v1)
                .build();
    }
}
