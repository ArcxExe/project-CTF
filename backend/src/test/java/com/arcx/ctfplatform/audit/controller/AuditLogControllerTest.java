package com.arcx.ctfplatform.audit.controller;

import com.arcx.ctfplatform.audit.service.AuditLogQueryService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.http.ResponseEntity;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuditLogControllerTest {

    @Mock
    private AuditLogQueryService auditLogQueryService;

    @Test
    @DisplayName("GET /api/audit-logs delegates pagination and filter parameters to AuditLogQueryService")
    void getAllDelegatesFiltersToQueryService() {
        AuditLogController controller = new AuditLogController(auditLogQueryService);
        Instant from = Instant.parse("2026-12-01T00:00:00Z");
        Instant to = Instant.parse("2026-12-25T23:59:59Z");

        AuditLogController.AuditLogDto dto = new AuditLogController.AuditLogDto(
                UUID.randomUUID(),
                Instant.parse("2026-12-10T12:00:00Z"),
                UUID.randomUUID(),
                "nikpsh",
                "nikpsh",
                "Пашутин Никита Сергеевич",
                "ЗИАИТ-104",
                "STUDENT",
                "USER_LOGIN",
                "USER_LOGIN",
                "USER:1",
                "USER:1",
                "Пашутин Никита Сергеевич",
                "old",
                "new",
                "old -> new",
                "127.0.0.1",
                "127.0.0.1"
        );

        when(auditLogQueryService.search(-5, 9999, "Пашутин", "STUDENT", "USER_LOGIN", from, to))
                .thenReturn(new PageImpl<>(List.of(dto)));

        ResponseEntity<Page<AuditLogController.AuditLogDto>> response =
                controller.getAll(-5, 9999, "Пашутин", "STUDENT", "USER_LOGIN", from, to);

        verify(auditLogQueryService).search(-5, 9999, "Пашутин", "STUDENT", "USER_LOGIN", from, to);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().getContent()).hasSize(1);
        assertThat(response.getBody().getContent().get(0).actorFullName()).isEqualTo("Пашутин Никита Сергеевич");
        assertThat(response.getBody().getContent().get(0).details()).isEqualTo("old -> new");
    }

    @Test
    @DisplayName("GET /api/audit-logs/actions returns distinct action types")
    void getActionTypesReturnsDistinctList() {
        AuditLogController controller = new AuditLogController(auditLogQueryService);
        when(auditLogQueryService.getDistinctActionTypes()).thenReturn(List.of("GRADEBOOK_UPDATE", "USER_LOGIN"));

        ResponseEntity<List<String>> response = controller.getActionTypes();

        verify(auditLogQueryService).getDistinctActionTypes();
        assertThat(response.getBody()).containsExactly("GRADEBOOK_UPDATE", "USER_LOGIN");
    }
}
