package com.arcx.ctfplatform.notifications.dto;

public record NotificationPreferencesDto(
        boolean siteToastsEnabled,
        boolean telegramConfigured,
        boolean telegramLinked,
        boolean telegramEnabled,
        CategoryPreferences siteToasts,
        CategoryPreferences telegram,
        boolean quietHoursEnabled,
        int quietHoursStart,
        int quietHoursEnd
) {
    public NotificationPreferencesDto(
            boolean siteToastsEnabled,
            boolean telegramConfigured,
            boolean telegramLinked,
            boolean telegramEnabled,
            CategoryPreferences siteToasts,
            CategoryPreferences telegram
    ) {
        this(siteToastsEnabled, telegramConfigured, telegramLinked, telegramEnabled, siteToasts, telegram, false, 23, 8);
    }
    public record CategoryPreferences(
            boolean tests,
            boolean ctf,
            boolean labs,
            boolean kt,
            boolean ctfScore,
            boolean exam,
            boolean materials,
            boolean chat,
            boolean schedule
    ) {
        public CategoryPreferences(
                boolean tests,
                boolean ctf,
                boolean labs,
                boolean kt,
                boolean ctfScore,
                boolean exam,
                boolean materials,
                boolean chat
        ) {
            this(tests, ctf, labs, kt, ctfScore, exam, materials, chat, true);
        }

        public static CategoryPreferences defaultSiteToasts() {
            return new CategoryPreferences(true, true, true, true, true, true, false, true, true);
        }

        public static CategoryPreferences defaultTelegram() {
            return new CategoryPreferences(true, true, true, true, true, true, true, true, true);
        }
    }
}
