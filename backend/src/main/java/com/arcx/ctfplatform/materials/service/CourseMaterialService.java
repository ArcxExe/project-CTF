package com.arcx.ctfplatform.materials.service;

import com.arcx.ctfplatform.academic.entity.AcademicFlow;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.AcademicFlowRepository;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.common.response.BulkActionResponse;
import com.arcx.ctfplatform.common.storage.FileStorageService;
import com.arcx.ctfplatform.materials.dto.CourseMaterialResponse;
import com.arcx.ctfplatform.materials.dto.MaterialBulkActionRequest;
import com.arcx.ctfplatform.materials.dto.MaterialFileDownload;
import com.arcx.ctfplatform.materials.entity.CourseMaterial;
import com.arcx.ctfplatform.materials.entity.MaterialCategory;
import com.arcx.ctfplatform.materials.entity.MaterialVisibilityScope;
import com.arcx.ctfplatform.materials.repository.CourseMaterialRepository;
import com.arcx.ctfplatform.notifications.entity.NotificationType;
import com.arcx.ctfplatform.notifications.event.NotificationEvent;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Locale;
import java.util.NoSuchElementException;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class CourseMaterialService {

    private static final int MAX_TITLE_LENGTH = 200;
    private static final int MAX_DESCRIPTION_LENGTH = 2000;

    private final CourseMaterialRepository materialRepository;
    private final AcademicFlowRepository flowRepository;
    private final AcademicGroupRepository groupRepository;
    private final StudentRepository studentRepository;
    private final FileStorageService fileStorageService;
    private final AuditService auditService;

    @Autowired(required = false)
    private ApplicationEventPublisher eventPublisher;

    public void setEventPublisher(ApplicationEventPublisher eventPublisher) {
        this.eventPublisher = eventPublisher;
    }

    @Transactional(readOnly = true)
    public List<CourseMaterialResponse> listMaterials(
            User currentUser,
            String category,
            MaterialVisibilityScope scope,
            UUID streamId,
            UUID groupId,
            Boolean published,
            String search
    ) {
        if (currentUser == null) {
            throw new AccessDeniedException("Authentication is required");
        }

        List<CourseMaterial> base;
        boolean staff = isStaff(currentUser);
        if (staff) {
            base = materialRepository.findAllWithScopeOrderByCreatedAtDesc();
        } else {
            StudentScope studentScope = resolveStudentScope(currentUser);
            base = materialRepository.findVisibleForStudent(studentScope.flowId(), studentScope.groupId());
        }

        String normalizedSearch = search == null ? "" : search.trim().toLowerCase(Locale.ROOT);

        return base.stream()
                .filter(m -> category == null || category.isBlank() || category.trim().equalsIgnoreCase(m.getCategory()))
                .filter(m -> !staff || scope == null || m.getVisibilityScope() == scope)
                .filter(m -> !staff || streamId == null || (m.getAcademicFlow() != null && streamId.equals(m.getAcademicFlow().getId())))
                .filter(m -> !staff || groupId == null || (m.getAcademicGroup() != null && groupId.equals(m.getAcademicGroup().getId())))
                .filter(m -> !staff || published == null || m.isPublished() == published)
                .filter(m -> normalizedSearch.isEmpty() || matchesSearch(m, normalizedSearch))
                .map(this::toResponse)
                .toList();
    }

    @Transactional
    public CourseMaterialResponse createMaterial(
            User currentUser,
            MultipartFile file,
            String title,
            String description,
            String category,
            MaterialVisibilityScope visibilityScope,
            UUID streamId,
            UUID groupId,
            Boolean published
    ) {
        String normalizedTitle = normalizeTitle(title);
        String normalizedDescription = normalizeDescription(description);
        String resolvedCategory = MaterialCategory.normalize(category);
        MaterialVisibilityScope resolvedScope = visibilityScope != null ? visibilityScope : MaterialVisibilityScope.ALL;
        boolean resolvedPublished = published == null || published;

        ScopeTargets targets = resolveScopeTargets(resolvedScope, streamId, groupId);

        FileStorageService.StoredMaterialFile stored = fileStorageService.storeMaterialFile(file);
        registerRollbackCleanup(stored.storedPath());

        try {
            CourseMaterial material = CourseMaterial.builder()
                    .title(normalizedTitle)
                    .description(normalizedDescription)
                    .category(resolvedCategory)
                    .visibilityScope(resolvedScope)
                    .academicFlow(targets.flow())
                    .academicGroup(targets.group())
                    .published(resolvedPublished)
                    .originalFilename(stored.originalFilename())
                    .storedPath(stored.storedPath())
                    .contentType(stored.contentType())
                    .fileSize(stored.fileSize())
                    .createdBy(currentUser != null ? currentUser.getId() : null)
                    .build();

            CourseMaterial saved = materialRepository.save(material);

            auditService.logEvent(
                    currentUser != null ? currentUser.getId() : null,
                    currentUser != null ? currentUser.getUsername() : "ADMIN",
                    currentUser != null && currentUser.getRole() != null ? currentUser.getRole().name() : "ADMIN",
                    "COURSE_MATERIAL_CREATED",
                    saved.getId().toString(),
                    null,
                    String.format("title=%s, category=%s, scope=%s, file=%s",
                            saved.getTitle(), saved.getCategory(), saved.getVisibilityScope(), saved.getOriginalFilename()),
                    null
            );

            if (saved.isPublished()) {
                publishMaterialNotification(saved);
            }

            return toResponse(saved);
        } catch (RuntimeException ex) {
            fileStorageService.deleteMaterialQuietly(stored.storedPath());
            throw ex;
        }
    }

    @Transactional
    public CourseMaterialResponse updateMaterial(
            User currentUser,
            UUID id,
            MultipartFile newFile,
            String title,
            String description,
            String category,
            MaterialVisibilityScope visibilityScope,
            UUID streamId,
            UUID groupId,
            Boolean published
    ) {
        CourseMaterial material = materialRepository.findByIdWithScope(id)
                .orElseThrow(() -> new NoSuchElementException("Material not found"));

        String normalizedTitle = normalizeTitle(title);
        String normalizedDescription = normalizeDescription(description);
        String resolvedCategory = (category != null && !category.isBlank())
                ? MaterialCategory.normalize(category)
                : material.getCategory();
        MaterialVisibilityScope resolvedScope = visibilityScope != null ? visibilityScope : material.getVisibilityScope();
        boolean wasPublished = material.isPublished();
        boolean resolvedPublished = published != null ? published : wasPublished;

        ScopeTargets targets = resolveScopeTargets(resolvedScope, streamId, groupId);

        material.setTitle(normalizedTitle);
        material.setDescription(normalizedDescription);
        material.setCategory(resolvedCategory);
        material.setVisibilityScope(resolvedScope);
        material.setAcademicFlow(targets.flow());
        material.setAcademicGroup(targets.group());
        material.setPublished(resolvedPublished);

        String oldStoredPath = null;
        String newStoredPath = null;
        if (newFile != null && !newFile.isEmpty()) {
            FileStorageService.StoredMaterialFile stored = fileStorageService.storeMaterialFile(newFile);
            newStoredPath = stored.storedPath();
            registerRollbackCleanup(newStoredPath);
            oldStoredPath = material.getStoredPath();

            material.setOriginalFilename(stored.originalFilename());
            material.setStoredPath(stored.storedPath());
            material.setContentType(stored.contentType());
            material.setFileSize(stored.fileSize());
        }

        try {
            CourseMaterial saved = materialRepository.save(material);

            if (oldStoredPath != null && !oldStoredPath.equals(newStoredPath)) {
                deleteAfterCommit(oldStoredPath);
            }

            auditService.logEvent(
                    currentUser != null ? currentUser.getId() : null,
                    currentUser != null ? currentUser.getUsername() : "ADMIN",
                    currentUser != null && currentUser.getRole() != null ? currentUser.getRole().name() : "ADMIN",
                    "COURSE_MATERIAL_UPDATED",
                    saved.getId().toString(),
                    null,
                    String.format("title=%s, category=%s, scope=%s, published=%s, file=%s",
                            saved.getTitle(), saved.getCategory(), saved.getVisibilityScope(),
                            saved.isPublished(), saved.getOriginalFilename()),
                    null
            );

            if (!wasPublished && saved.isPublished()) {
                publishMaterialNotification(saved);
            }

            return toResponse(saved);
        } catch (RuntimeException ex) {
            if (newStoredPath != null) {
                fileStorageService.deleteMaterialQuietly(newStoredPath);
            }
            throw ex;
        }
    }

    @Transactional
    public void deleteMaterial(User currentUser, UUID id) {
        CourseMaterial material = materialRepository.findByIdWithScope(id)
                .orElseThrow(() -> new NoSuchElementException("Material not found"));

        String storedPath = material.getStoredPath();
        String title = material.getTitle();
        materialRepository.delete(material);
        deleteAfterCommit(storedPath);

        auditService.logEvent(
                currentUser != null ? currentUser.getId() : null,
                currentUser != null ? currentUser.getUsername() : "ADMIN",
                currentUser != null && currentUser.getRole() != null ? currentUser.getRole().name() : "ADMIN",
                "COURSE_MATERIAL_DELETED",
                id.toString(),
                title,
                null,
                null
        );
    }

    @Transactional(readOnly = true)
    public MaterialFileDownload loadMaterialFileForUser(User currentUser, UUID id) {
        if (currentUser == null) {
            throw new AccessDeniedException("Authentication is required");
        }
        CourseMaterial material = materialRepository.findByIdWithScope(id)
                .orElseThrow(() -> new NoSuchElementException("Material not found"));

        if (!isStaff(currentUser)) {
            if (!material.isPublished()) {
                throw new AccessDeniedException("Access Denied");
            }
            StudentScope studentScope = resolveStudentScope(currentUser);
            if (!isVisibleToStudentScope(material, studentScope)) {
                throw new AccessDeniedException("Access Denied");
            }
        }

        Path filePath = fileStorageService.resolveMaterialFile(material.getStoredPath());
        if (!Files.exists(filePath)) {
            throw new NoSuchElementException("Material file not found on disk");
        }

        boolean viewable = FileStorageService.isViewableFile(material.getOriginalFilename());
        return new MaterialFileDownload(
                filePath,
                material.getOriginalFilename(),
                material.getContentType(),
                material.getFileSize(),
                viewable
        );
    }

    private boolean isStaff(User user) {
        return user.getRole() == Role.ADMIN || user.getRole() == Role.INSTRUCTOR;
    }

    private record StudentScope(UUID flowId, UUID groupId) {}

    private StudentScope resolveStudentScope(User user) {
        Student student = studentRepository.findByUserId(user.getId()).orElse(null);
        if (student != null && student.getStatus() == StudentStatus.BLOCKED) {
            throw new AccessDeniedException("Student account is blocked");
        }
        if (student == null || student.getStatus() == StudentStatus.PENDING_BINDING_VERIFICATION) {
            return new StudentScope(null, null);
        }
        AcademicGroup group = student.getAcademicGroup();
        UUID groupId = group != null ? group.getId() : null;
        UUID flowId = group != null ? group.getStreamId() : null;
        return new StudentScope(flowId, groupId);
    }

    private boolean isVisibleToStudentScope(CourseMaterial material, StudentScope scope) {
        return switch (material.getVisibilityScope()) {
            case ALL -> true;
            case STREAM -> scope.flowId() != null
                    && material.getAcademicFlow() != null
                    && scope.flowId().equals(material.getAcademicFlow().getId());
            case GROUP -> scope.groupId() != null
                    && material.getAcademicGroup() != null
                    && scope.groupId().equals(material.getAcademicGroup().getId());
        };
    }

    private record ScopeTargets(AcademicFlow flow, AcademicGroup group) {}

    private ScopeTargets resolveScopeTargets(MaterialVisibilityScope scope, UUID streamId, UUID groupId) {
        return switch (scope) {
            case ALL -> new ScopeTargets(null, null);
            case STREAM -> {
                if (streamId == null) {
                    throw new IllegalArgumentException("Stream is required for STREAM visibility");
                }
                AcademicFlow flow = flowRepository.findById(streamId)
                        .orElseThrow(() -> new IllegalArgumentException("Academic flow not found"));
                yield new ScopeTargets(flow, null);
            }
            case GROUP -> {
                if (groupId == null) {
                    throw new IllegalArgumentException("Group is required for GROUP visibility");
                }
                AcademicGroup group = groupRepository.findById(groupId)
                        .orElseThrow(() -> new IllegalArgumentException("Group not found"));
                yield new ScopeTargets(null, group);
            }
        };
    }

    private static String normalizeTitle(String title) {
        if (title == null || title.isBlank()) {
            throw new IllegalArgumentException("Title cannot be blank");
        }
        String trimmed = title.trim();
        if (trimmed.length() > MAX_TITLE_LENGTH) {
            throw new IllegalArgumentException("Title must not exceed 200 characters");
        }
        return trimmed;
    }

    private static String normalizeDescription(String description) {
        if (description == null) {
            return null;
        }
        String trimmed = description.trim();
        if (trimmed.isEmpty()) {
            return null;
        }
        if (trimmed.length() > MAX_DESCRIPTION_LENGTH) {
            throw new IllegalArgumentException("Description must not exceed 2000 characters");
        }
        return trimmed;
    }

    private static boolean matchesSearch(CourseMaterial material, String lowerQuery) {
        return (material.getTitle() != null && material.getTitle().toLowerCase(Locale.ROOT).contains(lowerQuery))
                || (material.getDescription() != null && material.getDescription().toLowerCase(Locale.ROOT).contains(lowerQuery))
                || (material.getOriginalFilename() != null && material.getOriginalFilename().toLowerCase(Locale.ROOT).contains(lowerQuery));
    }

    private CourseMaterialResponse toResponse(CourseMaterial material) {
        AcademicFlow flow = material.getAcademicFlow();
        AcademicGroup group = material.getAcademicGroup();
        return new CourseMaterialResponse(
                material.getId(),
                material.getTitle(),
                material.getDescription(),
                material.getCategory(),
                material.getVisibilityScope(),
                flow != null ? flow.getId() : null,
                flow != null ? flow.getName() : null,
                group != null ? group.getId() : null,
                group != null ? group.getName() : null,
                material.isPublished(),
                material.getOriginalFilename(),
                material.getContentType(),
                material.getFileSize(),
                FileStorageService.isViewableFile(material.getOriginalFilename()),
                FileStorageService.resolvePreviewType(material.getOriginalFilename()),
                material.getCreatedAt(),
                material.getUpdatedAt()
        );
    }

    private void registerRollbackCleanup(String storedPath) {
        if (storedPath == null || !TransactionSynchronizationManager.isSynchronizationActive()) {
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCompletion(int status) {
                if (status == TransactionSynchronization.STATUS_ROLLED_BACK) {
                    fileStorageService.deleteMaterialQuietly(storedPath);
                }
            }
        });
    }

    private void deleteAfterCommit(String storedPath) {
        if (storedPath == null) {
            return;
        }
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    fileStorageService.deleteMaterialQuietly(storedPath);
                }
            });
        } else {
            fileStorageService.deleteMaterialQuietly(storedPath);
        }
    }

    private void publishMaterialNotification(CourseMaterial material) {
        if (eventPublisher == null || material == null || !material.isPublished()) {
            return;
        }
        try {
            List<Student> students = switch (material.getVisibilityScope()) {
                case ALL -> studentRepository.findAllWithAcademicGroup();
                case STREAM -> material.getAcademicFlow() != null && material.getAcademicFlow().getId() != null
                        ? studentRepository.findByAcademicFlowId(material.getAcademicFlow().getId())
                        : List.of();
                case GROUP -> material.getAcademicGroup() != null && material.getAcademicGroup().getId() != null
                        ? studentRepository.findByAcademicGroupId(material.getAcademicGroup().getId())
                        : List.of();
            };
            if (students == null || students.isEmpty()) {
                return;
            }
            List<UUID> recipientIds = students.stream()
                    .filter(s -> s != null && s.getUserId() != null)
                    .filter(s -> s.getStatus() != StudentStatus.BLOCKED
                            && s.getStatus() != StudentStatus.PENDING_BINDING_VERIFICATION)
                    .map(Student::getUserId)
                    .distinct()
                    .toList();
            if (recipientIds.isEmpty()) {
                return;
            }
            String body = material.getDescription() != null && !material.getDescription().isBlank()
                    ? material.getDescription()
                    : material.getOriginalFilename();
            eventPublisher.publishEvent(NotificationEvent.forUsers(
                    recipientIds,
                    NotificationType.MATERIAL_PUBLISHED,
                    "Новый материал: " + material.getTitle(),
                    body,
                    "/participant/materials"
            ));
        } catch (RuntimeException ignored) {
            // Notification failures must not disrupt material publication
        }
    }

    @Transactional
    public BulkActionResponse bulkAction(User currentUser, MaterialBulkActionRequest request) {
        if (request == null || request.ids() == null || request.ids().isEmpty()) {
            throw new IllegalArgumentException("Список идентификаторов материалов не может быть пустым");
        }
        if (request.ids().size() > BulkActionResponse.MAX_BATCH_SIZE) {
            throw new IllegalArgumentException("Максимум 200 материалов за одну операцию");
        }
        if (request.action() == null) {
            throw new IllegalArgumentException("Действие обязательно");
        }

        int updatedCount = 0;
        int skippedCount = 0;
        List<String> errors = new java.util.ArrayList<>();
        java.util.Set<UUID> seen = new java.util.LinkedHashSet<>();

        for (UUID id : request.ids()) {
            if (id == null) {
                skippedCount++;
                errors.add("Пустой идентификатор материала пропущен");
                continue;
            }
            if (!seen.add(id)) {
                continue;
            }
            java.util.Optional<CourseMaterial> matOpt = materialRepository.findByIdWithScope(id);
            if (matOpt.isEmpty()) {
                skippedCount++;
                errors.add("Материал не найден: " + id);
                continue;
            }
            CourseMaterial material = matOpt.get();
            switch (request.action()) {
                case PUBLISH -> {
                    material.setPublished(true);
                    materialRepository.save(material);
                    updatedCount++;
                }
                case UNPUBLISH -> {
                    material.setPublished(false);
                    materialRepository.save(material);
                    updatedCount++;
                }
                case DELETE -> {
                    String storedPath = material.getStoredPath();
                    String title = material.getTitle();
                    materialRepository.delete(material);
                    deleteAfterCommit(storedPath);
                    auditService.logEvent(
                            currentUser != null ? currentUser.getId() : null,
                            currentUser != null ? currentUser.getUsername() : "ADMIN",
                            currentUser != null && currentUser.getRole() != null ? currentUser.getRole().name() : "ADMIN",
                            "COURSE_MATERIAL_DELETED",
                            id.toString(),
                            title,
                            null,
                            null
                    );
                    updatedCount++;
                }
            }
        }

        if (updatedCount > 0) {
            auditService.logEvent(
                    currentUser != null ? currentUser.getId() : null,
                    currentUser != null ? currentUser.getUsername() : "ADMIN",
                    currentUser != null && currentUser.getRole() != null ? currentUser.getRole().name() : "ADMIN",
                    "COURSE_MATERIAL_BULK_" + request.action().name(),
                    "BATCH:" + seen.size(),
                    null,
                    String.format("updated=%d, skipped=%d", updatedCount, skippedCount),
                    null
            );
        }
        return new BulkActionResponse(updatedCount, skippedCount, errors);
    }
}
