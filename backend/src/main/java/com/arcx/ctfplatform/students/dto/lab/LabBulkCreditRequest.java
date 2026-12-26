package com.arcx.ctfplatform.students.dto.lab;

import java.util.List;
import java.util.UUID;

import com.arcx.ctfplatform.common.response.BulkActionResponse;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;

public record LabBulkCreditRequest(
        @NotEmpty(message = "Список студентов не может быть пустым")
        @Size(max = BulkActionResponse.MAX_BATCH_SIZE, message = "Максимум 200 студентов за одну операцию")
        List<UUID> studentIds,
        @Min(value = 1, message = "Номер ЛР должен быть от 1 до 8")
        @Max(value = 8, message = "Номер ЛР должен быть от 1 до 8")
        int labNumber,
        Double score,
        @Size(max = 500)
        String comment
) {
}
