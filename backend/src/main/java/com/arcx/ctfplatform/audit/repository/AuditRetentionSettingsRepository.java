package com.arcx.ctfplatform.audit.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import com.arcx.ctfplatform.audit.entity.AuditRetentionSettings;

@Repository
public interface AuditRetentionSettingsRepository extends JpaRepository<AuditRetentionSettings, Short> {
}
