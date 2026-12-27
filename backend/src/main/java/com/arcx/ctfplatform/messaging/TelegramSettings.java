package com.arcx.ctfplatform.messaging;

import com.arcx.ctfplatform.users.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/messages/telegram")
@PreAuthorize("hasAnyRole('ADMIN','INSTRUCTOR','STUDENT')")
@RequiredArgsConstructor
public class TelegramSettings {
    private final JdbcClient db;
    private final BridgeConfig config;
    private final BotServer bot;

    record State(
            boolean configured,
            boolean linked,
            boolean enabled,
            boolean includeProfile,
            boolean includeText,
            boolean notifyChat,
            boolean notifyGrades,
            boolean notifyEvents
    ) {}
    record Link(String url) {}
    record Confirm(long chatId) {}
    record Preferences(
            Boolean enabled,
            Boolean includeProfile,
            Boolean includeText,
            Boolean notifyChat,
            Boolean notifyGrades,
            Boolean notifyEvents
    ) {}

    @GetMapping
    public State state(@AuthenticationPrincipal User user) {
        boolean ready = bot.ready();
        return db.sql("""
                SELECT chat_id IS NOT NULL,enabled,include_profile,include_text,notify_chat,notify_grades,notify_events
                FROM chat_telegram_links WHERE teacher_id=?
                """).param(user.getId()).query((r, i) -> new State(
                ready,
                r.getBoolean(1),
                r.getBoolean(2),
                r.getBoolean(3),
                r.getBoolean(4),
                r.getBoolean(5),
                r.getBoolean(6),
                r.getBoolean(7)
        )).optional().orElse(new State(ready, false, true, true, true, true, true, true));
    }

    @PostMapping("/link")
    public Link link(@AuthenticationPrincipal User user) {
        String botUsername = bot.botUsername();
        if (!bot.ready() || botUsername == null || botUsername.isBlank()) {
            throw new IllegalStateException("Telegram не настроен");
        }
        UUID token = UUID.randomUUID();
        int count = db.sql("""
                INSERT INTO chat_telegram_links(teacher_id,token,expires_at,failed_confirm_attempts)
                VALUES (?,?,now()+interval '5 minutes',0)
                ON CONFLICT (teacher_id) DO UPDATE SET token=excluded.token,expires_at=excluded.expires_at,
                  pending_chat=null,failed_confirm_attempts=0 WHERE chat_telegram_links.chat_id IS NULL
                """).params(user.getId(), token).update();
        if (count == 0) throw new IllegalStateException("Сначала отключите текущий аккаунт");
        return new Link("https://t.me/" + botUsername + "?start=" + token);
    }

    @PostMapping("/confirm")
    public void confirm(@AuthenticationPrincipal User user, @RequestBody Confirm confirmation) {
        if (db.sql("""
                UPDATE chat_telegram_links
                SET chat_id=pending_chat,pending_chat=null,expires_at=null,failed_confirm_attempts=0
                WHERE teacher_id=? AND pending_chat=? AND expires_at>now() AND chat_id IS NULL
                """).params(user.getId(), confirmation.chatId()).update() != 1) {
            db.sql("""
                    UPDATE chat_telegram_links
                    SET failed_confirm_attempts = CASE WHEN failed_confirm_attempts + 1 >= 5 THEN 0 ELSE failed_confirm_attempts + 1 END,
                        pending_chat = CASE WHEN failed_confirm_attempts + 1 >= 5 THEN null ELSE pending_chat END,
                        token = CASE WHEN failed_confirm_attempts + 1 >= 5 THEN null ELSE token END,
                        expires_at = CASE WHEN failed_confirm_attempts + 1 >= 5 THEN null ELSE expires_at END
                    WHERE teacher_id=? AND chat_id IS NULL AND pending_chat IS NOT NULL AND expires_at>now()
                    """).param(user.getId()).update();
            throw new IllegalArgumentException("Проверьте номер из бота или получите новую ссылку");
        }
    }

    @PutMapping
    @Transactional
    public void preferences(@AuthenticationPrincipal User user, @RequestBody Preferences prefs) {
        if (prefs.enabled() == null
                && prefs.includeProfile() == null
                && prefs.includeText() == null
                && prefs.notifyChat() == null
                && prefs.notifyGrades() == null
                && prefs.notifyEvents() == null) {
            throw new IllegalArgumentException("Укажите хотя бы один параметр настроек");
        }
        int updated = db.sql("""
                UPDATE chat_telegram_links
                SET enabled = coalesce(?, enabled),
                    include_profile = coalesce(?, include_profile),
                    include_text = coalesce(?, include_text),
                    notify_chat = coalesce(?, notify_chat),
                    notify_grades = coalesce(?, notify_grades),
                    notify_events = coalesce(?, notify_events)
                WHERE teacher_id=? AND chat_id IS NOT NULL
                """).params(
                prefs.enabled(),
                prefs.includeProfile(),
                prefs.includeText(),
                prefs.notifyChat(),
                prefs.notifyGrades(),
                prefs.notifyEvents(),
                user.getId()
        ).update();
        if (updated != 1) {
            throw new IllegalStateException("Telegram не подключён");
        }
        if (Boolean.FALSE.equals(prefs.enabled())) {
            db.sql("""
                    DELETE FROM chat_broadcast_drafts WHERE chat_id IN
                    (SELECT chat_id FROM chat_telegram_links WHERE teacher_id=?)
                    """).param(user.getId()).update();
            db.sql("""
                    DELETE FROM chat_telegram_queue q USING chat_telegram_links l
                    WHERE q.chat_id=l.chat_id AND l.teacher_id=? AND q.telegram_message IS NULL
                    """).param(user.getId()).update();
            db.sql("""
                    DELETE FROM telegram_notification_queue
                    WHERE user_id=? AND sent_at IS NULL
                    """).param(user.getId()).update();
        }
        if (Boolean.FALSE.equals(prefs.notifyChat())) {
            db.sql("""
                    DELETE FROM chat_telegram_queue q
                    USING chat_telegram_links l, chat_messages m
                    WHERE q.chat_id=l.chat_id AND q.message_id=m.id
                      AND l.teacher_id=? AND m.from_teacher AND q.telegram_message IS NULL
                    """).param(user.getId()).update();
        }
        if (prefs.notifyChat() != null || prefs.notifyGrades() != null || prefs.notifyEvents() != null) {
            db.sql("""
                    UPDATE student_notification_preferences
                    SET tg_chat = COALESCE(?, tg_chat),
                        tg_tests = COALESCE(?, tg_tests),
                        tg_labs = COALESCE(?, tg_labs),
                        tg_kt = COALESCE(?, tg_kt),
                        tg_ctf_score = COALESCE(?, tg_ctf_score),
                        tg_exam = COALESCE(?, tg_exam),
                        tg_ctf = COALESCE(?, tg_ctf),
                        tg_materials = COALESCE(?, tg_materials),
                        updated_at = now()
                    WHERE user_id = ?
                    """).params(
                    prefs.notifyChat(),
                    prefs.notifyGrades(),
                    prefs.notifyGrades(),
                    prefs.notifyGrades(),
                    prefs.notifyGrades(),
                    prefs.notifyGrades(),
                    prefs.notifyEvents(),
                    prefs.notifyEvents(),
                    user.getId()
            ).update();
        }
        if (Boolean.FALSE.equals(prefs.notifyGrades())) {
            db.sql("""
                    DELETE FROM telegram_notification_queue
                    WHERE user_id=?
                      AND type IN (
                        'TEST_OPENED','TEST_ATTEMPT_GRANTED','QUIZ_REVIEWED',
                        'LAB_UPDATED','KT_SCORE_UPDATED','CTF_SCORE_UPDATED',
                        'SCORE_ADJUSTMENT','EXAM_GRADE_UPDATED'
                      )
                      AND sent_at IS NULL
                    """).param(user.getId()).update();
        }
        if (Boolean.FALSE.equals(prefs.notifyEvents())) {
            db.sql("""
                    DELETE FROM telegram_notification_queue
                    WHERE user_id=?
                      AND type IN (
                        'COMPETITION_SCHEDULED','COMPETITION_STARTING_SOON',
                        'COMPETITION_OPENED','COMPETITION_ENDING_SOON',
                        'MATERIAL_PUBLISHED'
                      )
                      AND sent_at IS NULL
                    """).param(user.getId()).update();
        }
    }

    @DeleteMapping
    public void disconnect(@AuthenticationPrincipal User user) {
        db.sql("DELETE FROM chat_telegram_links WHERE teacher_id=?").param(user.getId()).update();
    }
}
