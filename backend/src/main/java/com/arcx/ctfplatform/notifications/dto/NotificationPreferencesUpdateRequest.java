package com.arcx.ctfplatform.notifications.dto;

public record NotificationPreferencesUpdateRequest(
        Boolean siteToastsEnabled,
        Boolean telegramEnabled,
        CategoryPatch siteToasts,
        CategoryPatch telegram,
        Boolean quietHoursEnabled,
        Integer quietHoursStart,
        Integer quietHoursEnd
) {
    public NotificationPreferencesUpdateRequest(
            Boolean siteToastsEnabled,
            Boolean telegramEnabled,
            CategoryPatch siteToasts,
            CategoryPatch telegram
    ) {
        this(siteToastsEnabled, telegramEnabled, siteToasts, telegram, null, null, null);
    }
    public record CategoryPatch(
            Boolean tests,
            Boolean ctf,
            Boolean labs,
            Boolean kt,
            Boolean ctfScore,
            Boolean exam,
            Boolean materials,
            Boolean chat,
            Boolean schedule
    ) {
        public CategoryPatch(
                Boolean tests,
                Boolean ctf,
                Boolean labs,
                Boolean kt,
                Boolean ctfScore,
                Boolean exam,
                Boolean materials,
                Boolean chat
        ) {
            this(tests, ctf, labs, kt, ctfScore, exam, materials, chat, null);
        }
    }
}
