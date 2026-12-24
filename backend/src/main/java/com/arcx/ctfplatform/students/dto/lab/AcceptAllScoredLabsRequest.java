package com.arcx.ctfplatform.students.dto.lab;

import jakarta.validation.constraints.Size;

public record AcceptAllScoredLabsRequest(
        @Size(max = 500) String reason
) {
}
