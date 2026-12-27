package com.arcx.ctfplatform.messaging;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import com.arcx.ctfplatform.users.entity.User;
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
    record Preferences(boolean enabled, boolean includeProfile, boolean includeText) {}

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
        if (!bot.ready()) throw new IllegalStateException("Telegram не настроен");
        UUID token = UUID.randomUUID();
        int count = db.sql("""
                INSERT INTO chat_telegram_links(teacher_id,token,expires_at) VALUES (?,?,now()+interval '5 minutes')
                ON CONFLICT (teacher_id) DO UPDATE SET token=excluded.token,expires_at=excluded.expires_at,
                  pending_chat=null WHERE chat_telegram_links.chat_id IS NULL
                """).params(user.getId(), token).update();
        if (count == 0) throw new IllegalStateException("Сначала отключите текущий аккаунт");
        return new Link("https://t.me/" + config.username() + "?start=" + token);
    }

    @PostMapping("/confirm")
    public void confirm(@AuthenticationPrincipal User user, @RequestBody Confirm confirmation) {
        if (db.sql("""
                UPDATE chat_telegram_links SET chat_id=pending_chat,pending_chat=null,expires_at=null
                WHERE teacher_id=? AND pending_chat=? AND expires_at>now() AND chat_id IS NULL
                """).params(user.getId(), confirmation.chatId()).update() != 1) {
            throw new IllegalArgumentException("Проверьте номер из бота или получите новую ссылку");
        }
    }

    @PutMapping
    @Transactional
    public void preferences(@AuthenticationPrincipal User user, @RequestBody Preferences prefs) {
        db.sql("""
                UPDATE chat_telegram_links SET enabled=?,include_profile=?,include_text=? WHERE teacher_id=?
                """).params(prefs.enabled(), prefs.includeProfile(), prefs.includeText(), user.getId()).update();
        if (!prefs.enabled()) {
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
