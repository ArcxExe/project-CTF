package com.arcx.ctfplatform.notifications.dto;

public record NotificationPreferencesDto(
        boolean siteToastsEnabled,
        boolean telegramConfigured,
        boolean telegramLinked,
        boolean telegramEnabled,
        CategoryPreferences siteToasts,
        CategoryPreferences telegram
) {
    public record CategoryPreferences(
            boolean tests,
            boolean ctf,
            boolean labs,
            boolean kt,
            boolean ctfScore,
            boolean exam,
            boolean materials,
            boolean chat
    ) {
        public static CategoryPreferences defaultSiteToasts() {
            return new CategoryPreferences(true, true, true, true, true, true, false, true);
        }

        public static CategoryPreferences defaultTelegram() {
            return new CategoryPreferences(true, true, true, true, true, true, true, true);
        }
    }
}
