package com.arcx.ctfplatform.tests.entity;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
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
        name = "quiz_attempt_answers",
        uniqueConstraints = @UniqueConstraint(
                name = "uq_quiz_attempt_answers_attempt_question",
                columnNames = {"attempt_id", "question_id"}
        )
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@EqualsAndHashCode(of = "id")
public class QuizAttemptAnswer {

    @Id
    @GeneratedValue
    private UUID id;

    @Column(name = "attempt_id", nullable = false)
    private UUID attemptId;

    @Column(name = "question_id", nullable = false)
    private UUID questionId;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "selected_option_ids", columnDefinition = "jsonb", nullable = false)
    @Builder.Default
    private List<String> selectedOptionIds = new ArrayList<>();

    @Column(name = "text_answer", columnDefinition = "TEXT")
    private String textAnswer;

    @Column(name = "auto_is_correct")
    private Boolean autoIsCorrect;

    @Column(name = "auto_points", nullable = false)
    @Builder.Default
    private Double autoPoints = 0.0;

    @Column(name = "manual_is_correct")
    private Boolean manualIsCorrect;

    @Column(name = "awarded_points", nullable = false)
    @Builder.Default
    private Double awardedPoints = 0.0;

    @Column(name = "is_manually_graded", nullable = false)
    @Builder.Default
    private boolean manuallyGraded = false;

    @Column(name = "manual_comment", columnDefinition = "TEXT")
    private String manualComment;

    @Column(name = "graded_by")
    private UUID gradedBy;

    @Column(name = "graded_at")
    private Instant gradedAt;
}
