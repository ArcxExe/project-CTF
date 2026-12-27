package com.arcx.ctfplatform.messaging;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/messages/bridge")
@RequiredArgsConstructor
public class TelegramBridge {
    private final BridgeConfig config;
    private final JdbcClient db;
    private final ChatService chats;

    record Start(long chatId, UUID token) {}
    record Notification(long messageId, long chatId, UUID studentId, String fullName, Integer studyYear,
                        String groupName, Integer pairNumber, String body) {}
    record Receipt(long messageId, long chatId, long telegramMessage) {}
    record Drop(long messageId, long chatId, String reason) {}
    record Reply(long chatId, long telegramMessage, long replyTo, String body) {}
    record Target(UUID teacherId, UUID conversationId, long messageId) {}

    @PostMapping("/start")
    public void start(@RequestHeader(value="X-Chat-Key", required=false) String key, @RequestBody Start input) {
        config.authenticate(key);
        if (input.chatId() <= 0 || input.token() == null || db.sql("""
                UPDATE chat_telegram_links SET pending_chat=?,token=null,failed_confirm_attempts=0
                WHERE token=? AND expires_at>now() AND chat_id IS NULL
                  AND NOT EXISTS (SELECT FROM chat_telegram_links WHERE chat_id=?)
                """).params(input.chatId(), input.token(), input.chatId()).update() != 1) {
            throw new IllegalArgumentException("Ссылка недействительна или аккаунт уже подключён");
        }
    }

    // Lease work atomically. A failed run becomes eligible again without a separate recovery job.
    @PostMapping("/claim")
    public List<Notification> claim(@RequestHeader(value="X-Chat-Key", required=false) String key) {
        config.authenticate(key);
        return db.sql("""
                WITH batch AS (
                  SELECT q.message_id,q.chat_id,r.student_id,
                    CASE WHEN l.include_profile THEN r.full_name END AS full_name,
                    CASE WHEN l.include_profile THEN r.study_year END AS study_year,
                    CASE WHEN l.include_profile THEN r.group_name END AS group_name,
                    CASE WHEN l.include_profile THEN r.pair_number END AS pair_number,
                    CASE WHEN l.include_text THEN m.body END AS body
                  FROM chat_telegram_queue q JOIN chat_messages m ON m.id=q.message_id
                  JOIN chat_roster r ON r.conversation_id=m.conversation_id
                  JOIN chat_telegram_links l ON l.teacher_id=r.notification_teacher AND l.chat_id=q.chat_id
                  WHERE q.telegram_message IS NULL AND l.enabled AND q.available_at<=now()
                    AND m.sent_at>now()-interval '24 hours'
                  ORDER BY q.available_at,q.message_id LIMIT 10 FOR UPDATE OF q SKIP LOCKED
                ), leased AS (
                  UPDATE chat_telegram_queue q SET attempts=attempts+1,
                    available_at=now()+least(30,2+attempts*2)*interval '1 minute'
                  FROM batch b WHERE q.message_id=b.message_id RETURNING b.*
                ) SELECT * FROM leased ORDER BY message_id
                """).query(Notification.class).list();
    }

    @PostMapping("/ack")
    public void acknowledge(@RequestHeader(value="X-Chat-Key", required=false) String key, @RequestBody Receipt input) {
        config.authenticate(key);
        if (input.telegramMessage() <= 0 || db.sql("""
                UPDATE chat_telegram_queue SET telegram_message=? WHERE message_id=? AND chat_id=?
                  AND (telegram_message IS NULL OR telegram_message=?)
                """).params(input.telegramMessage(), input.messageId(), input.chatId(), input.telegramMessage()).update() != 1) {
            throw ChatService.denied();
        }
    }

    @PostMapping("/reply")
    @Transactional
    public void reply(@RequestHeader(value="X-Chat-Key", required=false) String key, @RequestBody Reply input) {
        config.authenticate(key);
        if (input.telegramMessage() <= 0 || input.replyTo() <= 0) throw ChatService.denied();
        // Serialize with history cleanup so a deleted question cannot authorize a late reply.
        var target = db.sql("""
                SELECT r.teacher_id,r.conversation_id,q.message_id FROM chat_telegram_queue q
                JOIN chat_telegram_links l ON l.chat_id=q.chat_id
                JOIN chat_messages m ON m.id=q.message_id
                JOIN chat_roster r ON r.conversation_id=m.conversation_id AND r.notification_teacher=l.teacher_id
                WHERE q.chat_id=? AND q.telegram_message=? AND l.enabled FOR SHARE OF l,m
                """).params(input.chatId(), input.replyTo()).query(Target.class).optional()
                .orElseThrow(ChatService::denied);
        chats.send(target.teacherId(), target.conversationId(), input.body(), input.chatId(),
                input.telegramMessage(), target.messageId());
    }

    @PostMapping("/drop")
    public void drop(@RequestHeader(value="X-Chat-Key", required=false) String key, @RequestBody Drop input) {
        config.authenticate(key);
        db.sql("DELETE FROM chat_telegram_queue WHERE message_id=? AND chat_id=? AND telegram_message IS NULL")
                .params(input.messageId(), input.chatId()).update();
    }

    @Scheduled(fixedDelay = 3_600_000)
    public void pruneExpiredQueue() {
        db.sql("""
                DELETE FROM chat_telegram_queue q USING chat_messages m
                WHERE q.message_id=m.id AND q.telegram_message IS NULL
                  AND m.sent_at<=now()-interval '24 hours'
                """).update();
    }
}
