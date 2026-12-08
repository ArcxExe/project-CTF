package com.arcx.ctfplatform.attempts.entity;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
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
        name = "student_task_opens",
        uniqueConstraints = @UniqueConstraint(
                name = "uq_student_task_opens_student_task",
                columnNames = {"student_id", "task_id"}
        )
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@EqualsAndHashCode(of = "id")
public class StudentTaskOpen {

    @Id
    private UUID id;

    @Column(name = "student_id", nullable = false)
    private UUID studentId;

    @Column(name = "task_id", nullable = false)
    private UUID taskId;

    @Column(name = "first_opened_at", nullable = false, updatable = false)
    private Instant firstOpenedAt;
}
