package com.arcx.ctfplatform.tests.entity;

import java.time.Instant;
import java.util.Collection;
import java.util.LinkedHashSet;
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
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.BatchSize;

import com.arcx.ctfplatform.academic.entity.AcademicFlow;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.challenges.entity.CtfTask;
import com.arcx.ctfplatform.common.visibility.VisibilityScope;

@Entity
@Table(name = "tests")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@EqualsAndHashCode(of = "id")
public class Test {

    @Id
    @GeneratedValue
    private UUID id;

    @Column(name = "competition_id")
    private UUID competitionId;

    @Column(name = "required_for_ctf_access", nullable = false)
    @Builder.Default
    private boolean requiredForCtfAccess = false;

    @Column(nullable = false, length = 200)
    private String title;

    @Column(columnDefinition = "TEXT")
    private String description;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private TestStatus status;

    @Enumerated(EnumType.STRING)
    @Column(length = 30)
    @Builder.Default
    private TestType type = TestType.LECTURE;

    @Column(name = "kt_number")
    private Integer ktNumber;

    private static final java.util.regex.Pattern KT_NUMBER_PATTERN = java.util.regex.Pattern.compile(
            "(?:кт|kt|контрольн(?:ая|ой)\\s*(?:точк[аиеу]|работ[аыеу])?)\\s*[№#\\-–—:]?\\s*([1-9]|1[0-2])(?!\\d)",
            java.util.regex.Pattern.CASE_INSENSITIVE | java.util.regex.Pattern.UNICODE_CASE
    );

    public boolean isControlPoint() {
        if (type != null) {
            return type.isControlPoint();
        }
        return title != null && (title.toUpperCase().contains("КТ") || title.toLowerCase().contains("контрольн"));
    }

    public Integer getEffectiveKtNumber() {
        if (ktNumber != null && ktNumber >= 1 && ktNumber <= 12) {
            return ktNumber;
        }
        if (title != null && isControlPoint()) {
            java.util.regex.Matcher matcher = KT_NUMBER_PATTERN.matcher(title);
            if (matcher.find()) {
                return Integer.parseInt(matcher.group(1));
            }
        }
        return null;
    }

    @Column(name = "time_limit_minutes", nullable = false)
    @Builder.Default
    private java.lang.Integer timeLimitMinutes = 60;

    @Column(name = "passing_score", nullable = false)
    @Builder.Default
    private java.lang.Integer passingScore = 50;

    @Column(name = "show_answers_after_submit", nullable = false)
    @Builder.Default
    private boolean showAnswersAfterSubmit = true;

    @Column(name = "answers_visible_until")
    private Instant answersVisibleUntil;

    @Column(name = "max_attempts", nullable = false)
    @Builder.Default
    private Integer maxAttempts = 1;

    @Column(name = "questions_count", nullable = false)
    @Builder.Default
    private java.lang.Integer questionsCount = 0;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @ManyToMany
    @BatchSize(size = 64)
    @JoinTable(
        name = "test_tasks",
        joinColumns = @JoinColumn(name = "test_id"),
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
        name = "test_flows",
        joinColumns = @JoinColumn(name = "test_id"),
        inverseJoinColumns = @JoinColumn(name = "flow_id")
    )
    @Builder.Default
    private Set<AcademicFlow> targetFlows = new LinkedHashSet<>();

    @ManyToMany
    @BatchSize(size = 64)
    @JoinTable(
        name = "test_groups",
        joinColumns = @JoinColumn(name = "test_id"),
        inverseJoinColumns = @JoinColumn(name = "group_id")
    )
    @Builder.Default
    private Set<AcademicGroup> targetGroups = new LinkedHashSet<>();

    @PrePersist
    protected void onCreate() {
        this.createdAt = Instant.now();
        this.updatedAt = Instant.now();
        if (this.status == null) {
            this.status = TestStatus.DRAFT;
        }
        if (this.visibilityScope == null) {
            this.visibilityScope = VisibilityScope.ALL;
        }
        if (this.maxAttempts == null || this.maxAttempts < 1) {
            this.maxAttempts = 1;
        }
    }

    @PreUpdate
    protected void onUpdate() {
        this.updatedAt = Instant.now();
        if (this.maxAttempts == null || this.maxAttempts < 1) {
            this.maxAttempts = 1;
        }
    }

    public static class TestBuilder {
        public TestBuilder tasks(Collection<CtfTask> tasks) {
            this.tasks$value = tasks != null ? new LinkedHashSet<>(tasks) : new LinkedHashSet<>();
            this.tasks$set = true;
            return this;
        }
    }
}
