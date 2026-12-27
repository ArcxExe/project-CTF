package com.arcx.ctfplatform.notifications.dto;

public record NotificationPreferencesUpdateRequest(
        Boolean siteToastsEnabled,
        Boolean telegramEnabled,
        CategoryPatch siteToasts,
        CategoryPatch telegram
) {
    public record CategoryPatch(
            Boolean tests,
            Boolean ctf,
            Boolean labs,
            Boolean kt,
            Boolean ctfScore,
            Boolean exam,
            Boolean materials,
            Boolean chat
    ) {
    }
}
