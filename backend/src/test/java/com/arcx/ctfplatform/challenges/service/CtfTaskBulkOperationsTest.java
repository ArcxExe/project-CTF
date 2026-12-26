package com.arcx.ctfplatform.challenges.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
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

import com.arcx.ctfplatform.challenges.controller.AdminTasksBulkController;
import com.arcx.ctfplatform.challenges.dto.TaskBulkActionRequest;
import com.arcx.ctfplatform.challenges.entity.CtfTask;
import com.arcx.ctfplatform.challenges.repository.CtfTaskRepository;
import com.arcx.ctfplatform.common.config.IMapping;
import com.arcx.ctfplatform.common.response.BulkActionResponse;

class CtfTaskBulkOperationsTest {

    @SuppressWarnings("unchecked")
    private CtfTaskService createService(CtfTaskRepository repo) {
        return new CtfTaskService(repo, mock(IMapping.class));
    }

    @Test
    void publishUnpublishUpdateMetaAndSkipMissing() {
        CtfTaskRepository repo = mock(CtfTaskRepository.class);
        CtfTaskService service = createService(repo);

        UUID id1 = UUID.randomUUID();
        UUID missing = UUID.randomUUID();
        CtfTask task = new CtfTask();
        task.setId(id1);
        task.setPool("RESERVE");
        task.setBankId("GLOBAL");
        task.setCategory("Web");

        when(repo.findById(id1)).thenReturn(Optional.of(task));
        when(repo.findById(missing)).thenReturn(Optional.empty());
        when(repo.save(any(CtfTask.class))).thenAnswer(inv -> inv.getArgument(0));

        BulkActionResponse pubResp = service.bulkAction(new TaskBulkActionRequest(
                List.of(id1, id1, missing),
                TaskBulkActionRequest.Action.PUBLISH,
                null, null, null, null
        ));
        assertThat(pubResp.updatedCount()).isEqualTo(1);
        assertThat(pubResp.skippedCount()).isEqualTo(1);
        assertThat(pubResp.errors()).hasSize(1);
        assertThat(task.getPool()).isEqualTo("MAIN");

        BulkActionResponse unpubResp = service.bulkAction(new TaskBulkActionRequest(
                List.of(id1),
                TaskBulkActionRequest.Action.UNPUBLISH,
                null, null, null, null
        ));
        assertThat(unpubResp.updatedCount()).isEqualTo(1);
        assertThat(task.getPool()).isEqualTo("RESERVE");

        BulkActionResponse metaResp = service.bulkAction(new TaskBulkActionRequest(
                List.of(id1),
                TaskBulkActionRequest.Action.UPDATE_META,
                "main", "bank_a", 2, "Crypto"
        ));
        assertThat(metaResp.updatedCount()).isEqualTo(1);
        assertThat(task.getPool()).isEqualTo("MAIN");
        assertThat(task.getBankId()).isEqualTo("BANK_A");
        assertThat(task.getWave()).isEqualTo(2);
        assertThat(task.getCategory()).isEqualTo("Crypto");
    }

    @Test
    void deleteRemovesTaskAndValidatesEmptyMeta() {
        CtfTaskRepository repo = mock(CtfTaskRepository.class);
        CtfTaskService service = createService(repo);
        UUID id1 = UUID.randomUUID();
        CtfTask task = new CtfTask();
        task.setId(id1);
        when(repo.findById(id1)).thenReturn(Optional.of(task));

        BulkActionResponse delResp = service.bulkAction(new TaskBulkActionRequest(
                List.of(id1),
                TaskBulkActionRequest.Action.DELETE,
                null, null, null, null
        ));
        assertThat(delResp.updatedCount()).isEqualTo(1);
        verify(repo).delete(task);

        assertThatThrownBy(() -> service.bulkAction(new TaskBulkActionRequest(
                List.of(id1),
                TaskBulkActionRequest.Action.UPDATE_META,
                null, null, null, null
        ))).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void controllerDelegatesBulkEndpoint() {
        CtfTaskService service = mock(CtfTaskService.class);
        AdminTasksBulkController controller = new AdminTasksBulkController(service);
        TaskBulkActionRequest req = new TaskBulkActionRequest(
                List.of(UUID.randomUUID()),
                TaskBulkActionRequest.Action.PUBLISH,
                null, null, null, null
        );
        BulkActionResponse expected = new BulkActionResponse(1, 0, List.of());
        when(service.bulkAction(req)).thenReturn(expected);

        ResponseEntity<BulkActionResponse> resp = controller.bulkAction(req);
        assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(resp.getBody()).isEqualTo(expected);
    }
}
