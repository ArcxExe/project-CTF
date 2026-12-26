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
    POKER,
    PROMO_CODE;

    public boolean isSystemSource() {
        return switch (this) {
            case LOTTERY, BLACKJACK, ROULETTE, SLOTS, CRASH, DROP, POKER, PROMO_CODE -> true;
            default -> false;
        };
    }
}
