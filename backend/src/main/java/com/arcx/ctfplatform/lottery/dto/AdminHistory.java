package com.arcx.ctfplatform.lottery.dto;

import com.arcx.ctfplatform.lottery.entity.LotteryStakeSource;
import java.util.List;
import java.util.UUID;

public record AdminHistory(long total, int pageSize, List<Player> players) {
    public record Player(UUID id, String name, String code, UUID groupId, String groupName) {
        public Player {
            if (name == null || name.isBlank()) name = "Студент";
        }
    }
    public record Filter(UUID studentId, UUID groupId, Boolean ungrouped, LotteryStakeSource source,
                         Boolean oldest, Integer page) {
        public static final Filter ALL = new Filter(null, null, null, null, null, null);
    }
}
