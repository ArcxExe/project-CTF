package com.arcx.ctfplatform.competitions.entity;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.JoinTable;
import jakarta.persistence.ManyToMany;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.BatchSize;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import com.arcx.ctfplatform.academic.entity.AcademicFlow;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.challenges.entity.CtfTask;
import com.arcx.ctfplatform.common.visibility.VisibilityScope;

@Entity
@Table(name = "competitions")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@EqualsAndHashCode(of = "id")
public class Competition {

    @Id
    @GeneratedValue
    private UUID id;

    @Column(nullable = false, length = 200)
    private String title;

    @Column(columnDefinition = "TEXT")
    private String description;

    @Column(name = "start_date")
    private Instant startDate;

    @Column(name = "end_date")
    private Instant endDate;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private CompetitionStatus status;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "sum_test_points", nullable = false)
    @Builder.Default
    private boolean sumTestPoints = false;

    @Column(name = "leaderboard_hidden", nullable = false)
    @Builder.Default
    private boolean leaderboardHidden = false;

    @Column(name = "test_mode", nullable = false)
    @Builder.Default
    private boolean testMode = false;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "hidden_student_ids", columnDefinition = "jsonb")
    @Builder.Default
    private List<UUID> hiddenStudentIds = new ArrayList<>();

    @ManyToMany
    @BatchSize(size = 64)
    @JoinTable(
        name = "competition_tasks",
        joinColumns = @JoinColumn(name = "competition_id"),
        inverseJoinColumns = @JoinColumn(name = "task_id")
    )
    @Builder.Default
    private Set<CtfTask> tasks = new LinkedHashSet<>();

    @Enumerated(EnumType.STRING)
    @Column(name = "visibility_scope", nullable = false, length = 20)
    @Builder.Default
    private VisibilityScope visibilityScope = VisibilityScope.ALL;

    @ManyToMany
    @BatchSize(size = 64)
    @JoinTable(
        name = "competition_flows",
        joinColumns = @JoinColumn(name = "competition_id"),
        inverseJoinColumns = @JoinColumn(name = "flow_id")
    )
    @Builder.Default
    private Set<AcademicFlow> targetFlows = new LinkedHashSet<>();

    @ManyToMany
    @BatchSize(size = 64)
    @JoinTable(
        name = "competition_groups",
        joinColumns = @JoinColumn(name = "competition_id"),
        inverseJoinColumns = @JoinColumn(name = "group_id")
    )
    @Builder.Default
    private Set<AcademicGroup> targetGroups = new LinkedHashSet<>();

    @PrePersist
    protected void onCreate() {
        this.createdAt = Instant.now();
        if (this.status == null) {
            this.status = CompetitionStatus.DRAFT;
        }
        if (this.visibilityScope == null) {
            this.visibilityScope = VisibilityScope.ALL;
        }
    }
}
