package com.arcx.ctfplatform.notifications.service;

import com.arcx.ctfplatform.messaging.BotServer;
import com.arcx.ctfplatform.notifications.dto.NotificationPreferencesDto;
import com.arcx.ctfplatform.notifications.dto.NotificationPreferencesDto.CategoryPreferences;
import com.arcx.ctfplatform.notifications.dto.NotificationPreferencesUpdateRequest;
import com.arcx.ctfplatform.notifications.dto.NotificationPreferencesUpdateRequest.CategoryPatch;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

@Service
public class NotificationPreferencesService {

    private final JdbcClient jdbcClient;

    @Autowired(required = false)
    private BotServer botServer;

    public NotificationPreferencesService(@Autowired(required = false) JdbcClient jdbcClient) {
        this.jdbcClient = jdbcClient;
    }

    public void setBotServer(BotServer botServer) {
        this.botServer = botServer;
    }

    private record TelegramLinkRow(boolean linked, boolean enabled, boolean notifyChat, boolean notifyGrades, boolean notifyEvents) {}

    private record PrefsRow(
            boolean siteToastsEnabled,
            boolean stTests,
            boolean stCtf,
            boolean stLabs,
            boolean stKt,
            boolean stCtfScore,
            boolean stExam,
            boolean stMaterials,
            boolean stChat,
            boolean stSchedule,
            boolean tgTests,
            boolean tgCtf,
            boolean tgLabs,
            boolean tgKt,
            boolean tgCtfScore,
            boolean tgExam,
            boolean tgMaterials,
            boolean tgChat,
            boolean tgSchedule,
            boolean quietHoursEnabled,
            int quietHoursStart,
            int quietHoursEnd
    ) {}

    @Transactional(readOnly = true)
    public NotificationPreferencesDto getPreferences(UUID userId) {
        boolean tgConfigured = botServer != null && botServer.isBotReady();
        if (jdbcClient == null || userId == null) {
            return new NotificationPreferencesDto(
                    true,
                    tgConfigured,
                    false,
                    true,
                    CategoryPreferences.defaultSiteToasts(),
                    CategoryPreferences.defaultTelegram()
            );
        }

        TelegramLinkRow link = jdbcClient.sql("""
                SELECT chat_id IS NOT NULL, enabled, notify_chat, notify_grades, notify_events
                FROM chat_telegram_links
                WHERE teacher_id = ?
                """).param(userId).query((rs, i) -> new TelegramLinkRow(
                rs.getBoolean(1),
                rs.getBoolean(2),
                rs.getBoolean(3),
                rs.getBoolean(4),
                rs.getBoolean(5)
        )).optional().orElse(new TelegramLinkRow(false, true, true, true, true));

        PrefsRow prefs = jdbcClient.sql("""
                SELECT site_toasts_enabled,
                       site_toast_tests, site_toast_ctf, site_toast_labs, site_toast_kt,
                       site_toast_ctf_score, site_toast_exam, site_toast_materials, site_toast_chat,
                       site_toast_schedule,
                       tg_tests, tg_ctf, tg_labs, tg_kt,
                       tg_ctf_score, tg_exam, tg_materials, tg_chat,
                       tg_schedule,
                       quiet_hours_enabled, quiet_hours_start, quiet_hours_end
                FROM student_notification_preferences
                WHERE user_id = ?
                """).param(userId).query((rs, i) -> new PrefsRow(
                rs.getBoolean(1),
                rs.getBoolean(2), rs.getBoolean(3), rs.getBoolean(4), rs.getBoolean(5),
                rs.getBoolean(6), rs.getBoolean(7), rs.getBoolean(8), rs.getBoolean(9),
                rs.getBoolean(10),
                rs.getBoolean(11), rs.getBoolean(12), rs.getBoolean(13), rs.getBoolean(14),
                rs.getBoolean(15), rs.getBoolean(16), rs.getBoolean(17), rs.getBoolean(18),
                rs.getBoolean(19),
                rs.getBoolean(20), rs.getInt(21), rs.getInt(22)
        )).optional().orElse(null);

        if (prefs == null) {
            CategoryPreferences tgDefaults = new CategoryPreferences(
                    link.notifyGrades(),
                    link.notifyEvents(),
                    link.notifyGrades(),
                    link.notifyGrades(),
                    link.notifyGrades(),
                    link.notifyGrades(),
                    link.notifyEvents(),
                    link.notifyChat(),
                    link.notifyEvents()
            );
            return new NotificationPreferencesDto(
                    true,
                    tgConfigured,
                    link.linked(),
                    link.enabled(),
                    CategoryPreferences.defaultSiteToasts(),
                    tgDefaults
            );
        }

        return new NotificationPreferencesDto(
                prefs.siteToastsEnabled(),
                tgConfigured,
                link.linked(),
                link.enabled(),
                new CategoryPreferences(
                        prefs.stTests(), prefs.stCtf(), prefs.stLabs(), prefs.stKt(),
                        prefs.stCtfScore(), prefs.stExam(), prefs.stMaterials(), prefs.stChat(),
                        prefs.stSchedule()
                ),
                new CategoryPreferences(
                        prefs.tgTests(), prefs.tgCtf(), prefs.tgLabs(), prefs.tgKt(),
                        prefs.tgCtfScore(), prefs.tgExam(), prefs.tgMaterials(), prefs.tgChat(),
                        prefs.tgSchedule()
                ),
                prefs.quietHoursEnabled(),
                prefs.quietHoursStart(),
                prefs.quietHoursEnd()
        );
    }

    @Transactional
    public NotificationPreferencesDto updatePreferences(UUID userId, NotificationPreferencesUpdateRequest req) {
        if (jdbcClient == null || userId == null) {
            return getPreferences(userId);
        }
        NotificationPreferencesDto current = getPreferences(userId);
        CategoryPreferences curSt = current.siteToasts();
        CategoryPreferences curTg = current.telegram();
        CategoryPatch patchSt = req != null ? req.siteToasts() : null;
        CategoryPatch patchTg = req != null ? req.telegram() : null;

        boolean nextSiteToastsEnabled = req != null && req.siteToastsEnabled() != null
                ? req.siteToastsEnabled()
                : current.siteToastsEnabled();
        boolean nextQuietHoursEnabled = req != null && req.quietHoursEnabled() != null
                ? req.quietHoursEnabled()
                : current.quietHoursEnabled();
        int nextQuietHoursStart = clampHour(
                req != null && req.quietHoursStart() != null ? req.quietHoursStart() : current.quietHoursStart(),
                23
        );
        int nextQuietHoursEnd = clampHour(
                req != null && req.quietHoursEnd() != null ? req.quietHoursEnd() : current.quietHoursEnd(),
                8
        );

        CategoryPreferences nextSt = merge(curSt, patchSt);
        CategoryPreferences nextTg = merge(curTg, patchTg);

        jdbcClient.sql("""
                INSERT INTO student_notification_preferences (
                    user_id,
                    site_toasts_enabled,
                    site_toast_tests, site_toast_ctf, site_toast_labs, site_toast_kt,
                    site_toast_ctf_score, site_toast_exam, site_toast_materials, site_toast_chat,
                    site_toast_schedule,
                    tg_tests, tg_ctf, tg_labs, tg_kt,
                    tg_ctf_score, tg_exam, tg_materials, tg_chat,
                    tg_schedule,
                    quiet_hours_enabled, quiet_hours_start, quiet_hours_end,
                    updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
                ON CONFLICT (user_id) DO UPDATE SET
                    site_toasts_enabled = EXCLUDED.site_toasts_enabled,
                    site_toast_tests = EXCLUDED.site_toast_tests,
                    site_toast_ctf = EXCLUDED.site_toast_ctf,
                    site_toast_labs = EXCLUDED.site_toast_labs,
                    site_toast_kt = EXCLUDED.site_toast_kt,
                    site_toast_ctf_score = EXCLUDED.site_toast_ctf_score,
                    site_toast_exam = EXCLUDED.site_toast_exam,
                    site_toast_materials = EXCLUDED.site_toast_materials,
                    site_toast_chat = EXCLUDED.site_toast_chat,
                    site_toast_schedule = EXCLUDED.site_toast_schedule,
                    tg_tests = EXCLUDED.tg_tests,
                    tg_ctf = EXCLUDED.tg_ctf,
                    tg_labs = EXCLUDED.tg_labs,
                    tg_kt = EXCLUDED.tg_kt,
                    tg_ctf_score = EXCLUDED.tg_ctf_score,
                    tg_exam = EXCLUDED.tg_exam,
                    tg_materials = EXCLUDED.tg_materials,
                    tg_chat = EXCLUDED.tg_chat,
                    tg_schedule = EXCLUDED.tg_schedule,
                    quiet_hours_enabled = EXCLUDED.quiet_hours_enabled,
                    quiet_hours_start = EXCLUDED.quiet_hours_start,
                    quiet_hours_end = EXCLUDED.quiet_hours_end,
                    updated_at = NOW()
                """).params(
                userId,
                nextSiteToastsEnabled,
                nextSt.tests(), nextSt.ctf(), nextSt.labs(), nextSt.kt(),
                nextSt.ctfScore(), nextSt.exam(), nextSt.materials(), nextSt.chat(),
                nextSt.schedule(),
                nextTg.tests(), nextTg.ctf(), nextTg.labs(), nextTg.kt(),
                nextTg.ctfScore(), nextTg.exam(), nextTg.materials(), nextTg.chat(),
                nextTg.schedule(),
                nextQuietHoursEnabled, nextQuietHoursStart, nextQuietHoursEnd
        ).update();

        boolean syncNotifyChat = nextTg.chat();
        boolean syncNotifyGrades = nextTg.tests() || nextTg.labs() || nextTg.kt() || nextTg.ctfScore() || nextTg.exam();
        boolean syncNotifyEvents = nextTg.ctf() || nextTg.materials() || nextTg.schedule();
        Boolean reqTgEnabled = req != null ? req.telegramEnabled() : null;

        int updatedLink = jdbcClient.sql("""
                UPDATE chat_telegram_links
                SET enabled = COALESCE(?, enabled),
                    notify_chat = ?,
                    notify_grades = ?,
                    notify_events = ?
                WHERE teacher_id = ? AND chat_id IS NOT NULL
                """).params(reqTgEnabled, syncNotifyChat, syncNotifyGrades, syncNotifyEvents, userId).update();

        if (updatedLink > 0) {
            if (Boolean.FALSE.equals(reqTgEnabled)) {
                jdbcClient.sql("DELETE FROM telegram_notification_queue WHERE user_id = ? AND sent_at IS NULL")
                        .param(userId).update();
                jdbcClient.sql("""
                        DELETE FROM chat_telegram_queue q USING chat_telegram_links l
                        WHERE q.chat_id = l.chat_id AND l.teacher_id = ? AND q.telegram_message IS NULL
                        """).param(userId).update();
            } else {
                pruneDisabledTelegramQueues(userId, nextTg);
            }
        }

        return getPreferences(userId);
    }

    private void pruneDisabledTelegramQueues(UUID userId, CategoryPreferences tg) {
        if (!tg.chat()) {
            jdbcClient.sql("""
                    DELETE FROM chat_telegram_queue q
                    USING chat_telegram_links l, chat_messages m
                    WHERE q.chat_id = l.chat_id AND q.message_id = m.id
                      AND l.teacher_id = ? AND m.from_teacher AND q.telegram_message IS NULL
                    """).param(userId).update();
        }
        if (!tg.tests()) {
            deletePendingByTypes(userId, "'TEST_OPENED','TEST_ATTEMPT_GRANTED','QUIZ_REVIEWED'");
        }
        if (!tg.ctf()) {
            deletePendingByTypes(userId, "'COMPETITION_SCHEDULED','COMPETITION_STARTING_SOON','COMPETITION_OPENED','COMPETITION_ENDING_SOON'");
        }
        if (!tg.labs()) {
            deletePendingByTypes(userId, "'LAB_UPDATED'");
        }
        if (!tg.kt()) {
            deletePendingByTypes(userId, "'KT_SCORE_UPDATED'");
        }
        if (!tg.ctfScore()) {
            deletePendingByTypes(userId, "'CTF_SCORE_UPDATED','SCORE_ADJUSTMENT'");
        }
        if (!tg.exam()) {
            deletePendingByTypes(userId, "'EXAM_GRADE_UPDATED'");
        }
        if (!tg.materials()) {
            deletePendingByTypes(userId, "'MATERIAL_PUBLISHED'");
        }
        if (!tg.schedule()) {
            deletePendingByTypes(userId, "'CLASS_SCHEDULED','CLASS_UPDATED'");
        }
    }

    private void deletePendingByTypes(UUID userId, String sqlTypeList) {
        jdbcClient.sql("DELETE FROM telegram_notification_queue WHERE user_id = ? AND sent_at IS NULL AND type IN (" + sqlTypeList + ")")
                .param(userId)
                .update();
    }

    private static int clampHour(int hour, int fallback) {
        if (hour < 0 || hour > 23) {
            return fallback;
        }
        return hour;
    }

    private static CategoryPreferences merge(CategoryPreferences base, CategoryPatch patch) {
        if (patch == null) {
            return base;
        }
        return new CategoryPreferences(
                patch.tests() != null ? patch.tests() : base.tests(),
                patch.ctf() != null ? patch.ctf() : base.ctf(),
                patch.labs() != null ? patch.labs() : base.labs(),
                patch.kt() != null ? patch.kt() : base.kt(),
                patch.ctfScore() != null ? patch.ctfScore() : base.ctfScore(),
                patch.exam() != null ? patch.exam() : base.exam(),
                patch.materials() != null ? patch.materials() : base.materials(),
                patch.chat() != null ? patch.chat() : base.chat(),
                patch.schedule() != null ? patch.schedule() : base.schedule()
        );
    }
}
