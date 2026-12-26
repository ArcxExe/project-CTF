package com.arcx.ctfplatform.challenges.dto;

import java.util.List;
import java.util.UUID;

import com.arcx.ctfplatform.common.response.BulkActionResponse;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record TaskBulkActionRequest(
        @NotEmpty(message = "Список идентификаторов заданий не может быть пустым")
        @Size(max = BulkActionResponse.MAX_BATCH_SIZE, message = "Максимум 200 заданий за одну операцию")
        List<UUID> ids,
        @NotNull(message = "Действие обязательно")
        Action action,
        @Size(max = 30)
        String pool,
        @Size(max = 50)
        String bank,
        Integer wave,
        @Size(max = 100)
        String category
) {
    public enum Action {
        PUBLISH,
        UNPUBLISH,
        DELETE,
        UPDATE_META
    }
}
