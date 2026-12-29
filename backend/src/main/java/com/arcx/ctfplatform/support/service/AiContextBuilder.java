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
import com.arcx.ctfplatform.competitions.dto.CompetitionResponse;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;
import com.arcx.ctfplatform.competitions.service.CompetitionService;
import com.arcx.ctfplatform.materials.dto.CourseMaterialResponse;
import com.arcx.ctfplatform.materials.entity.MaterialCategory;
import com.arcx.ctfplatform.materials.service.CourseMaterialService;
import com.arcx.ctfplatform.support.entity.AiSupportSettings;
import com.arcx.ctfplatform.users.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Builds read-only, sanitized platform context for a specific authenticated user
 * and combines it with administrator instructions and non-overridable safety guards.
 */
@Service
@RequiredArgsConstructor
public class AiContextBuilder {

    private static final int MAX_TITLE_CHARS = 160;
    private static final int MAX_DESCRIPTION_CHARS = 180;
    private static final int MAX_SCALE_DESC_CHARS = 100;
    private static final String UNLINKED_STUDENT_NOTE = "Профиль студента к аккаунту не привязан.";
    private static final String TRUNCATION_MARKER = "\n… (сокращено по лимиту контекста)";

    private final GradebookService gradebookService;
    private final AttendanceService attendanceService;
    private final GradingService gradingService;
    private final CourseMaterialService courseMaterialService;
    private final CompetitionService competitionService;
    private final StudentRepository studentRepository;
    private final AttemptRepository attemptRepository;

    @Transactional(readOnly = true)
    public String buildFullSystemPrompt(User currentUser, AiSupportSettings settings) {
        String basePrompt = settings != null && settings.getSystemPrompt() != null
                && !settings.getSystemPrompt().isBlank()
                ? settings.getSystemPrompt().trim()
                : AiSupportDefaults.DEFAULT_SYSTEM_PROMPT;

        StringBuilder prompt = new StringBuilder(basePrompt);
        prompt.append("\n\n").append(AiSupportDefaults.SAFETY_GUARD_INSTRUCTIONS);

        String platformContext = buildPlatformContext(currentUser, settings);
        if (!platformContext.isBlank()) {
            prompt.append("\n\nСправочный контекст платформы (только для чтения):\n")
                    .append(platformContext);
        }
        return prompt.toString();
    }

    @Transactional(readOnly = true)
    public String buildPlatformContext(User currentUser, AiSupportSettings settings) {
        if (currentUser == null || settings == null || settings.getMaxContextChars() <= 0) {
            return "";
        }

        boolean needStudent = settings.isIncludeStudentProgress()
                || settings.isIncludeGradingScale()
                || settings.isIncludeCtfTasks();
        if (!needStudent && !settings.isIncludeMaterials()) {
            return "";
        }

        Optional<Student> studentOpt = needStudent ? findAuthorizedStudent(currentUser.getId()) : Optional.empty();
        UUID flowId = studentOpt
                .map(Student::getAcademicGroup)
                .map(AcademicGroup::getStreamId)
                .orElse(null);
        String flowName = studentOpt
                .map(Student::getAcademicGroup)
                .map(AcademicGroup::getAcademicFlow)
                .map(AcademicFlow::getName)
                .map(name -> cleanInlineText(name, 100))
                .filter(name -> !name.isEmpty())
                .orElse(null);

        Optional<GradebookRowDto> gradebookOpt = settings.isIncludeStudentProgress()
                ? loadSanitizedGradebookRow(currentUser)
                : Optional.empty();
        Optional<StudentAttendanceRowDto> attendanceOpt = settings.isIncludeStudentProgress()
                ? loadAttendanceRow(currentUser.getId())
                : Optional.empty();

        UUID effectiveStudentId = studentOpt.map(Student::getId)
                .or(() -> gradebookOpt.map(GradebookRowDto::studentId))
                .or(() -> attendanceOpt.map(StudentAttendanceRowDto::studentId))
                .orElse(null);

        List<String> sections = new ArrayList<>(4);
        if (settings.isIncludeStudentProgress()) {
            sections.add(buildStudentProgressSection(gradebookOpt, attendanceOpt, flowName));
        }
        if (settings.isIncludeGradingScale()) {
            sections.add(buildGradingScaleSection(flowId, flowName));
        }
        if (settings.isIncludeMaterials()) {
            sections.add(buildMaterialsSection(currentUser));
        }
        if (settings.isIncludeCtfTasks()) {
            sections.add(buildCtfTasksSection(currentUser, effectiveStudentId));
        }

        return assembleWithinBudget(sections, settings.getMaxContextChars());
    }

    private Optional<Student> findAuthorizedStudent(UUID userId) {
        if (userId == null) {
            return Optional.empty();
        }
        Optional<Student> student = studentRepository.findByUserId(userId);
        if (student == null) {
            return Optional.empty();
        }
        return student.filter(s -> s.getStatus() != StudentStatus.PENDING_BINDING_VERIFICATION
                && s.getStatus() != StudentStatus.BLOCKED);
    }

    private Optional<GradebookRowDto> loadSanitizedGradebookRow(User currentUser) {
        String identifier = currentUser.getUsername();
        if (identifier == null || identifier.isBlank()) {
            identifier = currentUser.getEmail();
        }
        if (identifier == null || identifier.isBlank()) {
            return Optional.empty();
        }
        Optional<GradebookRowDto> row = gradebookService.getMyGradebookRow(identifier);
        if (row == null) {
            return Optional.empty();
        }
        return row.map(GradebookRowDto::withoutSensitiveIdentifiers);
    }

    private Optional<StudentAttendanceRowDto> loadAttendanceRow(UUID userId) {
        if (userId == null) {
            return Optional.empty();
        }
        Optional<StudentAttendanceRowDto> row = attendanceService.getStudentAttendanceByUserId(userId);
        return row != null ? row : Optional.empty();
    }

    private String buildStudentProgressSection(
            Optional<GradebookRowDto> gradebookOpt,
            Optional<StudentAttendanceRowDto> attendanceOpt,
            String flowName
    ) {
        StringBuilder sb = new StringBuilder("## Прогресс студента");
        if (gradebookOpt.isEmpty() && attendanceOpt.isEmpty()) {
            sb.append('\n').append(UNLINKED_STUDENT_NOTE);
            return sb.toString();
        }

        gradebookOpt.ifPresent(row -> appendGradebookSummary(sb, row, flowName));
        attendanceOpt.ifPresent(att -> appendAttendanceSummary(sb, att, gradebookOpt.isEmpty(), flowName));
        return sb.toString();
    }

    private void appendGradebookSummary(StringBuilder sb, GradebookRowDto row, String flowName) {
        sb.append("\n- ФИО: ").append(fallbackText(row.fullName(), "Не указано"));
        appendGroupAndFlow(sb, row.groupName(), flowName);
        if (row.pairNumber() != null) {
            sb.append(", пара: ").append(row.pairNumber());
        }
        if (row.status() != null && !row.status().isBlank()) {
            sb.append(", статус: ").append(cleanInlineText(row.status(), 40));
        }

        sb.append("\n- Лабораторные работы (ЛР): ").append(formatNumber(row.totalLab()))
                .append(" баллов (принято: ").append(row.acceptedLabsCount())
                .append(", L = ").append(formatNumber(row.lPercent())).append('%')
                .append(", допуск: ").append(row.isEligible() ? "да" : "нет").append(')');

        if (row.labs() != null && !row.labs().isEmpty()) {
            String labDetails = row.labs().values().stream()
                    .filter(Objects::nonNull)
                    .sorted(Comparator.comparingInt(GradebookRowDto.LabCellDto::labNumber))
                    .map(lab -> "ЛР" + lab.labNumber() + ": " + formatNumber(lab.score())
                            + '/' + formatNumber(lab.maxScore())
                            + (lab.accepted() ? " (зачет)" : ""))
                    .collect(Collectors.joining(", "));
            if (!labDetails.isEmpty()) {
                sb.append("\n- Детализация ЛР: ").append(labDetails);
            }
        }

        sb.append("\n- Контрольные точки (КТ): ");
        if (row.ktScores() != null && !row.ktScores().isEmpty()) {
            for (int slot = 1; slot <= row.ktCount(); slot++) {
                if (slot > 1) {
                    sb.append(", ");
                }
                double score = row.ktScores().getOrDefault(slot, 0.0);
                double max = row.maxKtScores() != null ? row.maxKtScores().getOrDefault(slot, 25.0) : 25.0;
                sb.append("КТ").append(slot).append(' ').append(formatNumber(score)).append('/').append(formatNumber(max));
            }
        } else {
            sb.append("КТ1 ").append(formatNumber(row.kt1())).append('/').append(formatNumber(row.maxKt1()))
                    .append(", КТ2 ").append(formatNumber(row.kt2())).append('/').append(formatNumber(row.maxKt2()))
                    .append(", КТ3 ").append(formatNumber(row.kt3())).append('/').append(formatNumber(row.maxKt3()))
                    .append(", КТ4 ").append(formatNumber(row.kt4())).append('/').append(formatNumber(row.maxKt4()));
        }
        sb.append(" (всего ").append(formatNumber(row.totalKt())).append('/').append(formatNumber(row.maxTotalKt()))
                .append(", K = ").append(formatNumber(row.kPercent())).append("%)");

        sb.append("\n- CTF: ").append(row.ctfScore())
                .append(" баллов (норма: ").append(row.ctfNorm())
                .append(", коэф.: ").append(formatNumber(row.ctfCoeff()))
                .append(", C = ").append(formatNumber(row.cPercent())).append("%)");

        sb.append("\n- Итог: ").append(formatNumber(row.totalPoints()))
                .append('/').append(formatNumber(row.maxTotalPoints()))
                .append(" баллов, успеваемость S = ").append(formatNumber(row.sScore())).append('%')
                .append(", рекомендуемая оценка: ")
                .append(row.recommendedGrade() != null ? row.recommendedGrade() : "нет допуска")
                .append(", итоговая оценка: ").append(row.grade())
                .append(", накопленная оценка: ").append(row.cumulativeGrade());
        if (row.examScore() != null) {
            sb.append(", экзамен: ").append(row.examScore());
        }
    }

    private void appendAttendanceSummary(
            StringBuilder sb,
            StudentAttendanceRowDto att,
            boolean includeIdentity,
            String flowName
    ) {
        if (includeIdentity) {
            sb.append("\n- ФИО: ").append(fallbackText(att.fullName(), "Не указано"));
            appendGroupAndFlow(sb, att.groupName(), flowName);
        }
        long absentCount = Stream.concat(
                        att.lectures() != null ? att.lectures().values().stream() : Stream.empty(),
                        att.practices() != null ? att.practices().values().stream() : Stream.empty()
                )
                .filter(status -> status == AttendanceStatus.ABSENT)
                .count();
        sb.append("\n- Посещаемость: ").append(formatNumber(att.attendancePercent())).append('%')
                .append(" (присутствий на лекциях: ").append(att.lecturesPresentCount()).append('/').append(att.lecturesCount())
                .append(", на практиках: ").append(att.practicesPresentCount()).append('/').append(att.practicesCount())
                .append(", пропусков: ").append(absentCount)
                .append(", уважительных пропусков: ").append(att.excusedCount()).append(')');
    }

    private void appendGroupAndFlow(StringBuilder sb, String groupName, String flowName) {
        String cleanGroup = cleanInlineText(groupName, 80);
        if (!cleanGroup.isEmpty()) {
            sb.append("\n- Группа: ").append(cleanGroup);
            if (flowName != null && !flowName.isBlank()) {
                sb.append(" (поток: ").append(flowName).append(')');
            }
        } else if (flowName != null && !flowName.isBlank()) {
            sb.append("\n- Поток: ").append(flowName);
        }
    }

    private String buildGradingScaleSection(UUID flowId, String flowName) {
        List<GradingScale> rawScales = gradingService.loadAllValidScales();
        List<GradingScale> validScales = rawScales == null ? List.of() : rawScales.stream()
                .filter(sc -> sc != null
                        && sc.getMinCoefficient() != null
                        && sc.getMaxCoefficient() != null
                        && sc.getGrade() != null)
                .toList();

        List<GradingScale> flowScales = flowId == null ? List.of() : validScales.stream()
                .filter(sc -> flowId.equals(sc.getFlowId()))
                .toList();
        boolean usingFlowScale = !flowScales.isEmpty();
        List<GradingScale> applicable = usingFlowScale
                ? flowScales
                : validScales.stream().filter(sc -> sc.getFlowId() == null).toList();

        StringBuilder sb = new StringBuilder("## Шкала оценивания");
        if (applicable.isEmpty()) {
            sb.append("\nДействует стандартная шкала по проценту успеваемости S:")
                    .append("\n- Оценка 5: S >= 85% (при условии L >= 60% и K >= 60%, иначе 4)")
                    .append("\n- Оценка 4: 70% <= S < 85%")
                    .append("\n- Оценка 3: 50% <= S < 70%")
                    .append("\n- Оценка 2: S < 50%");
            return sb.toString();
        }

        if (usingFlowScale) {
            sb.append(flowName != null ? " (" + flowName + ")" : " (шкала потока)");
        } else {
            sb.append(" (общая шкала)");
        }

        boolean isFractionalScale = applicable.stream().anyMatch(sc -> sc.getGrade() >= 4)
                && applicable.stream().allMatch(sc -> sc.getMaxCoefficient().doubleValue() <= 1.0
                        && sc.getMinCoefficient().doubleValue() >= 0.0);
        double factor = isFractionalScale ? 100.0 : 1.0;

        List<GradingScale> sorted = applicable.stream()
                .sorted(Comparator.comparing(GradingScale::getGrade, Comparator.reverseOrder())
                        .thenComparing(GradingScale::getMinCoefficient, Comparator.reverseOrder()))
                .toList();
        for (GradingScale scale : sorted) {
            double minPct = scale.getMinCoefficient().doubleValue() * factor;
            double maxPct = scale.getMaxCoefficient().doubleValue() * factor;
            sb.append("\n- Оценка ").append(scale.getGrade());
            if (scale.getGradeName() != null && !scale.getGradeName().isBlank()) {
                sb.append(" (").append(cleanInlineText(scale.getGradeName(), 40)).append(')');
            }
            sb.append(": S от ").append(formatNumber(minPct)).append("% до ")
                    .append(formatNumber(maxPct)).append('%');
            String desc = cleanInlineText(scale.getDescription(), MAX_SCALE_DESC_CHARS);
            if (!desc.isEmpty()) {
                sb.append(" — ").append(desc);
            }
        }
        sb.append("\n- Для оценки 5 требуется L >= 60% и K >= 60%.");
        return sb.toString();
    }

    private String buildMaterialsSection(User currentUser) {
        List<CourseMaterialResponse> raw = courseMaterialService.listMaterials(
                currentUser, null, null, null, null, true, null);
        List<CourseMaterialResponse> published = raw == null ? List.of() : raw.stream()
                .filter(m -> m != null && m.published())
                .toList();

        StringBuilder sb = new StringBuilder("## Учебные материалы");
        if (published.isEmpty()) {
            sb.append("\nДоступных опубликованных учебных материалов нет.");
            return sb.toString();
        }

        for (CourseMaterialResponse material : published) {
            sb.append("\n- [").append(formatMaterialCategory(material.category())).append("] ")
                    .append(cleanInlineText(material.title(), MAX_TITLE_CHARS));
            if (material.originalFilename() != null && !material.originalFilename().isBlank()) {
                sb.append(" (файл: ").append(cleanInlineText(material.originalFilename(), 80)).append(')');
            }
            String desc = cleanInlineText(material.description(), MAX_DESCRIPTION_CHARS);
            if (!desc.isEmpty()) {
                sb.append(" — ").append(desc);
            }
        }
        return sb.toString();
    }

    private String buildCtfTasksSection(User currentUser, UUID studentId) {
        List<CompetitionResponse> rawCompetitions = competitionService.getCompetitionsForUser(currentUser, true);
        List<CompetitionResponse> visible = rawCompetitions == null ? List.of() : rawCompetitions.stream()
                .filter(c -> c != null && c.status() != CompetitionStatus.DRAFT)
                .filter(c -> c.tasks() != null && c.tasks().stream().anyMatch(AiContextBuilder::isVisibleTask))
                .toList();

        StringBuilder sb = new StringBuilder("## CTF-задания");
        if (visible.isEmpty()) {
            sb.append("\nОткрытых CTF-заданий сейчас нет.");
            return sb.toString();
        }

        SolvedTaskIndex solvedIndex = loadSolvedTaskIndex(studentId);
        for (CompetitionResponse competition : visible) {
            sb.append("\n### Соревнование: ").append(cleanInlineText(competition.title(), MAX_TITLE_CHARS));
            if (competition.status() != null) {
                sb.append(" [").append(competition.status().name()).append(']');
            }
            for (CtfTaskResponse task : competition.tasks()) {
                if (!isVisibleTask(task)) {
                    continue;
                }
                sb.append("\n- ").append(cleanInlineText(task.title(), MAX_TITLE_CHARS));
                if (studentId != null) {
                    boolean solved = task.id() != null && solvedIndex.isSolvedIn(competition, task.id());
                    sb.append(solved ? " [РЕШЕНО]" : " [НЕ РЕШЕНО]");
                }
                String meta = formatTaskMeta(task);
                if (!meta.isEmpty()) {
                    sb.append(" (").append(meta).append(')');
                }
                String desc = cleanInlineText(task.description(), MAX_DESCRIPTION_CHARS);
                if (!desc.isEmpty()) {
                    sb.append(" — ").append(desc);
                }
            }
        }
        return sb.toString();
    }

    private SolvedTaskIndex loadSolvedTaskIndex(UUID studentId) {
        if (studentId == null) {
            return SolvedTaskIndex.EMPTY;
        }
        List<Attempt> attempts = attemptRepository.findAllByStudentId(studentId);
        if (attempts == null || attempts.isEmpty()) {
            return SolvedTaskIndex.EMPTY;
        }
        java.util.Map<UUID, Set<UUID>> byCompId = new java.util.HashMap<>();
        Set<UUID> legacyTaskIds = new java.util.HashSet<>();
        for (Attempt attempt : attempts) {
            if (attempt == null || !attempt.isCorrect() || attempt.getTaskId() == null) {
                continue;
            }
            if (attempt.getCompetitionId() != null) {
                byCompId.computeIfAbsent(attempt.getCompetitionId(), ignored -> new java.util.HashSet<>())
                        .add(attempt.getTaskId());
            } else {
                legacyTaskIds.add(attempt.getTaskId());
            }
        }
        return new SolvedTaskIndex(byCompId, legacyTaskIds);
    }

    private record SolvedTaskIndex(java.util.Map<UUID, Set<UUID>> byCompId, Set<UUID> legacyTaskIds) {
        private static final SolvedTaskIndex EMPTY = new SolvedTaskIndex(java.util.Map.of(), Set.of());

        boolean isSolvedIn(CompetitionResponse competition, UUID taskId) {
            if (competition.id() != null && byCompId.getOrDefault(competition.id(), Set.of()).contains(taskId)) {
                return true;
            }
            return !competition.testMode() && legacyTaskIds.contains(taskId);
        }
    }

    private static boolean isVisibleTask(CtfTaskResponse task) {
        return task != null && !"RESERVE".equalsIgnoreCase(task.pool());
    }

    private static String formatTaskMeta(CtfTaskResponse task) {
        List<String> meta = new ArrayList<>(3);
        if (task.category() != null && !task.category().isBlank()) {
            meta.add(cleanInlineText(task.category(), 40));
        }
        if (task.difficulty() != null && !task.difficulty().isBlank()) {
            meta.add(cleanInlineText(task.difficulty(), 40));
        }
        if (task.baseScore() != null || task.maxScore() != null) {
            if (task.baseScore() != null && task.maxScore() != null && !task.baseScore().equals(task.maxScore())) {
                meta.add(task.baseScore() + "-" + task.maxScore() + " баллов");
            } else {
                Integer score = task.maxScore() != null ? task.maxScore() : task.baseScore();
                meta.add(score + " баллов");
            }
        }
        return String.join(", ", meta);
    }

    private static String formatMaterialCategory(MaterialCategory category) {
        if (category == null) {
            return "Материал";
        }
        return switch (category) {
            case COURSE_OVERVIEW -> "Обзор курса";
            case LECTURE -> "Лекция";
            case LAB -> "Лабораторная";
            case OTHER -> "Другое";
        };
    }

    private String assembleWithinBudget(List<String> sections, int maxChars) {
        StringBuilder out = new StringBuilder();
        for (String section : sections) {
            if (section == null || section.isBlank()) {
                continue;
            }
            int sepLen = out.isEmpty() ? 0 : 2;
            int remaining = maxChars - out.length() - sepLen;
            if (remaining <= 0) {
                break;
            }
            if (section.length() <= remaining) {
                if (sepLen > 0) {
                    out.append("\n\n");
                }
                out.append(section);
            } else {
                String truncated = truncateCleanly(section, remaining, out.isEmpty());
                if (!truncated.isEmpty()) {
                    if (sepLen > 0) {
                        out.append("\n\n");
                    }
                    out.append(truncated);
                }
                break;
            }
        }
        return out.toString();
    }

    private static String truncateCleanly(String text, int maxLen, boolean allowTinyPrefix) {
        if (maxLen <= 0 || text.isEmpty()) {
            return "";
        }
        if (text.length() <= maxLen) {
            return text;
        }
        if (maxLen <= TRUNCATION_MARKER.length()) {
            return allowTinyPrefix ? text.substring(0, maxLen) : "";
        }
        int limit = maxLen - TRUNCATION_MARKER.length();
        int firstNewline = text.indexOf('\n');
        if (firstNewline >= 0 && limit < firstNewline) {
            if (!allowTinyPrefix) {
                return "";
            }
            return maxLen > 1 ? text.substring(0, maxLen - 1) + "…" : text.substring(0, maxLen);
        }
        int lastNewline = text.lastIndexOf('\n', limit);
        int cutEnd;
        if (firstNewline >= 0 && lastNewline > firstNewline) {
            cutEnd = lastNewline;
        } else {
            int minWordBoundary = Math.max(0, firstNewline);
            int lastSpace = text.lastIndexOf(' ', limit);
            cutEnd = lastSpace > minWordBoundary ? lastSpace : limit;
        }
        return text.substring(0, cutEnd) + TRUNCATION_MARKER;
    }

    private static String cleanInlineText(String raw, int maxLen) {
        if (raw == null) {
            return "";
        }
        String normalized = raw.replaceAll("\\s+", " ").trim();
        if (normalized.length() <= maxLen) {
            return normalized;
        }
        return maxLen > 1 ? normalized.substring(0, maxLen - 1).trim() + "…" : normalized.substring(0, maxLen);
    }

    private static String fallbackText(String value, String fallback) {
        if (value == null || value.isBlank()) {
            return fallback;
        }
        return cleanInlineText(value, MAX_TITLE_CHARS);
    }

    private static String formatNumber(double value) {
        if (!Double.isFinite(value)) {
            return "0";
        }
        if (Math.abs(value - Math.rint(value)) < 1e-9) {
            return String.valueOf((long) Math.rint(value));
        }
        return BigDecimal.valueOf(value)
                .setScale(2, RoundingMode.HALF_UP)
                .stripTrailingZeros()
                .toPlainString();
    }
}
