package com.arcx.ctfplatform.support.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "ai_support_settings")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AiSupportSettings {

    @Id
    private Short id;

    @Column(nullable = false)
    @Builder.Default
    private boolean enabled = false;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 32)
    @Builder.Default
    private AiProvider provider = AiProvider.OPENROUTER;

    @Column(name = "api_base_url", length = 500)
    private String apiBaseUrl;

    @Column(name = "api_key_encrypted", columnDefinition = "TEXT")
    private String apiKeyEncrypted;

    @Column(name = "api_key_masked", length = 64)
    private String apiKeyMasked;

    @Column(nullable = false, length = 150)
    @Builder.Default
    private String model = AiProvider.OPENROUTER.defaultModel();

    @Column(name = "system_prompt", nullable = false, columnDefinition = "TEXT")
    private String systemPrompt;

    @Column(name = "include_student_progress", nullable = false)
    @Builder.Default
    private boolean includeStudentProgress = true;

    @Column(name = "include_grading_scale", nullable = false)
    @Builder.Default
    private boolean includeGradingScale = true;

    @Column(name = "include_ctf_tasks", nullable = false)
    @Builder.Default
    private boolean includeCtfTasks = true;

    @Column(name = "include_materials", nullable = false)
    @Builder.Default
    private boolean includeMaterials = true;

    @Column(name = "daily_message_limit", nullable = false)
    @Builder.Default
    private int dailyMessageLimit = 30;

    @Column(name = "max_history_messages", nullable = false)
    @Builder.Default
    private int maxHistoryMessages = 10;

    @Column(name = "max_message_length", nullable = false)
    @Builder.Default
    private int maxMessageLength = 2000;

    @Column(name = "max_context_chars", nullable = false)
    @Builder.Default
    private int maxContextChars = 6000;

    @Column(name = "last_error", columnDefinition = "TEXT")
    private String lastError;

    @Column(name = "last_error_at")
    private Instant lastErrorAt;

    @Column(name = "updated_by")
    private UUID updatedBy;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    protected void onCreate() {
        if (this.id == null) {
            this.id = 1;
        }
        if (this.updatedAt == null) {
            this.updatedAt = Instant.now();
        }
    }

    @PreUpdate
    protected void onUpdate() {
        this.updatedAt = Instant.now();
    }
}
