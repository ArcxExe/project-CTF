package com.arcx.ctfplatform.lottery.dto;

import java.util.Locale;

public enum LotteryRatingGameFilter {
    ALL,
    WHEEL,
    BLACKJACK,
    CRASH,
    SLOTS;

    public static LotteryRatingGameFilter parse(String raw) {
        if (raw == null || raw.isBlank()) {
            return ALL;
        }
        String normalized = raw.trim().toUpperCase(Locale.ROOT);
        for (LotteryRatingGameFilter value : values()) {
            if (value.name().equals(normalized)) {
                return value;
            }
        }
        throw new IllegalArgumentException("Недопустимый фильтр игры: " + raw);
    }
}
