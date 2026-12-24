package com.arcx.ctfplatform.students.entity.lab;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

import com.arcx.ctfplatform.academic.entity.Student;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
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
@Table(name = "student_lab_history")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@EqualsAndHashCode(of = "id")
public class StudentLabHistory {

    @Id
    @GeneratedValue
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "student_id", referencedColumnName = "id", nullable = false)
    private Student student;

    @Column(name = "lab_number", nullable = false)
    private int labNumber;

    @Enumerated(EnumType.STRING)
    @Column(name = "source", nullable = false, length = 32)
    private LabHistorySource source;

    @Column(name = "old_score", precision = 8, scale = 2)
    private BigDecimal oldScore;

    @Column(name = "new_score", precision = 8, scale = 2)
    private BigDecimal newScore;

    @Column(name = "delta", nullable = false, precision = 8, scale = 2)
    @Builder.Default
    private BigDecimal delta = BigDecimal.ZERO;

    @Column(name = "old_accepted")
    private Boolean oldAccepted;

    @Column(name = "new_accepted")
    private Boolean newAccepted;

    @Column(name = "reason", nullable = false, columnDefinition = "TEXT")
    private String reason;

    @Column(name = "actor_user_id")
    private UUID actorUserId;

    @Column(name = "actor_name", length = 120)
    private String actorName;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    protected void onCreate() {
        if (this.createdAt == null) {
            this.createdAt = Instant.now();
        }
        if (this.delta == null) {
            this.delta = BigDecimal.ZERO;
        }
    }
}
