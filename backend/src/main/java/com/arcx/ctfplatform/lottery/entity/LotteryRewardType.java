package com.arcx.ctfplatform.lottery.entity;

public enum LotteryRewardType {
    ADD_CTF,
    SUB_CTF,
    ADD_LAB,
    SUB_LAB,
    ADD_KT,
    SUB_KT,
    EXAM_GRADE;

    public boolean requiresTargetSelection() {
        return this == ADD_LAB || this == SUB_LAB || this == ADD_KT || this == SUB_KT;
    }

    public boolean isPenalty() {
        return this == SUB_CTF || this == SUB_LAB || this == SUB_KT;
    }

    public boolean isLab() {
        return this == ADD_LAB || this == SUB_LAB;
    }

    public boolean isKt() {
        return this == ADD_KT || this == SUB_KT;
    }

    public boolean isCtf() {
        return this == ADD_CTF || this == SUB_CTF;
    }
}
