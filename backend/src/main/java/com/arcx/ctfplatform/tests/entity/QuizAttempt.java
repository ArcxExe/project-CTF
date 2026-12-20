package com.arcx.ctfplatform.tests.entity;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Transient;
import jakarta.persistence.UniqueConstraint;
import jakarta.persistence.Version;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(
        name = "quiz_attempts",
        uniqueConstraints = @UniqueConstraint(
                name = "uq_quiz_attempts_quiz_student",
                columnNames = {"quiz_id", "student_id"}
        )
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@EqualsAndHashCode(of = "id")
public class QuizAttempt {

    @Id
    @GeneratedValue
    private UUID id;

    @Version
    @Column(name = "version", nullable = false)
    @Builder.Default
    private Long version = 0L;

    @Column(name = "quiz_id", nullable = false)
    private UUID quizId;

    @Column(name = "student_id", nullable = false)
    private UUID studentId;

    @Column(name = "started_at", nullable = false)
    private Instant startedAt;

    @Column(name = "completed_at")
    private Instant completedAt;

    @Column(name = "score", nullable = false)
    @Builder.Default
    private Double score = 0.0;

    public void setScore(Number score) {
        this.score = score != null ? score.doubleValue() : 0.0;
    }

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false)
    @Builder.Default
    private QuizAttemptStatus status = QuizAttemptStatus.IN_PROGRESS;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "draft_answers", columnDefinition = "jsonb")
    @Builder.Default
    private Map<String, List<String>> draftAnswers = new HashMap<>();

    @Column(name = "auto_closed_by_timeout", nullable = false)
    @Builder.Default
    private boolean autoClosedByTimeout = false;

    @Column(name = "reviewed_by")
    private UUID reviewedBy;

    @Column(name = "reviewed_at")
    private Instant reviewedAt;

    @Column(name = "review_comment", columnDefinition = "TEXT")
    private String reviewComment;

    @Transient
    private Instant serverNow;

    @Transient
    private Long remainingSeconds;

    public static class QuizAttemptBuilder {
        public QuizAttemptBuilder score(Number score) {
            this.score$value = score != null ? score.doubleValue() : 0.0;
            this.score$set = true;
            return this;
        }
    }
}
