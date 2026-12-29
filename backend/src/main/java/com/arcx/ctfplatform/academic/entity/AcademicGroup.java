package com.arcx.ctfplatform.academic.entity;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.hibernate.Hibernate;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import com.arcx.ctfplatform.academic.model.GroupCurriculum;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "academic_groups")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@EqualsAndHashCode(of = "id")
public class AcademicGroup {

    public static final int DEFAULT_CTF_NORM = 40;
    public static final int MIN_CTF_NORM = 1;
    public static final int MAX_CTF_NORM = 100_000;

    public static final int DEFAULT_LECTURES_COUNT = 8;
    public static final int DEFAULT_PRACTICES_COUNT = 8;
    public static final int MIN_ATTENDANCE_SESSIONS = 1;
    public static final int MAX_ATTENDANCE_SESSIONS = 30;

    @Id
    @GeneratedValue
    private UUID id;

    @Column(nullable = false, length = 50)
    private String name;

    @ManyToOne
    @JoinColumn(name = "flow_id")
    private AcademicFlow academicFlow;

    public UUID getStreamId() {
        return academicFlow != null ? academicFlow.getId() : null;
    }

    public void setStreamId(UUID streamId) {
        if (streamId == null) {
            this.academicFlow = null;
        } else {
            this.academicFlow = AcademicFlow.builder().id(streamId).build();
        }
    }

    @Column(name = "max_labs", nullable = false)
    @Builder.Default
    private Integer maxLabs = 0;

    @Column(name = "kt_count", nullable = false)
    @Builder.Default
    private Integer ktCount = GroupCurriculum.DEFAULT_KT_COUNT;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "lab_configs", columnDefinition = "jsonb")
    private List<GroupCurriculum.GroupLabConfig> labConfigs;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "kt_configs", columnDefinition = "jsonb")
    private List<GroupCurriculum.GroupKtConfig> ktConfigs;

    @Column(name = "ctf_norm", nullable = false)
    @Builder.Default
    private Integer ctfNorm = DEFAULT_CTF_NORM;

    @Column(name = "lectures_count", nullable = false)
    @Builder.Default
    private Integer lecturesCount = DEFAULT_LECTURES_COUNT;

    @Column(name = "practices_count", nullable = false)
    @Builder.Default
    private Integer practicesCount = DEFAULT_PRACTICES_COUNT;

    public GroupCurriculum resolveCurriculum() {
        return GroupCurriculum.resolve(this);
    }

    public static int resolveLecturesCount(AcademicGroup group) {
        if (group == null || group.getLecturesCount() == null
                || group.getLecturesCount() < MIN_ATTENDANCE_SESSIONS
                || group.getLecturesCount() > MAX_ATTENDANCE_SESSIONS) {
            return DEFAULT_LECTURES_COUNT;
        }
        return group.getLecturesCount();
    }

    public static int resolvePracticesCount(AcademicGroup group) {
        if (group == null || group.getPracticesCount() == null
                || group.getPracticesCount() < MIN_ATTENDANCE_SESSIONS
                || group.getPracticesCount() > MAX_ATTENDANCE_SESSIONS) {
            return DEFAULT_PRACTICES_COUNT;
        }
        return group.getPracticesCount();
    }

    public static int resolveCtfNorm(AcademicGroup group) {
        if (group == null || group.getCtfNorm() == null
                || group.getCtfNorm() < MIN_CTF_NORM
                || group.getCtfNorm() > MAX_CTF_NORM) {
            return DEFAULT_CTF_NORM;
        }
        return group.getCtfNorm();
    }

    public static int resolveStudentCtfNorm(Student student, Map<UUID, AcademicGroup> groupMap) {
        if (student == null) {
            return DEFAULT_CTF_NORM;
        }
        AcademicGroup group = null;
        AcademicGroup rawGroup = student.getAcademicGroup();
        UUID groupId = student.getGroupId();
        if (groupId != null && groupMap != null) {
            group = groupMap.get(groupId);
        }
        if (group == null && rawGroup != null && Hibernate.isInitialized(rawGroup)) {
            group = rawGroup;
        }
        return resolveCtfNorm(group);
    }

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    protected void onCreate() {
        this.createdAt = Instant.now();
    }
}
