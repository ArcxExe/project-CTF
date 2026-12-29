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
import com.arcx.ctfplatform.academic.model.GroupCurriculum;
import com.arcx.ctfplatform.academic.repository.AcademicFlowRepository;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.common.config.IMapping;
import com.arcx.ctfplatform.common.storage.FileStorageService;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService;
import com.arcx.ctfplatform.materials.repository.CourseMaterialRepository;
import com.arcx.ctfplatform.students.service.lab.LabScoreService;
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

    @Autowired(required = false)
    private LabScoreService labScoreService;

    public void setLeaderboardService(LeaderboardService leaderboardService) {
        this.leaderboardService = leaderboardService;
    }

    public void setAuditService(AuditService auditService) {
        this.auditService = auditService;
    }

    public void setLabScoreService(LabScoreService labScoreService) {
        this.labScoreService = labScoreService;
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
        applyCurriculum(entity, request);
        applyAttendanceCounts(entity, request);
        entity.setCtfNorm(request.ctfNorm() != null ? request.ctfNorm() : AcademicGroup.DEFAULT_CTF_NORM);
        AcademicGroup response = repository.save(entity);

        GroupCurriculum resolved = GroupCurriculum.resolve(response);
        logGroupAudit(
                "GROUP_CREATE",
                "GROUP:" + response.getId(),
                null,
                "name=" + response.getName() + ",ctfNorm=" + response.getCtfNorm()
                        + ",labsCount=" + resolved.labsCount() + ",ktCount=" + resolved.ktCount()
                        + ",maxLabScore=" + resolved.maxLabScore()
                        + ",lecturesCount=" + AcademicGroup.resolveLecturesCount(response)
                        + ",practicesCount=" + AcademicGroup.resolvePracticesCount(response)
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
        int oldLecturesCount = AcademicGroup.resolveLecturesCount(academicGroup);
        int oldPracticesCount = AcademicGroup.resolvePracticesCount(academicGroup);
        GroupCurriculum oldCurriculum = GroupCurriculum.resolve(academicGroup);
        academicGroup.setName(trimmedName);

        academicGroup.setAcademicFlow(resolveAcademicFlow(request.streamId()));
        applyCurriculum(academicGroup, request);
        applyAttendanceCounts(academicGroup, request);
        if (request.ctfNorm() != null) {
            academicGroup.setCtfNorm(request.ctfNorm());
        } else if (academicGroup.getCtfNorm() == null) {
            academicGroup.setCtfNorm(AcademicGroup.DEFAULT_CTF_NORM);
        }
        repository.save(academicGroup);

        int newCtfNorm = AcademicGroup.resolveCtfNorm(academicGroup);
        int newLecturesCount = AcademicGroup.resolveLecturesCount(academicGroup);
        int newPracticesCount = AcademicGroup.resolvePracticesCount(academicGroup);
        GroupCurriculum newCurriculum = GroupCurriculum.resolve(academicGroup);
        if (oldLecturesCount != newLecturesCount || oldPracticesCount != newPracticesCount) {
            logGroupAudit(
                    "GROUP_ATTENDANCE_COUNTS_UPDATE",
                    "GROUP:" + academicGroup.getId(),
                    "lectures=" + oldLecturesCount + ",practices=" + oldPracticesCount,
                    "lectures=" + newLecturesCount + ",practices=" + newPracticesCount
            );
        }
        if (oldCtfNorm != newCtfNorm) {
            logGroupAudit(
                    "GROUP_CTF_NORM_UPDATE",
                    "GROUP:" + academicGroup.getId(),
                    "ctfNorm=" + oldCtfNorm,
                    "ctfNorm=" + newCtfNorm
            );
        }
        if (oldCurriculum.labsCount() != newCurriculum.labsCount()
                || oldCurriculum.ktCount() != newCurriculum.ktCount()
                || Math.abs(oldCurriculum.maxLabScore() - newCurriculum.maxLabScore()) > 0.001
                || !oldCurriculum.labConfigs().equals(newCurriculum.labConfigs())
                || !oldCurriculum.ktConfigs().equals(newCurriculum.ktConfigs())) {
            logGroupAudit(
                    "GROUP_CURRICULUM_UPDATE",
                    "GROUP:" + academicGroup.getId(),
                    "labs=" + oldCurriculum.labsCount() + "/" + oldCurriculum.maxLabScore() + ",kt=" + oldCurriculum.ktCount(),
                    "labs=" + newCurriculum.labsCount() + "/" + newCurriculum.maxLabScore() + ",kt=" + newCurriculum.ktCount()
            );
            if (labScoreService != null
                    && (oldCurriculum.labsCount() != newCurriculum.labsCount()
                    || !oldCurriculum.labConfigs().equals(newCurriculum.labConfigs()))) {
                labScoreService.recalculateAggregatedLabScoresForGroup(academicGroup.getId());
            }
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

    private void applyCurriculum(AcademicGroup entity, AcademicGroupRequestDTO request) {
        if (request == null) {
            return;
        }
        if (request.maxLabs() != null && (request.maxLabs() < 0 || request.maxLabs() > GroupCurriculum.MAX_LABS_COUNT)) {
            throw new IllegalArgumentException("Количество лабораторных работ должно быть от 1 до 20");
        }
        if (request.ktCount() != null && (request.ktCount() < GroupCurriculum.MIN_KT_COUNT || request.ktCount() > GroupCurriculum.MAX_KT_COUNT)) {
            throw new IllegalArgumentException("Количество КТ должно быть от 1 до 12");
        }
        if (request.labConfigs() != null && !request.labConfigs().isEmpty()) {
            validateLabConfigs(request.labConfigs());
            GroupCurriculum resolved = GroupCurriculum.resolve(
                    request.maxLabs(),
                    request.ktCount() != null ? request.ktCount() : entity.getKtCount(),
                    request.labConfigs(),
                    request.ktConfigs() != null ? request.ktConfigs() : entity.getKtConfigs()
            );
            entity.setLabConfigs(resolved.labConfigs());
            entity.setMaxLabs(resolved.labsCount());
        } else if (request.maxLabs() != null) {
            entity.setMaxLabs(request.maxLabs());
            if (request.maxLabs() > 0 && request.maxLabs() != GroupCurriculum.resolve(entity).labsCount()) {
                entity.setLabConfigs(GroupCurriculum.buildDefaultLabConfigs(request.maxLabs()));
            }
        }
        if (request.ktConfigs() != null && !request.ktConfigs().isEmpty()) {
            validateKtConfigs(request.ktConfigs());
            GroupCurriculum resolved = GroupCurriculum.resolve(
                    entity.getMaxLabs(),
                    request.ktCount(),
                    entity.getLabConfigs(),
                    request.ktConfigs()
            );
            entity.setKtConfigs(resolved.ktConfigs());
            entity.setKtCount(resolved.ktCount());
        } else if (request.ktCount() != null) {
            entity.setKtCount(request.ktCount());
            if (request.ktCount() != GroupCurriculum.resolve(entity).ktCount()) {
                entity.setKtConfigs(GroupCurriculum.buildDefaultKtConfigs(request.ktCount()));
            }
        } else if (entity.getKtCount() == null) {
            entity.setKtCount(GroupCurriculum.DEFAULT_KT_COUNT);
        }
    }

    private void validateLabConfigs(List<GroupCurriculum.GroupLabConfig> labConfigs) {
        if (labConfigs.size() > GroupCurriculum.MAX_LABS_COUNT) {
            throw new IllegalArgumentException("Количество лабораторных работ не должно превышать 20");
        }
        for (GroupCurriculum.GroupLabConfig cfg : labConfigs) {
            if (cfg == null || cfg.labNumber() < GroupCurriculum.MIN_LABS_COUNT || cfg.labNumber() > GroupCurriculum.MAX_LABS_COUNT) {
                throw new IllegalArgumentException("Номер лабораторной работы должен быть от 1 до 20");
            }
            if (!Double.isFinite(cfg.maxRawScore()) || cfg.maxRawScore() < 0.0 || cfg.maxRawScore() > GroupCurriculum.MAX_CONFIG_SCORE) {
                throw new IllegalArgumentException("Макс. основной балл ЛР должен быть от 0 до 1000");
            }
            if (!Double.isFinite(cfg.maxDefenseScore()) || cfg.maxDefenseScore() < 0.0 || cfg.maxDefenseScore() > GroupCurriculum.MAX_CONFIG_SCORE) {
                throw new IllegalArgumentException("Макс. балл защиты ЛР должен быть от 0 до 1000");
            }
            if (cfg.maxRawScore() + cfg.maxDefenseScore() <= 0.0) {
                throw new IllegalArgumentException("Суммарный макс. балл ЛР №" + cfg.labNumber() + " должен быть больше 0");
            }
        }
    }

    private void validateKtConfigs(List<GroupCurriculum.GroupKtConfig> ktConfigs) {
        if (ktConfigs.size() > GroupCurriculum.MAX_KT_COUNT) {
            throw new IllegalArgumentException("Количество КТ не должно превышать 12");
        }
        for (GroupCurriculum.GroupKtConfig cfg : ktConfigs) {
            if (cfg == null || cfg.ktNumber() < GroupCurriculum.MIN_KT_COUNT || cfg.ktNumber() > GroupCurriculum.MAX_KT_COUNT) {
                throw new IllegalArgumentException("Номер КТ должен быть от 1 до 12");
            }
            if (!Double.isFinite(cfg.maxScore()) || cfg.maxScore() <= 0.0 || cfg.maxScore() > GroupCurriculum.MAX_CONFIG_SCORE) {
                throw new IllegalArgumentException("Макс. балл КТ должен быть больше 0 и не превышать 1000");
            }
        }
    }

    @Transactional
    public AcademicGroupResponseDTO updateAttendanceCounts(UUID id, int lecturesCount, int practicesCount) {
        validateAttendanceCount(lecturesCount, "лекций");
        validateAttendanceCount(practicesCount, "практик");
        AcademicGroup academicGroup = repository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Группа не найдена"));
        int oldLectures = AcademicGroup.resolveLecturesCount(academicGroup);
        int oldPractices = AcademicGroup.resolvePracticesCount(academicGroup);
        academicGroup.setLecturesCount(lecturesCount);
        academicGroup.setPracticesCount(practicesCount);
        repository.save(academicGroup);
        if (oldLectures != lecturesCount || oldPractices != practicesCount) {
            logGroupAudit(
                    "GROUP_ATTENDANCE_COUNTS_UPDATE",
                    "GROUP:" + academicGroup.getId(),
                    "lectures=" + oldLectures + ",practices=" + oldPractices,
                    "lectures=" + lecturesCount + ",practices=" + practicesCount
            );
        }
        return acMappingDTO.mapping(academicGroup);
    }

    private void applyAttendanceCounts(AcademicGroup entity, AcademicGroupRequestDTO request) {
        if (request == null) {
            return;
        }
        if (request.lecturesCount() != null) {
            validateAttendanceCount(request.lecturesCount(), "лекций");
            entity.setLecturesCount(request.lecturesCount());
        } else if (entity.getLecturesCount() == null) {
            entity.setLecturesCount(AcademicGroup.DEFAULT_LECTURES_COUNT);
        }
        if (request.practicesCount() != null) {
            validateAttendanceCount(request.practicesCount(), "практик");
            entity.setPracticesCount(request.practicesCount());
        } else if (entity.getPracticesCount() == null) {
            entity.setPracticesCount(AcademicGroup.DEFAULT_PRACTICES_COUNT);
        }
    }

    private void validateAttendanceCount(int count, String label) {
        if (count < AcademicGroup.MIN_ATTENDANCE_SESSIONS || count > AcademicGroup.MAX_ATTENDANCE_SESSIONS) {
            throw new IllegalArgumentException(
                    "Количество " + label + " должно быть от "
                            + AcademicGroup.MIN_ATTENDANCE_SESSIONS + " до "
                            + AcademicGroup.MAX_ATTENDANCE_SESSIONS
            );
        }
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
