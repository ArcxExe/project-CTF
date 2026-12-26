package com.arcx.ctfplatform.materials.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import com.arcx.ctfplatform.academic.repository.AcademicFlowRepository;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.common.response.BulkActionResponse;
import com.arcx.ctfplatform.common.storage.FileStorageService;
import com.arcx.ctfplatform.materials.controller.AdminCourseMaterialController;
import com.arcx.ctfplatform.materials.dto.MaterialBulkActionRequest;
import com.arcx.ctfplatform.materials.entity.CourseMaterial;
import com.arcx.ctfplatform.materials.repository.CourseMaterialRepository;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;

class CourseMaterialBulkOperationsTest {

    @Test
    void publishUnpublishDeleteWithFileCleanupAndSkipMissing() {
        CourseMaterialRepository repo = mock(CourseMaterialRepository.class);
        FileStorageService storage = mock(FileStorageService.class);
        AuditService audit = mock(AuditService.class);
        CourseMaterialService service = new CourseMaterialService(
                repo,
                mock(AcademicFlowRepository.class),
                mock(AcademicGroupRepository.class),
                mock(StudentRepository.class),
                storage,
                audit
        );

        UUID adminId = UUID.randomUUID();
        User admin = User.builder().id(adminId).username("admin").role(Role.ADMIN).build();
        UUID m1Id = UUID.randomUUID();
        UUID missingId = UUID.randomUUID();
        CourseMaterial mat = CourseMaterial.builder()
                .id(m1Id)
                .title("Лекция 1")
                .storedPath("mat/file1.pdf")
                .published(false)
                .build();

        when(repo.findByIdWithScope(m1Id)).thenReturn(Optional.of(mat));
        when(repo.findByIdWithScope(missingId)).thenReturn(Optional.empty());
        when(repo.save(any(CourseMaterial.class))).thenAnswer(inv -> inv.getArgument(0));

        BulkActionResponse pubResp = service.bulkAction(admin, new MaterialBulkActionRequest(
                List.of(m1Id, missingId), MaterialBulkActionRequest.Action.PUBLISH
        ));
        assertThat(pubResp.updatedCount()).isEqualTo(1);
        assertThat(pubResp.skippedCount()).isEqualTo(1);
        assertThat(mat.isPublished()).isTrue();

        BulkActionResponse unpubResp = service.bulkAction(admin, new MaterialBulkActionRequest(
                List.of(m1Id), MaterialBulkActionRequest.Action.UNPUBLISH
        ));
        assertThat(unpubResp.updatedCount()).isEqualTo(1);
        assertThat(mat.isPublished()).isFalse();

        BulkActionResponse delResp = service.bulkAction(admin, new MaterialBulkActionRequest(
                List.of(m1Id), MaterialBulkActionRequest.Action.DELETE
        ));
        assertThat(delResp.updatedCount()).isEqualTo(1);
        verify(repo).delete(mat);
        verify(storage).deleteMaterialQuietly("mat/file1.pdf");
    }

    @Test
    void controllerDelegatesBulkEndpoint() {
        CourseMaterialService service = mock(CourseMaterialService.class);
        AdminCourseMaterialController controller = new AdminCourseMaterialController(service);
        User admin = User.builder().id(UUID.randomUUID()).username("admin").role(Role.ADMIN).build();
        MaterialBulkActionRequest req = new MaterialBulkActionRequest(
                List.of(UUID.randomUUID()), MaterialBulkActionRequest.Action.PUBLISH
        );
        BulkActionResponse expected = new BulkActionResponse(1, 0, List.of());
        when(service.bulkAction(admin, req)).thenReturn(expected);

        ResponseEntity<BulkActionResponse> resp = controller.bulkAction(admin, req);
        assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(resp.getBody()).isEqualTo(expected);
    }
}
