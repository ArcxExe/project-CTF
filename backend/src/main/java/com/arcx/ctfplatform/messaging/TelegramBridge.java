package com.arcx.ctfplatform.messaging;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@Slf4j
@RestController
@RequestMapping("/api/messages/bridge")
@RequiredArgsConstructor
public class TelegramBridge {
    private final BridgeConfig config;
    private final JdbcClient db;
    private final ChatService chats;

    record Start(long chatId, UUID token) {}
    record StatusRequest(long chatId) {}
    record StatusResponse(boolean linked, String role, String displayName, boolean enabled, String deliveryError) {}
    record Notification(
            long messageId,
            long chatId,
            UUID studentId,
            boolean fromTeacher,
            boolean broadcast,
            String authorName,
            String fullName,
            Integer studyYear,
            String groupName,
            Integer pairNumber,
            String body
    ) {}
    record Receipt(long messageId, long chatId, long telegramMessage) {}
    record Drop(long messageId, long chatId, String reason) {}
    record Reply(long chatId, long telegramMessage, long replyTo, String body) {}
    record Target(UUID actorId, UUID conversationId, long messageId) {}
    record EventNotification(long id, long chatId, String type, String title, String body, String link) {}
    record EventAck(long id, long chatId, String reason) {
        EventAck(long id, long chatId) {
            this(id, chatId, null);
        }
    }

    @PostMapping("/status")
    public StatusResponse status(@RequestHeader(value="X-Chat-Key", required=false) String key, @RequestBody StatusRequest input) {
        config.authenticate(key);
        if (input.chatId() <= 0) {
            return new StatusResponse(false, null, null, false, null);
        }
        return db.sql("""
                SELECT u.role, coalesce(u.chat_display_name, u.username, u.email), l.enabled, l.delivery_error
                FROM chat_telegram_links l
                JOIN users u ON u.id = l.teacher_id
                WHERE l.chat_id = ?
                """).param(input.chatId()).query((r, i) -> new StatusResponse(
                true,
                r.getString(1),
                r.getString(2),
                r.getBoolean(3),
                r.getString(4)
        )).optional().orElse(new StatusResponse(false, null, null, false, null));
    }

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
                    m.from_teacher,
                    (m.broadcast_id IS NOT NULL) AS broadcast,
                    CASE WHEN m.from_teacher THEN coalesce(au.chat_display_name,au.username,'Преподаватель') END AS author_name,
                    CASE WHEN NOT m.from_teacher AND l.include_profile THEN r.full_name END AS full_name,
                    CASE WHEN NOT m.from_teacher AND l.include_profile THEN r.study_year END AS study_year,
                    CASE WHEN NOT m.from_teacher AND l.include_profile THEN r.group_name END AS group_name,
                    CASE WHEN NOT m.from_teacher AND l.include_profile THEN r.pair_number END AS pair_number,
                    CASE WHEN m.from_teacher OR l.include_text THEN m.body END AS body
                  FROM chat_telegram_queue q
                  JOIN chat_messages m ON m.id=q.message_id
                  JOIN chat_roster r ON r.conversation_id=m.conversation_id
                  LEFT JOIN users au ON au.id=m.author_id
                  JOIN chat_telegram_links l ON l.chat_id=q.chat_id AND (
                    (NOT m.from_teacher AND l.teacher_id=r.notification_teacher)
                    OR
                    (m.from_teacher AND l.teacher_id=r.account_id AND l.notify_chat)
                  )
                  WHERE q.telegram_message IS NULL AND l.enabled AND q.available_at<=now()
                    AND m.sent_at>now()-interval '24 hours'
                  ORDER BY q.available_at,q.message_id LIMIT 10 FOR UPDATE OF q SKIP LOCKED
                ), leased AS (
                  UPDATE chat_telegram_queue q SET attempts=attempts+1,
                    available_at=now()+least(600,(15 << least(attempts,5))::int)*interval '1 second'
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
        // Serialize with history cleanup so a deleted message cannot authorize a late reply.
        var target = db.sql("""
                SELECT CASE WHEN m.from_teacher THEN r.account_id ELSE r.teacher_id END AS actor_id,
                       r.conversation_id,
                       q.message_id
                FROM chat_telegram_queue q
                JOIN chat_telegram_links l ON l.chat_id=q.chat_id
                JOIN users u ON u.id=l.teacher_id AND u.status='ACTIVE'
                JOIN chat_messages m ON m.id=q.message_id
                JOIN chat_roster r ON r.conversation_id=m.conversation_id
                WHERE q.chat_id=? AND q.telegram_message=? AND l.enabled
                  AND (
                    (NOT m.from_teacher AND u.role IN ('ADMIN','INSTRUCTOR') AND r.notification_teacher=l.teacher_id)
                    OR
                    (m.from_teacher AND u.role='STUDENT' AND r.account_id=l.teacher_id)
                  )
                FOR SHARE OF l,m
                """).params(input.chatId(), input.replyTo()).query(Target.class).optional()
                .orElseThrow(ChatService::denied);
        chats.send(target.actorId(), target.conversationId(), input.body(), input.chatId(),
                input.telegramMessage(), target.messageId());
    }

    @PostMapping("/drop")
    public void drop(@RequestHeader(value="X-Chat-Key", required=false) String key, @RequestBody Drop input) {
        config.authenticate(key);
        db.sql("DELETE FROM chat_telegram_queue WHERE message_id=? AND chat_id=? AND telegram_message IS NULL")
                .params(input.messageId(), input.chatId()).update();
        markRecipientUnavailableIfNeeded(input.chatId(), input.reason());
    }

    @PostMapping("/claim-events")
    public List<EventNotification> claimEvents(@RequestHeader(value="X-Chat-Key", required=false) String key) {
        config.authenticate(key);
        return db.sql("""
                WITH batch AS (
                  SELECT q.id, q.chat_id, q.type, q.title, q.body, q.link
                  FROM telegram_notification_queue q
                  JOIN chat_telegram_links l ON l.teacher_id=q.user_id AND l.chat_id=q.chat_id
                  LEFT JOIN student_notification_preferences p ON p.user_id=q.user_id
                  JOIN users u ON u.id=q.user_id
                  WHERE q.sent_at IS NULL
                    AND l.enabled
                    AND u.status='ACTIVE'
                    AND u.role='STUDENT'
                    AND q.available_at<=now()
                    AND q.created_at>now()-interval '24 hours'
                    AND (
                      NOT COALESCE(p.quiet_hours_enabled, false)
                      OR q.type IN ('COMPETITION_OPENED', 'COMPETITION_ENDING_SOON')
                      OR NOT (
                        CASE
                          WHEN p.quiet_hours_start = p.quiet_hours_end THEN false
                          WHEN p.quiet_hours_start < p.quiet_hours_end THEN
                            EXTRACT(HOUR FROM now())::int >= p.quiet_hours_start AND EXTRACT(HOUR FROM now())::int < p.quiet_hours_end
                          ELSE
                            EXTRACT(HOUR FROM now())::int >= p.quiet_hours_start OR EXTRACT(HOUR FROM now())::int < p.quiet_hours_end
                        END
                      )
                    )
                    AND CASE q.type
                      WHEN 'TEST_OPENED' THEN COALESCE(p.tg_tests, l.notify_grades)
                      WHEN 'TEST_ATTEMPT_GRANTED' THEN COALESCE(p.tg_tests, l.notify_grades)
                      WHEN 'QUIZ_REVIEWED' THEN COALESCE(p.tg_tests, l.notify_grades)
                      WHEN 'COMPETITION_SCHEDULED' THEN COALESCE(p.tg_ctf, l.notify_events)
                      WHEN 'COMPETITION_STARTING_SOON' THEN COALESCE(p.tg_ctf, l.notify_events)
                      WHEN 'COMPETITION_OPENED' THEN COALESCE(p.tg_ctf, l.notify_events)
                      WHEN 'COMPETITION_ENDING_SOON' THEN COALESCE(p.tg_ctf, l.notify_events)
                      WHEN 'LAB_UPDATED' THEN COALESCE(p.tg_labs, l.notify_grades)
                      WHEN 'KT_SCORE_UPDATED' THEN COALESCE(p.tg_kt, l.notify_grades)
                      WHEN 'CTF_SCORE_UPDATED' THEN COALESCE(p.tg_ctf_score, l.notify_grades)
                      WHEN 'SCORE_ADJUSTMENT' THEN COALESCE(p.tg_ctf_score, l.notify_grades)
                      WHEN 'EXAM_GRADE_UPDATED' THEN COALESCE(p.tg_exam, l.notify_grades)
                      WHEN 'MATERIAL_PUBLISHED' THEN COALESCE(p.tg_materials, l.notify_events)
                      WHEN 'CLASS_SCHEDULED' THEN COALESCE(p.tg_schedule, l.notify_events)
                      WHEN 'CLASS_UPDATED' THEN COALESCE(p.tg_schedule, l.notify_events)
                      ELSE true
                    END
                  ORDER BY q.available_at, q.id
                  LIMIT 20
                  FOR UPDATE OF q SKIP LOCKED
                ), leased AS (
                  UPDATE telegram_notification_queue q
                  SET attempts=attempts+1,
                      available_at=now()+least(600,(15 << least(attempts,5))::int)*interval '1 second'
                  FROM batch b WHERE q.id=b.id
                  RETURNING b.*
                )
                SELECT * FROM leased ORDER BY id
                """).query(EventNotification.class).list();
    }

    @PostMapping("/ack-event")
    public void ackEvent(@RequestHeader(value="X-Chat-Key", required=false) String key, @RequestBody EventAck input) {
        config.authenticate(key);
        db.sql("UPDATE telegram_notification_queue SET sent_at=now() WHERE id=? AND chat_id=? AND sent_at IS NULL")
                .params(input.id(), input.chatId()).update();
    }

    @PostMapping("/drop-event")
    public void dropEvent(@RequestHeader(value="X-Chat-Key", required=false) String key, @RequestBody EventAck input) {
        config.authenticate(key);
        db.sql("DELETE FROM telegram_notification_queue WHERE id=? AND chat_id=? AND sent_at IS NULL")
                .params(input.id(), input.chatId()).update();
        markRecipientUnavailableIfNeeded(input.chatId(), input.reason());
    }

    private void markRecipientUnavailableIfNeeded(long chatId, String reason) {
        if ("blocked".equals(reason) || "chat_not_found".equals(reason)) {
            int updated = db.sql("""
                    UPDATE chat_telegram_links
                    SET enabled = false, delivery_error = ?, delivery_error_at = now()
                    WHERE chat_id = ?
                    """).params(reason, chatId).update();
            if (updated > 0) {
                log.warn("Disabled Telegram delivery for chat_id={} due to {}", chatId, reason);
            }
        }
    }

    @Scheduled(fixedDelay = 3_600_000)
    public void pruneExpiredQueue() {
        int expiredChat = db.sql("""
                DELETE FROM chat_telegram_queue q USING chat_messages m
                WHERE q.message_id=m.id AND q.telegram_message IS NULL
                  AND m.sent_at<=now()-interval '24 hours'
                """).update();
        int expiredEvents = db.sql("""
                DELETE FROM telegram_notification_queue
                WHERE sent_at IS NULL AND created_at<=now()-interval '24 hours'
                """).update();
        if (expiredChat > 0 || expiredEvents > 0) {
            log.warn("Pruned expired undelivered Telegram notifications: chat={}, events={}", expiredChat, expiredEvents);
        }
        db.sql("""
                DELETE FROM telegram_notification_queue
                WHERE sent_at IS NOT NULL AND sent_at<=now()-interval '7 days'
                """).update();
    }
}
