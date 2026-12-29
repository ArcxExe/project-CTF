package com.arcx.ctfplatform.audit.service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import jakarta.persistence.criteria.Predicate;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.audit.controller.AuditLogController.AuditLogDto;
import com.arcx.ctfplatform.audit.entity.AuditLog;
import com.arcx.ctfplatform.audit.repository.AuditLogRepository;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.repository.UserRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class AuditLogQueryService {

    public static final int DEFAULT_PAGE_SIZE = 100;
    public static final int MAX_PAGE_SIZE = 200;
    public static final int EXPORT_BATCH_SIZE = 500;
    public static final int EXPORT_MAX_ROWS = 20_000;
    private static final int MAX_MATCHED_STUDENTS = 2_000;
    private static final Set<String> SYSTEM_USERNAMES = Set.of("ADMIN", "SYSTEM", "ANONYMOUS", "STAFF");

    private static final Map<String, String> ACTION_SEARCH_KEYWORDS = Map.ofEntries(
            Map.entry("USER_LOGIN", "вход в систему логин авторизация"),
            Map.entry("USER_REGISTER", "регистрация пользователя"),
            Map.entry("LOGIN_FAILED", "неудачный вход ошибка входа пароль"),
            Map.entry("LOGIN_BLOCKED", "вход заблокирован блокировка"),
            Map.entry("LOGIN_LOCKOUT", "временная блокировка входа"),
            Map.entry("USER_PASSWORD_CHANGED", "смена пароля пользователем"),
            Map.entry("ADMIN_PASSWORD_RESET", "сброс пароля администратором"),
            Map.entry("REFRESH_TOKEN_REUSE_DETECTED", "повторное использование токена сессия"),
            Map.entry("INITIAL_ADMIN_BOOTSTRAPPED", "создание начального администратора"),
            Map.entry("GRADEBOOK_UPDATE", "изменение ведомости рейтинг оценки кт экзамен"),
            Map.entry("GRADEBOOK_LAB_DETAIL_UPDATE", "изменение деталей лабораторной ведомость"),
            Map.entry("LAB_SCORE_UPDATE", "оценка лабораторной баллы лр"),
            Map.entry("LAB_CREDIT_UPDATE", "зачёт лабораторной лр"),
            Map.entry("LAB_ACCEPT_ALL_SCORED", "принятие всех оцененных лабораторных лр"),
            Map.entry("STUDENT_CREATED", "создание студента"),
            Map.entry("STUDENT_UPDATED", "обновление студента"),
            Map.entry("STUDENT_DELETED", "удаление студента"),
            Map.entry("STUDENT_STATUS_UPDATED", "изменение статуса студента санкции"),
            Map.entry("STUDENT_BINDING_APPROVED", "подтверждение привязки студента"),
            Map.entry("STUDENT_BINDING_REJECTED", "отклонение привязки студента"),
            Map.entry("GROUP_CREATE", "создание группы"),
            Map.entry("GROUP_UPDATE", "обновление группы"),
            Map.entry("GROUP_DELETE", "удаление группы"),
            Map.entry("ACADEMIC_SEMESTER_RESET", "очистка сброс данных курса семестра"),
            Map.entry("GRADING_SCALE_CREATE", "создание шкалы оценивания"),
            Map.entry("GRADING_SCALE_UPDATE", "обновление шкалы оценивания"),
            Map.entry("GRADING_SCALE_DELETE", "удаление шкалы оценивания"),
            Map.entry("QUIZ_SUBMIT", "отправка теста попытка"),
            Map.entry("QUIZ_AUTO_SUBMIT", "автозавершение теста"),
            Map.entry("QUIZ_MANUAL_REVIEW", "ручная проверка теста"),
            Map.entry("QUIZ_QUESTION_CREATE", "создание вопроса теста"),
            Map.entry("QUIZ_QUESTION_UPDATE", "обновление вопроса теста"),
            Map.entry("QUIZ_QUESTION_DELETE", "удаление вопроса теста"),
            Map.entry("TEST_CREATE", "создание теста"),
            Map.entry("TEST_UPDATE", "обновление теста"),
            Map.entry("TEST_DELETE", "удаление теста"),
            Map.entry("TEST_CHALLENGE_ADD", "добавление задания в тест"),
            Map.entry("TEST_CHALLENGE_REMOVE", "удаление задания из теста"),
            Map.entry("COURSE_MATERIAL_CREATED", "создание материала курса"),
            Map.entry("COURSE_MATERIAL_UPDATED", "обновление материала курса"),
            Map.entry("COURSE_MATERIAL_DELETED", "удаление материала курса"),
            Map.entry("AI_SUPPORT_SETTINGS_UPDATED", "настройки ии поддержки"),
            Map.entry("DODEP_ACCESS_TOGGLE", "переключение доступа к додеп"),
            Map.entry("SLOTS_CONFIG", "настройки слотов автомат"),
            Map.entry("SLOTS_SPIN", "спин в слотах автомат"),
            Map.entry("SLOTS_TRANSFER", "перевод из слотов"),
            Map.entry("SLOTS_CLEAR_HISTORY", "очистка истории слотов"),
            Map.entry("LOTTERY_CONFIG_UPDATE", "настройки лотереи"),
            Map.entry("LOTTERY_CONFIG_TOGGLE", "переключение лотереи"),
            Map.entry("LOTTERY_SPIN", "крутка лотереи"),
            Map.entry("LOTTERY_REWARD_APPLY", "применение награды лотереи"),
            Map.entry("LOTTERY_PENALTY_AUTO_APPLY", "автоприменение штрафа лотереи"),
            Map.entry("CRASH_CONFIG", "настройки краш"),
            Map.entry("CRASH_START", "старт раунда краш"),
            Map.entry("CRASH_TRANSFER", "перевод из краш"),
            Map.entry("DROP_CONFIG", "настройки ctf drop"),
            Map.entry("DROP_CLEAR_FEED", "очистка ленты drop"),
            Map.entry("DROP_OPEN", "открытие кейса drop"),
            Map.entry("DROP_CHOOSE", "выбор слота drop"),
            Map.entry("BLACKJACK_CONFIG", "настройки блэкджек"),
            Map.entry("BLACKJACK_TRANSFER", "перевод из блэкджек"),
            Map.entry("BLACKJACK_CLEAR_HISTORY", "очистка истории блэкджек"),
            Map.entry("ROULETTE_CONFIG", "настройки рулетки"),
            Map.entry("ROULETTE_SPIN", "вращение рулетки"),
            Map.entry("ROULETTE_TRANSFER", "перевод из рулетки"),
            Map.entry("ROULETTE_CLEAR_HISTORY", "очистка истории рулетки")
    );

    private final AuditLogRepository auditLogRepository;
    private final StudentRepository studentRepository;
    private final UserRepository userRepository;

    @Transactional(readOnly = true)
    public List<AuditLogDto> exportBounded(
            String search,
            String role,
            String actionType,
            Instant from,
            Instant to
    ) {
        List<AuditLogDto> collected = new ArrayList<>();
        int page = 0;
        while (collected.size() < EXPORT_MAX_ROWS) {
            Page<AuditLogDto> batch = searchInternal(
                    page,
                    EXPORT_BATCH_SIZE,
                    EXPORT_BATCH_SIZE,
                    search,
                    role,
                    actionType,
                    from,
                    to
            );
            if (batch == null || batch.isEmpty()) {
                break;
            }
            int remaining = EXPORT_MAX_ROWS - collected.size();
            List<AuditLogDto> content = batch.getContent();
            if (content.size() <= remaining) {
                collected.addAll(content);
            } else {
                collected.addAll(content.subList(0, remaining));
            }
            if (!batch.hasNext()) {
                break;
            }
            page++;
        }
        return collected;
    }

    @Transactional(readOnly = true)
    public Page<AuditLogDto> search(
            int page,
            int size,
            String search,
            String role,
            String actionType,
            Instant from,
            Instant to
    ) {
        return searchInternal(page, size, MAX_PAGE_SIZE, search, role, actionType, from, to);
    }

    private Page<AuditLogDto> searchInternal(
            int page,
            int size,
            int maxPageSize,
            String search,
            String role,
            String actionType,
            Instant from,
            Instant to
    ) {
        int safePage = Math.max(0, page);
        int safeSize = Math.max(1, Math.min(size, maxPageSize));
        Pageable pageable = PageRequest.of(
                safePage,
                safeSize,
                Sort.by(Sort.Direction.DESC, "timestamp")
        );

        if (from != null && to != null && from.isAfter(to)) {
            return Page.empty(pageable);
        }

        String trimmedSearch = search != null ? search.trim() : "";
        String searchPattern = null;
        Set<UUID> matchedUserIds = new HashSet<>();
        Set<String> matchedStudentCodesLower = new HashSet<>();
        Set<String> matchedTargetObjects = new HashSet<>();
        Set<String> matchedActionTypes = new HashSet<>();

        if (!trimmedSearch.isEmpty()) {
            String normalizedQuery = trimmedSearch.toLowerCase(Locale.ROOT);
            searchPattern = "%" + escapeLike(normalizedQuery) + "%";

            List<Student> matchedStudents = safeList(studentRepository.findMatchingForAuditSearch(searchPattern));
            int limit = Math.min(matchedStudents.size(), MAX_MATCHED_STUDENTS);
            for (int i = 0; i < limit; i++) {
                Student student = matchedStudents.get(i);
                if (student == null) {
                    continue;
                }
                if (student.getUserId() != null) {
                    matchedUserIds.add(student.getUserId());
                    matchedTargetObjects.add("USER:" + student.getUserId());
                }
                if (student.getStudentCode() != null && !student.getStudentCode().isBlank()) {
                    matchedStudentCodesLower.add(student.getStudentCode().trim().toLowerCase(Locale.ROOT));
                }
                if (student.getId() != null) {
                    matchedTargetObjects.add("STUDENT:" + student.getId());
                    matchedTargetObjects.add(student.getId().toString());
                }
            }

            for (Map.Entry<String, String> entry : ACTION_SEARCH_KEYWORDS.entrySet()) {
                if (entry.getValue().contains(normalizedQuery)) {
                    matchedActionTypes.add(entry.getKey());
                }
            }
        }

        String finalPattern = searchPattern;
        String trimmedRole = role != null ? role.trim().toUpperCase(Locale.ROOT) : "";
        String trimmedAction = actionType != null ? actionType.trim().toUpperCase(Locale.ROOT) : "";

        Specification<AuditLog> spec = (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();

            if (from != null) {
                predicates.add(cb.greaterThanOrEqualTo(root.get("timestamp"), from));
            }
            if (to != null) {
                predicates.add(cb.lessThanOrEqualTo(root.get("timestamp"), to));
            }
            if (!trimmedAction.isEmpty()) {
                predicates.add(cb.equal(cb.upper(root.get("actionType")), trimmedAction));
            }
            if (!trimmedRole.isEmpty()) {
                if ("STUDENT".equals(trimmedRole)) {
                    predicates.add(cb.upper(root.get("role")).in(List.of("STUDENT", "PARTICIPANT")));
                } else if ("INSTRUCTOR".equals(trimmedRole)) {
                    predicates.add(cb.upper(root.get("role")).in(List.of("INSTRUCTOR", "STAFF")));
                } else {
                    predicates.add(cb.equal(cb.upper(root.get("role")), trimmedRole));
                }
            }
            if (finalPattern != null) {
                List<Predicate> orPredicates = new ArrayList<>();
                orPredicates.add(cb.like(cb.lower(cb.coalesce(root.get("username"), "")), finalPattern, '\\'));
                orPredicates.add(cb.like(cb.lower(cb.coalesce(root.get("actionType"), "")), finalPattern, '\\'));
                orPredicates.add(cb.like(cb.lower(cb.coalesce(root.get("targetObject"), "")), finalPattern, '\\'));
                orPredicates.add(cb.like(cb.lower(cb.coalesce(root.get("oldValue"), "")), finalPattern, '\\'));
                orPredicates.add(cb.like(cb.lower(cb.coalesce(root.get("newValue"), "")), finalPattern, '\\'));
                orPredicates.add(cb.like(cb.lower(cb.coalesce(root.get("ipAddress"), "")), finalPattern, '\\'));

                if (!matchedUserIds.isEmpty()) {
                    orPredicates.add(root.get("userId").in(matchedUserIds));
                }
                if (!matchedStudentCodesLower.isEmpty()) {
                    orPredicates.add(cb.lower(root.get("username")).in(matchedStudentCodesLower));
                }
                if (!matchedTargetObjects.isEmpty()) {
                    orPredicates.add(root.get("targetObject").in(matchedTargetObjects));
                }
                if (!matchedActionTypes.isEmpty()) {
                    orPredicates.add(root.get("actionType").in(matchedActionTypes));
                }

                predicates.add(cb.or(orPredicates.toArray(Predicate[]::new)));
            }

            return cb.and(predicates.toArray(Predicate[]::new));
        };

        Page<AuditLog> rawPage = auditLogRepository.findAll(spec, pageable);
        if (rawPage == null) {
            return Page.empty(pageable);
        }
        List<AuditLogDto> enriched = enrich(rawPage.getContent());
        return new PageImpl<>(enriched, pageable, rawPage.getTotalElements());
    }

    @Transactional(readOnly = true)
    public List<AuditLogDto> getRecent(int limit) {
        int safeLimit = Math.max(1, Math.min(limit, 50));
        Page<AuditLog> page = auditLogRepository.findAll(
                PageRequest.of(0, safeLimit, Sort.by(Sort.Direction.DESC, "timestamp"))
        );
        return page != null ? enrich(page.getContent()) : List.of();
    }

    @Transactional(readOnly = true)
    public List<String> getDistinctActionTypes() {
        return safeList(auditLogRepository.findDistinctActionTypes());
    }

    List<AuditLogDto> enrich(List<AuditLog> logs) {
        if (logs == null || logs.isEmpty()) {
            return List.of();
        }

        Set<UUID> userIds = new HashSet<>();
        Set<UUID> studentIds = new HashSet<>();
        Set<UUID> targetUserIds = new HashSet<>();

        for (AuditLog log : logs) {
            if (log == null) {
                continue;
            }
            if (log.getUserId() != null) {
                userIds.add(log.getUserId());
            }
            ParsedTarget target = parseTarget(log.getTargetObject(), log.getActionType());
            if (target != null) {
                if (target.kind == TargetKind.STUDENT) {
                    studentIds.add(target.id);
                } else if (target.kind == TargetKind.USER) {
                    userIds.add(target.id);
                    targetUserIds.add(target.id);
                }
            }
        }

        Map<UUID, Student> studentsByUserId = new HashMap<>();
        if (!userIds.isEmpty()) {
            for (Student student : safeList(studentRepository.findAllWithAcademicGroupByUserIdIn(userIds))) {
                if (student != null && student.getUserId() != null) {
                    studentsByUserId.put(student.getUserId(), student);
                }
            }
        }

        Map<UUID, Student> studentsById = new HashMap<>();
        if (!studentIds.isEmpty()) {
            for (Student student : safeList(studentRepository.findAllWithAcademicGroupByIdIn(studentIds))) {
                if (student != null && student.getId() != null) {
                    studentsById.put(student.getId(), student);
                }
            }
        }

        Set<String> fallbackCodesLower = new HashSet<>();
        for (AuditLog log : logs) {
            if (log == null) {
                continue;
            }
            boolean hasActorById = log.getUserId() != null && studentsByUserId.containsKey(log.getUserId());
            if (!hasActorById && isCandidateStudentCode(log.getUsername())) {
                fallbackCodesLower.add(log.getUsername().trim().toLowerCase(Locale.ROOT));
            }
        }

        Map<String, Student> studentsByCode = new HashMap<>();
        if (!fallbackCodesLower.isEmpty()) {
            for (Student student : safeList(studentRepository.findAllWithAcademicGroupByStudentCodeLowerIn(fallbackCodesLower))) {
                if (student != null && student.getStudentCode() != null && !student.getStudentCode().isBlank()) {
                    studentsByCode.put(student.getStudentCode().trim().toLowerCase(Locale.ROOT), student);
                }
            }
        }

        Set<UUID> missingTargetUserIds = new HashSet<>();
        for (UUID uid : targetUserIds) {
            if (!studentsByUserId.containsKey(uid)) {
                missingTargetUserIds.add(uid);
            }
        }

        Map<UUID, User> usersById = new HashMap<>();
        if (!missingTargetUserIds.isEmpty()) {
            for (User user : safeList(userRepository.findAllById(missingTargetUserIds))) {
                if (user != null && user.getId() != null) {
                    usersById.put(user.getId(), user);
                }
            }
        }

        List<AuditLogDto> result = new ArrayList<>(logs.size());
        for (AuditLog log : logs) {
            if (log == null) {
                continue;
            }
            Student actorStudent = log.getUserId() != null ? studentsByUserId.get(log.getUserId()) : null;
            if (actorStudent == null && isCandidateStudentCode(log.getUsername())) {
                actorStudent = studentsByCode.get(log.getUsername().trim().toLowerCase(Locale.ROOT));
            }

            String actorFullName = actorStudent != null ? actorStudent.getFullName() : null;
            String actorGroupName = (actorStudent != null && actorStudent.getAcademicGroup() != null)
                    ? actorStudent.getAcademicGroup().getName()
                    : null;

            String targetLabel = resolveTargetLabel(log, studentsById, studentsByUserId, usersById);
            result.add(AuditLogDto.from(log, actorFullName, actorGroupName, targetLabel));
        }

        return result;
    }

    private static String resolveTargetLabel(
            AuditLog log,
            Map<UUID, Student> studentsById,
            Map<UUID, Student> studentsByUserId,
            Map<UUID, User> usersById
    ) {
        ParsedTarget target = parseTarget(log.getTargetObject(), log.getActionType());
        if (target == null) {
            return null;
        }
        if (target.kind == TargetKind.STUDENT) {
            Student student = studentsById.get(target.id);
            if (student == null) {
                return null;
            }
            if (target.labNumber != null && !target.labNumber.isBlank()) {
                return student.getFullName() + " (ЛР №" + target.labNumber + ")";
            }
            return student.getFullName();
        }
        if (target.kind == TargetKind.USER) {
            Student student = studentsByUserId.get(target.id);
            if (student != null) {
                return student.getFullName();
            }
            User user = usersById.get(target.id);
            if (user != null && user.getUsername() != null && !user.getUsername().isBlank()) {
                return user.getUsername();
            }
        }
        return null;
    }

    private static ParsedTarget parseTarget(String targetObject, String actionType) {
        if (targetObject == null || targetObject.isBlank()) {
            return null;
        }
        String trimmed = targetObject.trim();
        if (trimmed.startsWith("STUDENT:")) {
            String rest = trimmed.substring("STUDENT:".length());
            int labIdx = rest.indexOf(":LAB:");
            if (labIdx > 0) {
                UUID id = tryParseUuid(rest.substring(0, labIdx));
                String labNumber = rest.substring(labIdx + ":LAB:".length()).trim();
                return id != null ? new ParsedTarget(TargetKind.STUDENT, id, labNumber) : null;
            }
            UUID id = tryParseUuid(rest);
            return id != null ? new ParsedTarget(TargetKind.STUDENT, id, null) : null;
        }
        if (trimmed.startsWith("USER:")) {
            UUID id = tryParseUuid(trimmed.substring("USER:".length()));
            return id != null ? new ParsedTarget(TargetKind.USER, id, null) : null;
        }
        if (actionType != null && actionType.startsWith("STUDENT_")) {
            UUID id = tryParseUuid(trimmed);
            return id != null ? new ParsedTarget(TargetKind.STUDENT, id, null) : null;
        }
        return null;
    }

    private static UUID tryParseUuid(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            return UUID.fromString(raw.trim());
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }

    private static boolean isCandidateStudentCode(String username) {
        if (username == null || username.isBlank()) {
            return false;
        }
        return !SYSTEM_USERNAMES.contains(username.trim().toUpperCase(Locale.ROOT));
    }

    private static String escapeLike(String value) {
        return value
                .replace("\\", "\\\\")
                .replace("%", "\\%")
                .replace("_", "\\_");
    }

    private static <T> List<T> safeList(Collection<T> list) {
        if (list == null || list.isEmpty()) {
            return List.of();
        }
        return list instanceof List<T> l ? l : new ArrayList<>(list);
    }

    private enum TargetKind {
        STUDENT,
        USER
    }

    private record ParsedTarget(TargetKind kind, UUID id, String labNumber) {}
}
