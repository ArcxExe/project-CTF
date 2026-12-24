package com.arcx.ctfplatform.students.entity.lab;

public enum LabHistorySource {
    GRADEBOOK,
    DEFENSE,
    IMPORT,
    ADMIN_CREDIT,
    ADMIN_REVOKE,
    LOTTERY,
    BLACKJACK,
    ROULETTE,
    SLOTS,
    CRASH,
    DROP,
    POKER;

    public boolean isSystemSource() {
        return switch (this) {
            case LOTTERY, BLACKJACK, ROULETTE, SLOTS, CRASH, DROP, POKER -> true;
            default -> false;
        };
    }
}
