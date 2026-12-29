package com.arcx.ctfplatform.audit.entity;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "audit_retention_settings")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AuditRetentionSettings {

    public static final short SINGLETON_ID = 1;
    public static final int DEFAULT_RETENTION_DAYS = 180;

    @Id
    @Builder.Default
    private Short id = SINGLETON_ID;

    @Column(name = "auto_cleanup_enabled", nullable = false)
    @Builder.Default
    private boolean autoCleanupEnabled = false;

    @Column(name = "retention_days", nullable = false)
    @Builder.Default
    private int retentionDays = DEFAULT_RETENTION_DAYS;

    @Column(name = "last_cleanup_at")
    private Instant lastCleanupAt;

    @Column(name = "last_deleted_count", nullable = false)
    @Builder.Default
    private long lastDeletedCount = 0L;

    @Column(name = "updated_at", nullable = false)
    @Builder.Default
    private Instant updatedAt = Instant.now();

    @PrePersist
    @PreUpdate
    protected void touchUpdatedAt() {
        if (this.id == null) {
            this.id = SINGLETON_ID;
        }
        if (this.updatedAt == null) {
            this.updatedAt = Instant.now();
        }
    }
}
