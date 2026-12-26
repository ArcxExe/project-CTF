package com.arcx.ctfplatform.tests.entity;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(
        name = "test_student_attempt_grants",
        uniqueConstraints = @UniqueConstraint(
                name = "uq_test_student_attempt_grant",
                columnNames = {"test_id", "student_id"}
        )
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@EqualsAndHashCode(of = "id")
public class TestStudentAttemptGrant {

    @Id
    @GeneratedValue
    private UUID id;

    @Column(name = "test_id", nullable = false)
    private UUID testId;

    @Column(name = "student_id", nullable = false)
    private UUID studentId;

    @Column(name = "extra_attempts", nullable = false)
    @Builder.Default
    private int extraAttempts = 0;

    @Column(name = "granted_by")
    private UUID grantedBy;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    @PreUpdate
    protected void touchUpdatedAt() {
        this.updatedAt = Instant.now();
        if (this.extraAttempts < 0) {
            this.extraAttempts = 0;
        }
    }
}
