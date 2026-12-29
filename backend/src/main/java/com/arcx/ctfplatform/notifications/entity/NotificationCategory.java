package com.arcx.ctfplatform.notifications.entity;

import java.util.Collection;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

public enum NotificationCategory {
    TESTS,
    CTF,
    LABS,
    KT,
    CTF_SCORE,
    EXAM,
    MATERIALS,
    SCHEDULE,
    CHAT,
    SYSTEM;

    public static NotificationCategory fromType(NotificationType type) {
        if (type == null) {
            return SYSTEM;
        }
        return switch (type) {
            case TEST_OPENED, TEST_ATTEMPT_GRANTED, QUIZ_REVIEWED -> TESTS;
            case COMPETITION_SCHEDULED, COMPETITION_STARTING_SOON, COMPETITION_OPENED, COMPETITION_ENDING_SOON -> CTF;
            case LAB_UPDATED -> LABS;
            case KT_SCORE_UPDATED -> KT;
            case CTF_SCORE_UPDATED, SCORE_ADJUSTMENT -> CTF_SCORE;
            case EXAM_GRADE_UPDATED -> EXAM;
            case MATERIAL_PUBLISHED -> MATERIALS;
            case CLASS_SCHEDULED, CLASS_UPDATED -> SCHEDULE;
            case BINDING_STATUS, SYSTEM -> SYSTEM;
        };
    }

    public static Collection<NotificationType> typesForFilterGroup(String group) {
        if (group == null || group.isBlank()) {
            return Collections.emptyList();
        }
        return switch (group.trim().toLowerCase(Locale.ROOT)) {
            case "all" -> Collections.emptyList();
            case "tests" -> List.of(
                    NotificationType.TEST_OPENED,
                    NotificationType.TEST_ATTEMPT_GRANTED,
                    NotificationType.QUIZ_REVIEWED
            );
            case "ctf" -> List.of(
                    NotificationType.COMPETITION_SCHEDULED,
                    NotificationType.COMPETITION_STARTING_SOON,
                    NotificationType.COMPETITION_OPENED,
                    NotificationType.COMPETITION_ENDING_SOON
            );
            case "grades" -> List.of(
                    NotificationType.LAB_UPDATED,
                    NotificationType.KT_SCORE_UPDATED,
                    NotificationType.CTF_SCORE_UPDATED,
                    NotificationType.SCORE_ADJUSTMENT,
                    NotificationType.EXAM_GRADE_UPDATED
            );
            case "schedule" -> List.of(
                    NotificationType.CLASS_SCHEDULED,
                    NotificationType.CLASS_UPDATED
            );
            case "other" -> List.of(
                    NotificationType.MATERIAL_PUBLISHED,
                    NotificationType.CLASS_SCHEDULED,
                    NotificationType.CLASS_UPDATED,
                    NotificationType.BINDING_STATUS,
                    NotificationType.SYSTEM
            );
            default -> Collections.emptyList();
        };
    }
}
