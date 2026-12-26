package com.arcx.ctfplatform.modifiers.dto;

import java.time.Instant;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.hibernate.Hibernate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.common.config.IMapping;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.repository.CompetitionRepository;
import com.arcx.ctfplatform.modifiers.entity.ScoreAdjustment;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.repository.UserRepository;

public record ScoreAdjustmentResponse(
        UUID id,
        UUID studentId,
        String studentName,
        String username,
        UUID competitionId,
        Integer points,
        String reason,
        Instant createdAt,
        UUID groupId,
        String groupName,
        String competitionTitle,
        String createdBy
) {
    public ScoreAdjustmentResponse(
            UUID id,
            UUID studentId,
            String studentName,
            String username,
            UUID competitionId,
            Integer points,
            String reason,
            Instant createdAt
    ) {
        this(id, studentId, studentName, username, competitionId, points, reason, createdAt, null, null, null, null);
    }

    public ScoreAdjustmentResponse(
            UUID id,
            UUID studentId,
            String studentName,
            String username,
            UUID competitionId,
            Integer points,
            String reason,
            Instant createdAt,
            UUID groupId,
            String groupName,
            String competitionTitle
    ) {
        this(id, studentId, studentName, username, competitionId, points, reason, createdAt, groupId, groupName, competitionTitle, null);
    }

    @Component
    public static class Mapper implements IMapping<ScoreAdjustment, ScoreAdjustmentResponse> {
        private final StudentRepository studentRepository;
        private final UserRepository userRepository;
        private final CompetitionRepository competitionRepository;

        public Mapper(StudentRepository studentRepository,
                      UserRepository userRepository) {
            this(studentRepository, userRepository, null);
        }

        @Autowired
        public Mapper(StudentRepository studentRepository,
                      UserRepository userRepository,
                      @Autowired(required = false) CompetitionRepository competitionRepository) {
            this.studentRepository = studentRepository;
            this.userRepository = userRepository;
            this.competitionRepository = competitionRepository;
        }

        @Override
        public ScoreAdjustmentResponse mapping(ScoreAdjustment from) {
            if (from == null) {
                return null;
            }
            Student student = null;
            if (from.getStudentId() != null) {
                student = studentRepository.findByIdWithAcademicGroup(from.getStudentId())
                        .or(() -> studentRepository.findById(from.getStudentId()))
                        .orElse(null);
            }
            User user = (student != null && student.getUserId() != null)
                    ? userRepository.findById(student.getUserId()).orElse(null)
                    : null;
            String competitionTitle = null;
            if (from.getCompetitionId() != null && competitionRepository != null) {
                competitionTitle = competitionRepository.findById(from.getCompetitionId())
                        .map(Competition::getTitle)
                        .orElse(null);
            }
            User author = from.getCreatedByUserId() != null
                    ? userRepository.findById(from.getCreatedByUserId()).orElse(null)
                    : null;
            return toResponse(from, student, user, competitionTitle, author);
        }

        @Override
        public List<ScoreAdjustmentResponse> mappingList(List<ScoreAdjustment> from) {
            if (from == null || from.isEmpty()) {
                return Collections.emptyList();
            }
            Set<UUID> studentIds = from.stream()
                    .filter(Objects::nonNull)
                    .map(ScoreAdjustment::getStudentId)
                    .filter(Objects::nonNull)
                    .collect(Collectors.toSet());
            List<Student> loadedStudents = Collections.emptyList();
            if (!studentIds.isEmpty()) {
                List<Student> withGroup = studentRepository.findAllWithAcademicGroupByIdIn(studentIds);
                loadedStudents = (withGroup != null && !withGroup.isEmpty())
                        ? withGroup
                        : studentRepository.findAllById(studentIds);
            }
            Map<UUID, Student> studentMap = loadedStudents.stream()
                    .filter(Objects::nonNull)
                    .collect(Collectors.toMap(Student::getId, Function.identity(), (a, b) -> a));

            Set<UUID> userIds = studentMap.values().stream()
                    .map(Student::getUserId)
                    .filter(Objects::nonNull)
                    .collect(Collectors.toSet());
            for (ScoreAdjustment adj : from) {
                if (adj != null && adj.getCreatedByUserId() != null) {
                    userIds.add(adj.getCreatedByUserId());
                }
            }
            Map<UUID, User> userMap = userIds.isEmpty()
                    ? Collections.emptyMap()
                    : userRepository.findAllById(userIds).stream()
                            .collect(Collectors.toMap(User::getId, Function.identity(), (a, b) -> a));

            Set<UUID> competitionIds = from.stream()
                    .filter(Objects::nonNull)
                    .map(ScoreAdjustment::getCompetitionId)
                    .filter(Objects::nonNull)
                    .collect(Collectors.toSet());
            Map<UUID, String> competitionTitleMap = (competitionIds.isEmpty() || competitionRepository == null)
                    ? Collections.emptyMap()
                    : competitionRepository.findAllById(competitionIds).stream()
                            .filter(c -> c != null && c.getId() != null && c.getTitle() != null)
                            .collect(Collectors.toMap(Competition::getId, Competition::getTitle, (a, b) -> a));

            return from.stream()
                    .filter(Objects::nonNull)
                    .map(adj -> {
                        Student student = adj.getStudentId() != null ? studentMap.get(adj.getStudentId()) : null;
                        User user = (student != null && student.getUserId() != null) ? userMap.get(student.getUserId()) : null;
                        String competitionTitle = adj.getCompetitionId() != null ? competitionTitleMap.get(adj.getCompetitionId()) : null;
                        User author = adj.getCreatedByUserId() != null ? userMap.get(adj.getCreatedByUserId()) : null;
                        return toResponse(adj, student, user, competitionTitle, author);
                    })
                    .collect(Collectors.toList());
        }

        private ScoreAdjustmentResponse toResponse(
                ScoreAdjustment from,
                Student student,
                User user,
                String competitionTitle,
                User author
        ) {
            String studentName = "Неизвестно";
            String username = "Неизвестно";
            UUID groupId = null;
            String groupName = null;
            if (student != null) {
                String full = student.getFullName();
                studentName = (full != null && !full.isBlank()) ? full : "Неизвестно";
                if (user != null) {
                    username = user.getUsername() != null ? user.getUsername() : user.getEmail();
                }
                AcademicGroup group = student.getAcademicGroup();
                if (group != null && Hibernate.isInitialized(group)) {
                    groupId = group.getId();
                    groupName = group.getName();
                }
            }
            String createdBy = null;
            if (author != null) {
                createdBy = (author.getUsername() != null && !author.getUsername().isBlank())
                        ? author.getUsername()
                        : author.getEmail();
            }
            return new ScoreAdjustmentResponse(
                    from.getId(),
                    from.getStudentId(),
                    studentName,
                    username,
                    from.getCompetitionId(),
                    from.getPoints(),
                    from.getReason(),
                    from.getCreatedAt(),
                    groupId,
                    groupName,
                    competitionTitle,
                    createdBy
            );
        }
    }
}
