package com.arcx.ctfplatform.materials.dto;

import java.util.List;
import java.util.UUID;

import com.arcx.ctfplatform.common.response.BulkActionResponse;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record MaterialBulkActionRequest(
        @NotEmpty(message = "Список идентификаторов материалов не может быть пустым")
        @Size(max = BulkActionResponse.MAX_BATCH_SIZE, message = "Максимум 200 материалов за одну операцию")
        List<UUID> ids,
        @NotNull(message = "Действие обязательно")
        Action action
) {
    public enum Action {
        PUBLISH,
        UNPUBLISH,
        DELETE
    }
}
