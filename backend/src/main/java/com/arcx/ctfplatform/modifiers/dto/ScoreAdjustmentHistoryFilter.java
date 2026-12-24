package com.arcx.ctfplatform.modifiers.dto;

import java.util.UUID;

public record ScoreAdjustmentHistoryFilter(
        UUID studentId,
        UUID groupId,
        Boolean ungrouped,
        UUID competitionId,
        Boolean withoutCompetition,
        Direction direction,
        Order order,
        Integer page
) {
    public enum Direction { POSITIVE, NEGATIVE }
    public enum Order { NEWEST, OLDEST, POINTS_DESC, POINTS_ASC }

    public static final ScoreAdjustmentHistoryFilter ALL =
            new ScoreAdjustmentHistoryFilter(null, null, null, null, null, null, null, null);
}
