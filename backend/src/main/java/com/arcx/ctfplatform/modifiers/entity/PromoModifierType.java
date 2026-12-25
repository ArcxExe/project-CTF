package com.arcx.ctfplatform.modifiers.entity;

public enum PromoModifierType {
    FIXED_ADD,
    FIXED_SUB,
    DOUBLE_COEFF,
    TEMP_MULTIPLIER,
    ADD_CTF,
    SUB_CTF,
    ADD_LAB,
    SUB_LAB,
    ADD_KT,
    SUB_KT,
    EXAM_GRADE;

    public boolean isLegacy() {
        return switch (this) {
            case FIXED_ADD, FIXED_SUB, DOUBLE_COEFF, TEMP_MULTIPLIER -> true;
            default -> false;
        };
    }

    public boolean requiresTargetSelection() {
        return this == ADD_LAB || this == ADD_KT;
    }

    public boolean isPenalty() {
        return this == SUB_CTF || this == SUB_LAB || this == SUB_KT;
    }
}
