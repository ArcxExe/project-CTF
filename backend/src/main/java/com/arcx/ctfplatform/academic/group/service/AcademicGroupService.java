package com.arcx.ctfplatform.academic.group.service;

import java.util.List;
import java.util.Objects;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import com.arcx.ctfplatform.academic.entity.AcademicFlow;
import com.arcx.ctfplatform.academic.group.dto.AcademicGroupRequestDTO;
import com.arcx.ctfplatform.academic.group.dto.AcademicGroupResponseDTO;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.repository.AcademicFlowRepository;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.common.config.IMapping;
import com.arcx.ctfplatform.common.storage.FileStorageService;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService;
import com.arcx.ctfplatform.materials.repository.CourseMaterialRepository;
import com.arcx.ctfplatform.users.entity.User;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class AcademicGroupService {

    private final AcademicGroupRepository repository;
    private final AcademicFlowRepository academicFlowRepository;
    private final IMapping<AcademicGroup, AcademicGroupResponseDTO> acMappingDTO;

    @Autowired(required = false)
    private CourseMaterialRepository courseMaterialRepository;

    @Autowired(required = false)
    private FileStorageService fileStorageService;

    @Autowired(required = false)
    private LeaderboardService leaderboardService;

    @Autowired(required = false)
    private AuditService auditService;

    public void setLeaderboardService(LeaderboardService leaderboardService) {
        this.leaderboardService = leaderboardService;
    }

    public void setAuditService(AuditService auditService) {
        this.auditService = auditService;
    }

    @Transactional(readOnly = true)
    public List<AcademicGroupResponseDTO> getAllGroup() {
        List<AcademicGroup> listAcademic = repository.findAll();
        return acMappingDTO.mappingList(listAcademic);

    }

    @Transactional(readOnly = true)
    public AcademicGroupResponseDTO getGroupById(UUID id) {
        AcademicGroup group = repository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Группа не найдена"));

        return acMappingDTO.mapping(group);

    }

    @Transactional
    public AcademicGroupResponseDTO createGroup(AcademicGroupRequestDTO request) {
        String trimmedName = normalizeGroupName(request != null ? request.name() : null);
        validateCtfNorm(request != null ? request.ctfNorm() : null);
        if (repository.existsByName(trimmedName) || repository.existsByNameIgnoreCase(trimmedName)) {
            throw new IllegalArgumentException("Группа с таким названием уже существует");
        }

        AcademicGroup entity = new AcademicGroup();
        entity.setName(trimmedName);
        entity.setAcademicFlow(resolveAcademicFlow(request.streamId()));
        if (request.maxLabs() != null) {
            entity.setMaxLabs(request.maxLabs());
        }
        entity.setCtfNorm(request.ctfNorm() != null ? request.ctfNorm() : AcademicGroup.DEFAULT_CTF_NORM);
        AcademicGroup response = repository.save(entity);

        logGroupAudit(
                "GROUP_CREATE",
                "GROUP:" + response.getId(),
                null,
                "name=" + response.getName() + ",ctfNorm=" + response.getCtfNorm()
        );
        broadcastLeaderboardUpdate();

        return acMappingDTO.mapping(response);
    }

    @Transactional
    public AcademicGroupResponseDTO updateGroup(UUID id, AcademicGroupRequestDTO request) {

        AcademicGroup academicGroup = repository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Группа не найдена"));

        String trimmedName = normalizeGroupName(request != null ? request.name() : null);
        validateCtfNorm(request != null ? request.ctfNorm() : null);
        if (academicGroup.getName() == null || !academicGroup.getName().equalsIgnoreCase(trimmedName)) {
            if (repository.existsByName(trimmedName) || repository.existsByNameIgnoreCase(trimmedName)) {
                throw new IllegalArgumentException("Группа с таким названием уже существует");
            }
        }
        int oldCtfNorm = AcademicGroup.resolveCtfNorm(academicGroup);
        academicGroup.setName(trimmedName);

        academicGroup.setAcademicFlow(resolveAcademicFlow(request.streamId()));
        if (request.maxLabs() != null) {
            academicGroup.setMaxLabs(request.maxLabs());
        }
        if (request.ctfNorm() != null) {
            academicGroup.setCtfNorm(request.ctfNorm());
        } else if (academicGroup.getCtfNorm() == null) {
            academicGroup.setCtfNorm(AcademicGroup.DEFAULT_CTF_NORM);
        }
        repository.save(academicGroup);

        int newCtfNorm = AcademicGroup.resolveCtfNorm(academicGroup);
        if (oldCtfNorm != newCtfNorm) {
            logGroupAudit(
                    "GROUP_CTF_NORM_UPDATE",
                    "GROUP:" + academicGroup.getId(),
                    "ctfNorm=" + oldCtfNorm,
                    "ctfNorm=" + newCtfNorm
            );
        }
        broadcastLeaderboardUpdate();

        return acMappingDTO.mapping(academicGroup);

    }

    private String normalizeGroupName(String rawName) {
        if (rawName == null || rawName.isBlank()) {
            throw new IllegalArgumentException("Название группы не может быть пустым");
        }
        return rawName.trim();
    }

    private AcademicFlow resolveAcademicFlow(UUID streamId) {
        if (streamId == null) {
            return null;
        }
        return academicFlowRepository.findById(streamId)
                .orElseThrow(() -> new IllegalArgumentException("Academic flow not found"));
    }

    @Transactional
    public void deleteGroupById(UUID id) {
        List<String> materialPaths = (courseMaterialRepository != null && fileStorageService != null)
                ? courseMaterialRepository.findStoredPathsByGroupId(id)
                : List.of();
        repository.deleteById(id);
        deleteMaterialsAfterCommit(materialPaths);
        broadcastLeaderboardUpdate();
    }

    private void validateCtfNorm(Integer ctfNorm) {
        if (ctfNorm != null && (ctfNorm < AcademicGroup.MIN_CTF_NORM || ctfNorm > AcademicGroup.MAX_CTF_NORM)) {
            throw new IllegalArgumentException("Норматив CTF должен быть целым числом от 1 до 100000");
        }
    }

    private void broadcastLeaderboardUpdate() {
        if (leaderboardService != null) {
            leaderboardService.broadcastUpdate();
        }
    }

    private void logGroupAudit(String action, String target, String oldVal, String newVal) {
        if (auditService == null) {
            return;
        }
        UUID actorId = null;
        String username = "ADMIN";
        String role = "ADMIN";
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null) {
            if (auth.getPrincipal() instanceof User u) {
                actorId = u.getId();
                if (u.getUsername() != null && !u.getUsername().isBlank()) {
                    username = u.getUsername();
                } else if (u.getEmail() != null && !u.getEmail().isBlank()) {
                    username = u.getEmail();
                }
                if (u.getRole() != null) {
                    role = u.getRole().name();
                }
            } else if (auth.getName() != null && !auth.getName().isBlank()) {
                username = auth.getName();
                if (auth.getAuthorities() != null) {
                    role = auth.getAuthorities().stream()
                            .filter(Objects::nonNull)
                            .map(GrantedAuthority::getAuthority)
                            .filter(Objects::nonNull)
                            .map(a -> a.startsWith("ROLE_") ? a.substring(5) : a)
                            .findFirst()
                            .orElse("ADMIN");
                }
            }
        }
        auditService.logEvent(actorId, username, role, action, target, oldVal, newVal, null);
    }

    private void deleteMaterialsAfterCommit(List<String> paths) {
        if (fileStorageService == null || paths == null || paths.isEmpty()) {
            return;
        }
        Runnable cleanup = () -> paths.forEach(fileStorageService::deleteMaterialQuietly);
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    cleanup.run();
                }
            });
        } else {
            cleanup.run();
        }
    }
}
