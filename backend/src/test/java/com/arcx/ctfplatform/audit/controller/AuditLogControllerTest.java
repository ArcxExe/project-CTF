package com.arcx.ctfplatform.audit.controller;

import com.arcx.ctfplatform.audit.entity.AuditLog;
import com.arcx.ctfplatform.audit.repository.AuditLogRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.ResponseEntity;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuditLogControllerTest {

    @Mock
    private AuditLogRepository auditLogRepository;

    @Test
    @DisplayName("Issue #101: GET /api/audit-logs uses paginated DB query sorted by timestamp DESC and caps size at 200")
    void getAllUsesBoundedPageableAndNeverFullScan() {
        AuditLogController controller = new AuditLogController(auditLogRepository);

        AuditLog logEntry = AuditLog.builder()
                .id(UUID.randomUUID())
                .timestamp(Instant.parse("2026-12-01T12:00:00Z"))
                .username("admin")
                .role("ADMIN")
                .actionType("LOGIN")
                .targetObject("AUTH")
                .oldValue("old")
                .newValue("new")
                .ipAddress("127.0.0.1")
                .build();

        when(auditLogRepository.findAll(any(Pageable.class)))
                .thenAnswer(inv -> new PageImpl<>(List.of(logEntry), inv.getArgument(0), 1));

        ResponseEntity<Page<AuditLogController.AuditLogDto>> response = controller.getAll(-5, 9999);

        ArgumentCaptor<Pageable> pageableCaptor = ArgumentCaptor.forClass(Pageable.class);
        verify(auditLogRepository).findAll(pageableCaptor.capture());
        verify(auditLogRepository, never()).findAll();

        Pageable used = pageableCaptor.getValue();
        assertThat(used.getPageNumber()).isZero();
        assertThat(used.getPageSize()).isEqualTo(AuditLogController.MAX_PAGE_SIZE);
        Sort.Order tsOrder = used.getSort().getOrderFor("timestamp");
        assertThat(tsOrder).isNotNull();
        assertThat(tsOrder.getDirection()).isEqualTo(Sort.Direction.DESC);

        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().getContent()).hasSize(1);
        assertThat(response.getBody().getContent().get(0).details()).isEqualTo("old -> new");
    }
}
