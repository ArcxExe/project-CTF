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
@PreAuthorize("hasAnyRole('ADMIN','INSTRUCTOR')")
@RequiredArgsConstructor
public class TelegramSettings {
    private final JdbcClient db;
    private final BridgeConfig config;
    private final BotServer bot;

    record State(boolean configured, boolean linked, boolean enabled, boolean includeProfile, boolean includeText) {}
    record Link(String url) {}
    record Confirm(long chatId) {}
    record Preferences(Boolean enabled, Boolean includeProfile, Boolean includeText) {}

    @GetMapping
    public State state(@AuthenticationPrincipal User user) {
        boolean ready = bot.ready();
        return db.sql("""
                SELECT chat_id IS NOT NULL,enabled,include_profile,include_text
                FROM chat_telegram_links WHERE teacher_id=?
                """).param(user.getId()).query((r, i) -> new State(ready, r.getBoolean(1),
                r.getBoolean(2), r.getBoolean(3), r.getBoolean(4))).optional()
                .orElse(new State(ready, false, true, true, true));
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
        if (prefs.enabled() == null && prefs.includeProfile() == null && prefs.includeText() == null) {
            throw new IllegalArgumentException("Укажите хотя бы один параметр настроек");
        }
        int updated = db.sql("""
                UPDATE chat_telegram_links
                SET enabled = coalesce(?, enabled),
                    include_profile = coalesce(?, include_profile),
                    include_text = coalesce(?, include_text)
                WHERE teacher_id=? AND chat_id IS NOT NULL
                """).params(prefs.enabled(), prefs.includeProfile(), prefs.includeText(), user.getId()).update();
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
        }
    }

    @DeleteMapping
    public void disconnect(@AuthenticationPrincipal User user) {
        db.sql("DELETE FROM chat_telegram_links WHERE teacher_id=?").param(user.getId()).update();
    }
}
