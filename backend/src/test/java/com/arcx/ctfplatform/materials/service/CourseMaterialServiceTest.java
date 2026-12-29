package com.arcx.ctfplatform.materials.service;

import com.arcx.ctfplatform.academic.entity.AcademicFlow;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.AcademicFlowRepository;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.common.storage.FileStorageService;
import com.arcx.ctfplatform.materials.dto.CourseMaterialResponse;
import com.arcx.ctfplatform.materials.dto.MaterialFileDownload;
import com.arcx.ctfplatform.materials.entity.CourseMaterial;
import com.arcx.ctfplatform.materials.entity.MaterialCategory;
import com.arcx.ctfplatform.materials.entity.MaterialVisibilityScope;
import com.arcx.ctfplatform.materials.repository.CourseMaterialRepository;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class CourseMaterialServiceTest {

    @TempDir
    Path tempDir;

    @Mock
    private CourseMaterialRepository materialRepository;
    @Mock
    private AcademicFlowRepository flowRepository;
    @Mock
    private AcademicGroupRepository groupRepository;
    @Mock
    private StudentRepository studentRepository;
    @Mock
    private AuditService auditService;

    private FileStorageService fileStorageService;
    private CourseMaterialService service;

    private User adminUser;
    private User studentUser;

    @BeforeEach
    void setUp() {
        fileStorageService = new FileStorageService();
        ReflectionTestUtils.setField(fileStorageService, "uploadDir", tempDir.toString());
        service = new CourseMaterialService(
                materialRepository,
                flowRepository,
                groupRepository,
                studentRepository,
                fileStorageService,
                auditService
        );

        adminUser = User.builder()
                .id(UUID.randomUUID())
                .username("admin")
                .email("admin@ctf.local")
                .role(Role.ADMIN)
                .build();

        studentUser = User.builder()
                .id(UUID.randomUUID())
                .username("student1")
                .email("s1@ctf.local")
                .role(Role.STUDENT)
                .build();
    }

    @Test
    @DisplayName("listMaterials for admin filters by category, scope, published, and search")
    void listMaterialsForAdminWithFilters() {
        UUID flowId = UUID.randomUUID();
        AcademicFlow flow = AcademicFlow.builder().id(flowId).name("Поток 2026").build();

        CourseMaterial lecture = CourseMaterial.builder()
                .id(UUID.randomUUID())
                .title("Лекция 1. Основы")
                .description("Вводная")
                .category(MaterialCategory.LECTURE)
                .visibilityScope(MaterialVisibilityScope.STREAM)
                .academicFlow(flow)
                .published(true)
                .originalFilename("lecture1.pdf")
                .storedPath("materials/a.pdf")
                .contentType("application/pdf")
                .fileSize(1024)
                .createdAt(Instant.now())
                .updatedAt(Instant.now())
                .build();

        CourseMaterial draftLab = CourseMaterial.builder()
                .id(UUID.randomUUID())
                .title("Лаба 1")
                .category(MaterialCategory.LAB)
                .visibilityScope(MaterialVisibilityScope.ALL)
                .published(false)
                .originalFilename("lab1.zip")
                .storedPath("materials/b.zip")
                .contentType("application/zip")
                .fileSize(2048)
                .createdAt(Instant.now())
                .updatedAt(Instant.now())
                .build();

        when(materialRepository.findAllWithScopeOrderByCreatedAtDesc()).thenReturn(List.of(lecture, draftLab));

        List<CourseMaterialResponse> all = service.listMaterials(adminUser, null, null, null, null, null, null);
        assertThat(all).hasSize(2);

        List<CourseMaterialResponse> filtered = service.listMaterials(
                adminUser, MaterialCategory.LECTURE, MaterialVisibilityScope.STREAM, flowId, null, true, "основы"
        );
        assertThat(filtered).hasSize(1);
        assertThat(filtered.get(0).title()).isEqualTo("Лекция 1. Основы");
        assertThat(filtered.get(0).viewable()).isTrue();
        assertThat(filtered.get(0).previewType()).isEqualTo("PDF");
    }

    @Test
    @DisplayName("listMaterials resolves student flow and group for active student")
    void listMaterialsForActiveStudent() {
        UUID flowId = UUID.randomUUID();
        UUID groupId = UUID.randomUUID();
        AcademicFlow flow = AcademicFlow.builder().id(flowId).name("Поток 2026").build();
        AcademicGroup group = AcademicGroup.builder().id(groupId).name("БИСТ-26-1").academicFlow(flow).build();
        Student student = Student.builder()
                .id(UUID.randomUUID())
                .userId(studentUser.getId())
                .status(StudentStatus.ACTIVE)
                .academicGroup(group)
                .build();

        when(studentRepository.findByUserId(studentUser.getId())).thenReturn(Optional.of(student));
        when(materialRepository.findVisibleForStudent(flowId, groupId)).thenReturn(List.of());

        service.listMaterials(studentUser, null, null, null, null, null, null);
        verify(materialRepository).findVisibleForStudent(flowId, groupId);
    }

    @Test
    @DisplayName("listMaterials restricts PENDING_BINDING_VERIFICATION student to ALL materials only")
    void listMaterialsForPendingStudent() {
        UUID flowId = UUID.randomUUID();
        UUID groupId = UUID.randomUUID();
        AcademicFlow flow = AcademicFlow.builder().id(flowId).name("Поток 2026").build();
        AcademicGroup group = AcademicGroup.builder().id(groupId).name("БИСТ-26-1").academicFlow(flow).build();
        Student pending = Student.builder()
                .id(UUID.randomUUID())
                .userId(studentUser.getId())
                .status(StudentStatus.PENDING_BINDING_VERIFICATION)
                .academicGroup(group)
                .build();

        when(studentRepository.findByUserId(studentUser.getId())).thenReturn(Optional.of(pending));
        when(materialRepository.findVisibleForStudent(null, null)).thenReturn(List.of());

        service.listMaterials(studentUser, null, null, null, null, null, null);
        verify(materialRepository).findVisibleForStudent(null, null);
    }

    @Test
    @DisplayName("listMaterials denies BLOCKED student")
    void listMaterialsDeniesBlockedStudent() {
        Student blocked = Student.builder()
                .id(UUID.randomUUID())
                .userId(studentUser.getId())
                .status(StudentStatus.BLOCKED)
                .build();
        when(studentRepository.findByUserId(studentUser.getId())).thenReturn(Optional.of(blocked));

        assertThatThrownBy(() -> service.listMaterials(studentUser, null, null, null, null, null, null))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    @DisplayName("loadMaterialFileForUser denies draft or out-of-scope materials to student")
    void loadMaterialFileDeniesUnauthorizedStudent() {
        UUID otherGroupId = UUID.randomUUID();
        UUID studentGroupId = UUID.randomUUID();
        AcademicGroup otherGroup = AcademicGroup.builder().id(otherGroupId).name("Другая").build();
        AcademicGroup studentGroup = AcademicGroup.builder().id(studentGroupId).name("Моя").build();
        Student student = Student.builder()
                .id(UUID.randomUUID())
                .userId(studentUser.getId())
                .status(StudentStatus.ACTIVE)
                .academicGroup(studentGroup)
                .build();

        CourseMaterial draft = CourseMaterial.builder()
                .id(UUID.randomUUID())
                .title("Draft")
                .visibilityScope(MaterialVisibilityScope.ALL)
                .published(false)
                .originalFilename("draft.pdf")
                .storedPath("materials/draft.pdf")
                .contentType("application/pdf")
                .fileSize(10)
                .build();

        CourseMaterial otherGroupMat = CourseMaterial.builder()
                .id(UUID.randomUUID())
                .title("Other group")
                .visibilityScope(MaterialVisibilityScope.GROUP)
                .academicGroup(otherGroup)
                .published(true)
                .originalFilename("other.pdf")
                .storedPath("materials/other.pdf")
                .contentType("application/pdf")
                .fileSize(10)
                .build();

        when(materialRepository.findByIdWithScope(draft.getId())).thenReturn(Optional.of(draft));
        assertThatThrownBy(() -> service.loadMaterialFileForUser(studentUser, draft.getId()))
                .isInstanceOf(AccessDeniedException.class);

        when(materialRepository.findByIdWithScope(otherGroupMat.getId())).thenReturn(Optional.of(otherGroupMat));
        when(studentRepository.findByUserId(studentUser.getId())).thenReturn(Optional.of(student));
        assertThatThrownBy(() -> service.loadMaterialFileForUser(studentUser, otherGroupMat.getId()))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    @DisplayName("createMaterial validates inputs, stores file, and cleans up file if DB save fails")
    void createMaterialValidatesAndCleansUpOnError() {
        MockMultipartFile pdf = new MockMultipartFile(
                "file", "syllabus.pdf", "application/pdf", "%PDF-1.4".getBytes(StandardCharsets.UTF_8)
        );

        assertThatThrownBy(() -> service.createMaterial(
                adminUser, pdf, "   ", null, MaterialCategory.COURSE_OVERVIEW,
                MaterialVisibilityScope.ALL, null, null, true
        )).isInstanceOf(IllegalArgumentException.class).hasMessage("Title cannot be blank");

        assertThatThrownBy(() -> service.createMaterial(
                adminUser, pdf, "Силлабус", null, MaterialCategory.COURSE_OVERVIEW,
                MaterialVisibilityScope.STREAM, null, null, true
        )).isInstanceOf(IllegalArgumentException.class).hasMessage("Stream is required for STREAM visibility");

        when(materialRepository.save(any(CourseMaterial.class))).thenThrow(new RuntimeException("DB error"));
        assertThatThrownBy(() -> service.createMaterial(
                adminUser, pdf, "Силлабус", "Описание", MaterialCategory.COURSE_OVERVIEW,
                MaterialVisibilityScope.ALL, null, null, true
        )).isInstanceOf(RuntimeException.class);

        // Verify no orphan files remain in materials/
        Path materialsDir = tempDir.resolve("materials");
        if (Files.exists(materialsDir)) {
            assertThat(materialsDir.toFile().list()).isEmpty();
        }
    }

    @Test
    @DisplayName("updateMaterial keeps file on metadata update and replaces file when new file provided")
    void updateMaterialAndDeleteMaterial() throws Exception {
        MockMultipartFile initialPdf = new MockMultipartFile(
                "file", "lec1.pdf", "application/pdf", "%PDF-1.4 v1".getBytes(StandardCharsets.UTF_8)
        );
        when(materialRepository.save(any(CourseMaterial.class))).thenAnswer(inv -> {
            CourseMaterial m = inv.getArgument(0);
            if (m.getId() == null) {
                m.setId(UUID.randomUUID());
                m.setCreatedAt(Instant.now());
            }
            m.setUpdatedAt(Instant.now());
            return m;
        });

        CourseMaterialResponse created = service.createMaterial(
                adminUser, initialPdf, "Лекция 1", "Описание",
                MaterialCategory.LECTURE, MaterialVisibilityScope.ALL, null, null, true
        );

        CourseMaterial storedEntity = CourseMaterial.builder()
                .id(created.id())
                .title(created.title())
                .description(created.description())
                .category(created.category())
                .visibilityScope(created.visibilityScope())
                .published(true)
                .originalFilename(created.originalFilename())
                .storedPath(Files.list(tempDir.resolve("materials")).findFirst()
                        .map(p -> "materials/" + p.getFileName().toString()).orElseThrow())
                .contentType(created.contentType())
                .fileSize(created.fileSize())
                .createdAt(created.createdAt())
                .updatedAt(created.updatedAt())
                .build();
        String oldPath = storedEntity.getStoredPath();

        when(materialRepository.findByIdWithScope(created.id())).thenReturn(Optional.of(storedEntity));

        // Metadata-only update
        CourseMaterialResponse renamed = service.updateMaterial(
                adminUser, created.id(), null, "Лекция 1 (обновл.)", null,
                MaterialCategory.LECTURE, MaterialVisibilityScope.ALL, null, null, false
        );
        assertThat(renamed.title()).isEqualTo("Лекция 1 (обновл.)");
        assertThat(renamed.published()).isFalse();
        assertThat(Files.exists(fileStorageService.resolveMaterialFile(oldPath))).isTrue();

        // File replacement update
        MockMultipartFile newMd = new MockMultipartFile(
                "file", "lec1.md", "text/markdown", "# New".getBytes(StandardCharsets.UTF_8)
        );
        CourseMaterialResponse replaced = service.updateMaterial(
                adminUser, created.id(), newMd, "Лекция 1 (MD)", "Desc",
                MaterialCategory.LECTURE, MaterialVisibilityScope.ALL, null, null, true
        );
        assertThat(replaced.originalFilename()).isEqualTo("lec1.md");
        assertThat(replaced.previewType()).isEqualTo("MARKDOWN");
        assertThat(Files.exists(fileStorageService.resolveMaterialFile(oldPath))).isFalse();

        // Load for admin
        MaterialFileDownload download = service.loadMaterialFileForUser(adminUser, created.id());
        assertThat(download.viewable()).isTrue();
        assertThat(Files.exists(download.filePath())).isTrue();

        // Delete removes entity and disk file
        service.deleteMaterial(adminUser, created.id());
        verify(materialRepository).delete(eq(storedEntity));
        assertThat(Files.exists(download.filePath())).isFalse();
    }

    @Test
    @DisplayName("Custom category is preserved, normalized, filterable case-insensitively, and max-length checked")
    void customCategorySupportAndValidation() {
        MockMultipartFile mdFile = new MockMultipartFile(
                "file", "notes.md", "text/markdown", "# CTF Web".getBytes(StandardCharsets.UTF_8)
        );
        when(materialRepository.save(any(CourseMaterial.class))).thenAnswer(inv -> {
            CourseMaterial m = inv.getArgument(0);
            if (m.getId() == null) {
                m.setId(UUID.randomUUID());
            }
            return m;
        });

        CourseMaterialResponse created = service.createMaterial(
                adminUser, mdFile, "Web Notes", "desc", "  CTF Web  ",
                MaterialVisibilityScope.ALL, null, null, false
        );
        assertThat(created.category()).isEqualTo("CTF Web");
        assertThat(created.published()).isFalse();

        CourseMaterial hiddenEntity = CourseMaterial.builder()
                .id(created.id())
                .title("Web Notes")
                .category("CTF Web")
                .visibilityScope(MaterialVisibilityScope.ALL)
                .published(false)
                .originalFilename("notes.md")
                .storedPath("materials/notes.md")
                .contentType("text/markdown; charset=utf-8")
                .fileSize(created.fileSize())
                .build();

        when(materialRepository.findAllWithScopeOrderByCreatedAtDesc()).thenReturn(List.of(hiddenEntity));
        List<CourseMaterialResponse> filtered = service.listMaterials(
                adminUser, "ctf web", null, null, null, null, null
        );
        assertThat(filtered).hasSize(1);
        assertThat(filtered.get(0).category()).isEqualTo("CTF Web");

        // Student still cannot download hidden material directly via CourseMaterialService
        when(materialRepository.findByIdWithScope(created.id())).thenReturn(Optional.of(hiddenEntity));
        assertThatThrownBy(() -> service.loadMaterialFileForUser(studentUser, created.id()))
                .isInstanceOf(AccessDeniedException.class);

        String tooLong = "x".repeat(MaterialCategory.MAX_LENGTH + 1);
        assertThatThrownBy(() -> service.createMaterial(
                adminUser, mdFile, "Too Long", null, tooLong,
                MaterialVisibilityScope.ALL, null, null, true
        )).isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("100");
    }
}
