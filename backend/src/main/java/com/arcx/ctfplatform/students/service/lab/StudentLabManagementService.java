package com.arcx.ctfplatform.students.service.lab;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.model.GroupCurriculum;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.common.response.BulkActionResponse;
import com.arcx.ctfplatform.notifications.entity.NotificationType;
import com.arcx.ctfplatform.notifications.event.NotificationEvent;
import com.arcx.ctfplatform.students.dto.lab.AdminStudentLabSummaryDto;
import com.arcx.ctfplatform.students.dto.lab.LabBulkCreditRequest;
import com.arcx.ctfplatform.students.dto.lab.LabDetailItemDto;
import com.arcx.ctfplatform.students.dto.lab.LabHistoryEntryDto;
import com.arcx.ctfplatform.students.dto.lab.StudentLabsOverviewDto;
import com.arcx.ctfplatform.students.entity.lab.LabHistorySource;
import com.arcx.ctfplatform.students.entity.lab.LabScore;
import com.arcx.ctfplatform.students.entity.lab.StudentLab;
import com.arcx.ctfplatform.students.entity.lab.StudentLabHistory;
import com.arcx.ctfplatform.students.repository.lab.LabScoreRepository;
import com.arcx.ctfplatform.students.repository.lab.StudentLabHistoryRepository;
import com.arcx.ctfplatform.students.repository.lab.StudentLabRepository;
import java.text.Collator;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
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
public class StudentLabManagementService {

    public static final double MAX_TOTAL_SCORE = 143.0;

    private final StudentRepository studentRepository;
    private final StudentLabRepository studentLabRepository;
    private final LabScoreRepository labScoreRepository;
    private final StudentLabHistoryRepository studentLabHistoryRepository;
    private final LabScoreService labScoreService;

    @Autowired(required = false)
    private AuditService auditService;

    @Autowired(required = false)
    private ApplicationEventPublisher eventPublisher;

    public void setAuditService(AuditService auditService) {
        this.auditService = auditService;
    }

    public void setEventPublisher(ApplicationEventPublisher eventPublisher) {
        this.eventPublisher = eventPublisher;
    }

    public static String resolveLabStatus(double score, boolean accepted) {
        if (accepted) {
            return "accepted";
        }
        return score > 0.0 ? "needs_confirm" : "not_started";
    }

    @Transactional(readOnly = true)
    public StudentLabsOverviewDto getStudentLabsOverviewForStudent(UUID studentId) {
        return buildOverview(studentId, true);
    }

    @Transactional(readOnly = true)
    public StudentLabsOverviewDto getStudentLabsOverviewForAdmin(UUID studentId) {
        return buildOverview(studentId, false);
    }

    @Transactional(readOnly = true)
    public List<AdminStudentLabSummaryDto> getAdminStudentsSummary(UUID groupId) {
        List<Student> students = studentRepository.findAllWithAcademicGroup();
        if (students == null || students.isEmpty()) {
            return List.of();
        }
        if (groupId != null) {
            students = students.stream()
                    .filter(s -> groupId.equals(s.getGroupId()))
                    .toList();
        }
        if (students.isEmpty()) {
            return List.of();
        }

        List<UUID> studentIds = students.stream().map(Student::getId).toList();
        Map<UUID, List<StudentLab>> labsByStudent = groupLabsByStudent(studentLabRepository.findAllByStudentIdIn(studentIds));
        Map<UUID, LabScore> labScoresByStudent = mapLabScoresByStudent(labScoreRepository.findAllByStudentIdIn(studentIds));

        List<AdminStudentLabSummaryDto> summaries = new ArrayList<>(students.size());
        for (Student s : students) {
            GroupCurriculum curriculum = GroupCurriculum.resolveForStudent(s, null);
            List<StudentLab> labs = labsByStudent.getOrDefault(s.getId(), Collections.emptyList());
            LabScore ls = labScoresByStudent.get(s.getId());
            Map<Integer, StudentLab> byNum = indexLabsByNumber(labs);

            int acceptedCount = 0;
            int pendingCount = 0;
            int notStartedCount = 0;
            List<AdminStudentLabSummaryDto.LabCellSummary> cells = new ArrayList<>(curriculum.labsCount());
            for (int num = 1; num <= curriculum.labsCount(); num++) {
                LabScoreService.LabSpec spec = LabScoreService.getLabSpec(num, curriculum);
                StudentLab sl = byNum.get(num);
                double score = sl != null ? LabScoreService.roundToTwoDecimals(sl.getScore()) : 0.0;
                boolean accepted = sl != null && sl.isAccepted();
                String status = resolveLabStatus(score, accepted);
                if ("accepted".equals(status)) {
                    acceptedCount++;
                } else if ("needs_confirm".equals(status)) {
                    pendingCount++;
                } else {
                    notStartedCount++;
                }
                cells.add(new AdminStudentLabSummaryDto.LabCellSummary(num, score, spec.maxTotal(), accepted, status));
            }

            double totalScore = computeTotalScore(labs, ls, curriculum);
            double maxLabScore = curriculum.maxLabScore() > 0.0 ? curriculum.maxLabScore() : MAX_TOTAL_SCORE;
            double lPercent = LabScoreService.roundToTwoDecimals(Math.min(100.0, Math.max(0.0, (totalScore / maxLabScore) * 100.0)));
            boolean eligible = computeEligibility(labs, ls, curriculum.labsCount());

            summaries.add(new AdminStudentLabSummaryDto(
                    s.getId(),
                    resolveFullName(s),
                    s.getStudentCode(),
                    s.getGroupId(),
                    resolveGroupName(s),
                    resolveStudentStatus(s),
                    totalScore,
                    lPercent,
                    acceptedCount,
                    pendingCount,
                    notStartedCount,
                    eligible,
                    cells
            ));
        }

        Collator collator = Collator.getInstance(Locale.forLanguageTag("ru-RU"));
        collator.setStrength(Collator.SECONDARY);
        summaries.sort(
                Comparator.comparing((AdminStudentLabSummaryDto dto) -> dto.fullName() != null ? dto.fullName().trim() : "", collator)
                        .thenComparing(AdminStudentLabSummaryDto::studentId, Comparator.nullsLast(Comparator.naturalOrder()))
        );
        return summaries;
    }

    @Transactional
    public StudentLabsOverviewDto updateLabCredit(UUID studentId, int labNumber, boolean accepted, String reason) {
        Student student = loadStudentOrThrow(studentId);
        GroupCurriculum curriculum = GroupCurriculum.resolveForStudent(student, null);
        LabScoreService.LabSpec spec = LabScoreService.getLabSpec(labNumber, curriculum);
        LabScoreService.ActorInfo actor = labScoreService.resolveCurrentActor();

        StudentLab lab = studentLabRepository.findByStudentIdAndLabNumber(studentId, labNumber)
                .orElseGet(() -> StudentLab.builder()
                        .student(student)
                        .labNumber(labNumber)
                        .maxRawScore(spec.maxRawScore())
                        .maxDefenseScore(spec.maxDefenseScore())
                        .penaltyCoefficient(1.0)
                        .score(0.0)
                        .rawScore(0.0)
                        .defenseScore(0.0)
                        .isAccepted(false)
                        .build());

        boolean oldAccepted = lab.isAccepted();
        double currentScore = LabScoreService.roundToTwoDecimals(lab.getScore());
        lab.setAccepted(accepted);
        studentLabRepository.save(lab);

        List<StudentLab> allLabs = new ArrayList<>(safeList(studentLabRepository.findAllByStudentId(studentId)));
        if (allLabs.stream().noneMatch(l -> l.getLabNumber() == labNumber)) {
            allLabs.add(lab);
        }
        recalculateEligibilityAndSave(student, allLabs);

        String entryReason = (reason != null && !reason.isBlank())
                ? reason.trim()
                : (accepted ? "Подтверждение зачёта преподавателем" : "Снятие зачёта преподавателем");
        labScoreService.recordLabHistory(
                student,
                labNumber,
                accepted ? LabHistorySource.ADMIN_CREDIT : LabHistorySource.ADMIN_REVOKE,
                currentScore,
                currentScore,
                0.0,
                oldAccepted,
                accepted,
                entryReason,
                actor.userId(),
                actor.displayName()
        );

        logAudit(actor, "LAB_CREDIT_UPDATE", "STUDENT:" + studentId + ":LAB:" + labNumber,
                String.valueOf(oldAccepted), String.valueOf(accepted));
        if (oldAccepted != accepted) {
            publishLabNotification(
                    student,
                    accepted
                            ? "Лабораторная №" + labNumber + " зачтена"
                            : "Зачёт по лабораторной №" + labNumber + " снят",
                    entryReason
            );
        }
        labScoreService.broadcastAfterBulkUpdate();
        return buildOverview(studentId, false);
    }

    @Transactional
    public StudentLabsOverviewDto acceptAllScoredLabs(UUID studentId, String reason) {
        Student student = loadStudentOrThrow(studentId);
        GroupCurriculum curriculum = GroupCurriculum.resolveForStudent(student, null);
        LabScoreService.ActorInfo actor = labScoreService.resolveCurrentActor();
        List<StudentLab> allLabs = new ArrayList<>(safeList(studentLabRepository.findAllByStudentId(studentId)));
        Map<Integer, StudentLab> byNum = indexLabsByNumber(allLabs);

        String entryReason = (reason != null && !reason.isBlank())
                ? reason.trim()
                : "Массовое подтверждение зачётов по ЛР с баллами";

        int acceptedCount = 0;
        for (int num = 1; num <= curriculum.labsCount(); num++) {
            StudentLab lab = byNum.get(num);
            if (lab == null || lab.isAccepted() || lab.getScore() <= 0.0) {
                continue;
            }
            double score = LabScoreService.roundToTwoDecimals(lab.getScore());
            lab.setAccepted(true);
            studentLabRepository.save(lab);
            labScoreService.recordLabHistory(
                    student,
                    num,
                    LabHistorySource.ADMIN_CREDIT,
                    score,
                    score,
                    0.0,
                    false,
                    true,
                    entryReason,
                    actor.userId(),
                    actor.displayName()
            );
            acceptedCount++;
        }

        recalculateEligibilityAndSave(student, allLabs);
        logAudit(actor, "LAB_ACCEPT_ALL_SCORED", "STUDENT:" + studentId,
                null, "acceptedLabs=" + acceptedCount);
        if (acceptedCount > 0) {
            publishLabNotification(
                    student,
                    "Зачтено лабораторных работ: " + acceptedCount,
                    entryReason
            );
        }
        labScoreService.broadcastAfterBulkUpdate();
        return buildOverview(studentId, false);
    }

    private void recalculateEligibilityAndSave(Student student, List<StudentLab> labs) {
        GroupCurriculum curriculum = GroupCurriculum.resolveForStudent(student, null);
        LabScore labScore = labScoreRepository.findByStudentId(student.getId())
                .orElseGet(() -> LabScore.builder().student(student).build());
        labScore.setManualEligibilityOverride(false);
        labScore.setEligible(areAllLabsAccepted(labs, curriculum.labsCount()));
        if (!labScore.isManualScoreOverride()) {
            double total = labs.stream().mapToDouble(StudentLab::getScore).sum();
            labScore.setScore((int) Math.round(LabScoreService.roundToTwoDecimals(total)));
        }
        labScoreRepository.save(labScore);
    }

    private StudentLabsOverviewDto buildOverview(UUID studentId, boolean anonymizeActors) {
        Student student = loadStudentOrThrow(studentId);
        GroupCurriculum curriculum = GroupCurriculum.resolveForStudent(student, null);
        List<StudentLab> labs = safeList(studentLabRepository.findAllByStudentId(studentId));
        LabScore ls = labScoreRepository.findByStudentId(studentId).orElse(null);
        List<StudentLabHistory> historyRows = safeList(
                studentLabHistoryRepository.findAllByStudentIdOrderByCreatedAtDesc(studentId)
        );

        Map<Integer, StudentLab> byNum = indexLabsByNumber(labs);
        Map<Integer, List<LabHistoryEntryDto>> historyByLab = new HashMap<>();
        for (StudentLabHistory row : historyRows) {
            if (row == null) {
                continue;
            }
            UUID actorUserId = anonymizeActors ? null : row.getActorUserId();
            String actorName;
            if (anonymizeActors) {
                actorName = (row.getSource() != null && row.getSource().isSystemSource())
                        ? "Система"
                        : "Преподаватель";
            } else {
                actorName = (row.getActorName() != null && !row.getActorName().isBlank())
                        ? row.getActorName()
                        : ((row.getSource() != null && row.getSource().isSystemSource()) ? "Система" : "Администратор");
            }
            LabHistoryEntryDto entry = new LabHistoryEntryDto(
                    row.getId(),
                    row.getLabNumber(),
                    row.getSource() != null ? row.getSource().name() : LabHistorySource.GRADEBOOK.name(),
                    row.getOldScore() != null ? row.getOldScore().doubleValue() : null,
                    row.getNewScore() != null ? row.getNewScore().doubleValue() : null,
                    row.getDelta() != null ? row.getDelta().doubleValue() : 0.0,
                    row.getOldAccepted(),
                    row.getNewAccepted(),
                    row.getReason(),
                    actorUserId,
                    actorName,
                    row.getCreatedAt()
            );
            historyByLab.computeIfAbsent(row.getLabNumber(), k -> new ArrayList<>()).add(entry);
        }

        int acceptedCount = 0;
        int pendingCount = 0;
        int notStartedCount = 0;
        List<LabDetailItemDto> items = new ArrayList<>(curriculum.labsCount());
        for (int num = 1; num <= curriculum.labsCount(); num++) {
            LabScoreService.LabSpec spec = LabScoreService.getLabSpec(num, curriculum);
            StudentLab sl = byNum.get(num);
            double score = sl != null ? LabScoreService.roundToTwoDecimals(sl.getScore()) : 0.0;
            double rawScore = sl != null ? LabScoreService.roundToTwoDecimals(sl.getRawScore()) : 0.0;
            double maxRawScore = (sl != null && sl.getMaxRawScore() > 0) ? sl.getMaxRawScore() : spec.maxRawScore();
            double defenseScore = sl != null ? LabScoreService.roundToTwoDecimals(sl.getDefenseScore()) : 0.0;
            double maxDefenseScore = (sl != null && sl.getMaxDefenseScore() > 0) ? sl.getMaxDefenseScore() : spec.maxDefenseScore();
            double penalty = sl != null ? sl.getPenaltyCoefficient() : 1.0;
            boolean accepted = sl != null && sl.isAccepted();
            String status = resolveLabStatus(score, accepted);

            if ("accepted".equals(status)) {
                acceptedCount++;
            } else if ("needs_confirm".equals(status)) {
                pendingCount++;
            } else {
                notStartedCount++;
            }

            items.add(new LabDetailItemDto(
                    num,
                    score,
                    spec.maxTotal(),
                    rawScore,
                    maxRawScore,
                    defenseScore,
                    maxDefenseScore,
                    penalty,
                    accepted,
                    status,
                    historyByLab.getOrDefault(num, List.of())
            ));
        }

        double totalScore = computeTotalScore(labs, ls, curriculum);
        double maxLabScore = curriculum.maxLabScore() > 0.0 ? curriculum.maxLabScore() : MAX_TOTAL_SCORE;
        double lPercent = LabScoreService.roundToTwoDecimals(Math.min(100.0, Math.max(0.0, (totalScore / maxLabScore) * 100.0)));
        boolean eligible = computeEligibility(labs, ls, curriculum.labsCount());

        return new StudentLabsOverviewDto(
                student.getId(),
                resolveFullName(student),
                student.getStudentCode(),
                student.getGroupId(),
                resolveGroupName(student),
                resolveStudentStatus(student),
                totalScore,
                maxLabScore,
                lPercent,
                acceptedCount,
                pendingCount,
                notStartedCount,
                eligible,
                items
        );
    }

    private Student loadStudentOrThrow(UUID studentId) {
        return studentRepository.findByIdWithAcademicGroup(studentId)
                .or(() -> studentRepository.findById(studentId))
                .orElseThrow(() -> new IllegalArgumentException("Student not found: " + studentId));
    }

    private double computeTotalScore(List<StudentLab> labs, LabScore labScore, GroupCurriculum curriculum) {
        if (labScore != null && labScore.isManualScoreOverride()) {
            return LabScoreService.roundToTwoDecimals((double) labScore.getScore());
        }
        if (labs != null && !labs.isEmpty()) {
            GroupCurriculum safe = curriculum != null ? curriculum : GroupCurriculum.DEFAULT;
            double allSum = LabScoreService.roundToTwoDecimals(labs.stream().mapToDouble(StudentLab::getScore).sum());
            double activeSum = LabScoreService.roundToTwoDecimals(
                    labs.stream()
                            .filter(l -> l != null && safe.hasLab(l.getLabNumber()))
                            .mapToDouble(StudentLab::getScore)
                            .sum()
            );
            if (labScore != null
                    && labScore.getScore() != (int) Math.round(allSum)
                    && labScore.getScore() != (int) Math.round(activeSum)) {
                return LabScoreService.roundToTwoDecimals((double) labScore.getScore());
            }
            return Math.max(0.0, activeSum);
        }
        return labScore != null ? LabScoreService.roundToTwoDecimals((double) labScore.getScore()) : 0.0;
    }

    private boolean computeEligibility(List<StudentLab> labs, LabScore labScore, int labsCount) {
        if (labScore != null && labScore.isManualEligibilityOverride()) {
            return labScore.isEligible();
        }
        if (labs != null && !labs.isEmpty()) {
            return areAllLabsAccepted(labs, labsCount);
        }
        return labScore != null && labScore.isEligible();
    }

    private boolean areAllLabsAccepted(List<StudentLab> labs, int labsCount) {
        if (labs == null || labs.isEmpty()) {
            return false;
        }
        Set<Integer> acceptedNums = labs.stream()
                .filter(StudentLab::isAccepted)
                .map(StudentLab::getLabNumber)
                .collect(Collectors.toSet());
        for (int i = 1; i <= labsCount; i++) {
            if (!acceptedNums.contains(i)) {
                return false;
            }
        }
        return true;
    }

    private void logAudit(LabScoreService.ActorInfo actor, String action, String target, String oldVal, String newVal) {
        if (auditService == null) {
            return;
        }
        auditService.logEvent(
                actor != null ? actor.userId() : null,
                actor != null ? actor.displayName() : "ADMIN",
                "ADMIN",
                action,
                target,
                oldVal,
                newVal,
                null
        );
    }

    private Map<UUID, List<StudentLab>> groupLabsByStudent(Collection<StudentLab> labs) {
        Map<UUID, List<StudentLab>> map = new HashMap<>();
        if (labs == null) {
            return map;
        }
        for (StudentLab lab : labs) {
            if (lab != null && lab.getStudent() != null && lab.getStudent().getId() != null) {
                map.computeIfAbsent(lab.getStudent().getId(), k -> new ArrayList<>()).add(lab);
            }
        }
        return map;
    }

    private Map<UUID, LabScore> mapLabScoresByStudent(Collection<LabScore> scores) {
        Map<UUID, LabScore> map = new HashMap<>();
        if (scores == null) {
            return map;
        }
        for (LabScore ls : scores) {
            if (ls != null && ls.getStudent() != null && ls.getStudent().getId() != null) {
                map.putIfAbsent(ls.getStudent().getId(), ls);
            }
        }
        return map;
    }

    private Map<Integer, StudentLab> indexLabsByNumber(List<StudentLab> labs) {
        Map<Integer, StudentLab> map = new HashMap<>();
        if (labs == null) {
            return map;
        }
        for (StudentLab lab : labs) {
            if (lab != null) {
                map.put(lab.getLabNumber(), lab);
            }
        }
        return map;
    }

    private <T> List<T> safeList(List<T> list) {
        return list != null ? list : List.of();
    }

    private String resolveFullName(Student s) {
        String fullName = s.getFullName();
        if (fullName != null && !fullName.isBlank()) {
            return fullName.trim();
        }
        String first = s.getFirstName() != null ? s.getFirstName() : "";
        String last = s.getLastName() != null ? s.getLastName() : "";
        return (last + " " + first).trim();
    }

    private String resolveGroupName(Student s) {
        return s.getAcademicGroup() != null && s.getAcademicGroup().getName() != null
                ? s.getAcademicGroup().getName()
                : "";
    }

    private String resolveStudentStatus(Student s) {
        return s.getStatus() != null ? s.getStatus().name().toLowerCase() : "";
    }

    private void publishLabNotification(Student student, String title, String body) {
        if (eventPublisher == null || student == null || student.getUserId() == null) {
            return;
        }
        try {
            eventPublisher.publishEvent(NotificationEvent.forUser(
                    student.getUserId(),
                    NotificationType.LAB_UPDATED,
                    title,
                    body,
                    "/participant/rating?tab=labs"
            ));
        } catch (RuntimeException ignored) {
            // Notification failures must not disrupt lab credit updates
        }
    }

    @Transactional
    public BulkActionResponse bulkCreditLab(LabBulkCreditRequest request) {
        if (request == null || request.studentIds() == null || request.studentIds().isEmpty()) {
            throw new IllegalArgumentException("Список студентов не может быть пустым");
        }
        if (request.studentIds().size() > BulkActionResponse.MAX_BATCH_SIZE) {
            throw new IllegalArgumentException("Максимум 200 студентов за одну операцию");
        }
        LabScoreService.LabSpec spec = LabScoreService.getLabSpec(request.labNumber());
        Double score = request.score();
        if (score != null) {
            if (Double.isNaN(score) || Double.isInfinite(score) || score < 0.0 || score > spec.maxTotal()) {
                throw new IllegalArgumentException(
                        String.format(Locale.US, "Балл за ЛР №%d должен быть от 0 до %.2f", request.labNumber(), spec.maxTotal())
                );
            }
        }

        LabScoreService.ActorInfo actor = labScoreService.resolveCurrentActor();
        String entryReason = (request.comment() != null && !request.comment().isBlank())
                ? request.comment().trim()
                : "Массовый зачёт ЛР преподавателем";

        int updatedCount = 0;
        int skippedCount = 0;
        List<String> errors = new ArrayList<>();
        Set<UUID> seen = new java.util.LinkedHashSet<>();

        labScoreService.setSuppressBroadcast(true);
        try {
            for (UUID studentId : request.studentIds()) {
                if (studentId == null) {
                    skippedCount++;
                    errors.add("Пустой идентификатор студента пропущен");
                    continue;
                }
                if (!seen.add(studentId)) {
                    continue;
                }
                java.util.Optional<Student> studentOpt = studentRepository.findByIdWithAcademicGroup(studentId)
                        .or(() -> studentRepository.findById(studentId));
                if (studentOpt.isEmpty()) {
                    skippedCount++;
                    errors.add("Студент не найден: " + studentId);
                    continue;
                }
                Student student = studentOpt.get();
                if (score != null) {
                    labScoreService.recordLab(
                            studentId,
                            request.labNumber(),
                            score,
                            true,
                            LabHistorySource.ADMIN_CREDIT,
                            entryReason
                    );
                    updatedCount++;
                } else {
                    StudentLab lab = studentLabRepository.findByStudentIdAndLabNumber(studentId, request.labNumber())
                            .orElseGet(() -> StudentLab.builder()
                                    .student(student)
                                    .labNumber(request.labNumber())
                                    .maxRawScore(spec.maxRawScore())
                                    .maxDefenseScore(spec.maxDefenseScore())
                                    .penaltyCoefficient(1.0)
                                    .score(0.0)
                                    .rawScore(0.0)
                                    .defenseScore(0.0)
                                    .isAccepted(false)
                                    .build());
                    if (lab.isAccepted()) {
                        skippedCount++;
                        continue;
                    }
                    double currentScore = LabScoreService.roundToTwoDecimals(lab.getScore());
                    lab.setAccepted(true);
                    studentLabRepository.save(lab);

                    List<StudentLab> allLabs = new ArrayList<>(safeList(studentLabRepository.findAllByStudentId(studentId)));
                    if (allLabs.stream().noneMatch(l -> l.getLabNumber() == request.labNumber())) {
                        allLabs.add(lab);
                    }
                    recalculateEligibilityAndSave(student, allLabs);

                    labScoreService.recordLabHistory(
                            student,
                            request.labNumber(),
                            LabHistorySource.ADMIN_CREDIT,
                            currentScore,
                            currentScore,
                            0.0,
                            false,
                            true,
                            entryReason,
                            actor.userId(),
                            actor.displayName()
                    );
                    publishLabNotification(
                            student,
                            "Лабораторная №" + request.labNumber() + " зачтена",
                            entryReason
                    );
                    updatedCount++;
                }
            }
        } finally {
            labScoreService.setSuppressBroadcast(false);
            if (updatedCount > 0) {
                logAudit(actor, "LAB_BULK_CREDIT", "LAB:" + request.labNumber() + ":BATCH:" + seen.size(),
                        null, String.format(Locale.US, "updated=%d, skipped=%d, score=%s",
                                updatedCount, skippedCount, score != null ? String.valueOf(score) : "keep"));
                labScoreService.broadcastAfterBulkUpdate();
            }
        }
        return new BulkActionResponse(updatedCount, skippedCount, errors);
    }
}
