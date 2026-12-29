package com.arcx.ctfplatform.academic.dto;

import java.util.List;
import java.util.UUID;

import com.arcx.ctfplatform.common.response.BulkActionResponse;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record StudentBulkActionRequest(
        @NotEmpty(message = "Список идентификаторов студентов не может быть пустым")
        @Size(max = BulkActionResponse.MAX_BATCH_SIZE, message = "Максимум 200 студентов за одну операцию")
        List<UUID> ids,
        @NotNull(message = "Действие обязательно")
        Action action,
        UUID groupId
) {
    public enum Action {
        CHANGE_GROUP,
        BLOCK,
        UNBLOCK,
        SET_OUT_OF_RATING,
        DISQUALIFY,
        APPROVE_BINDING,
        REJECT_BINDING
    }
}
