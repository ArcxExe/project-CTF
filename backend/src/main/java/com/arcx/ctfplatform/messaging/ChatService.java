package com.arcx.ctfplatform.messaging;

import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Transactional
public class ChatService {
    private final JdbcClient db;
    private final ApplicationEventPublisher events;

    record Contact(UUID studentId, UUID accountId, UUID teacherId, String fullName, String studentCode,
                   String teacherName, UUID groupId, String groupName, Integer studyYear, String flowName,
                   Integer pairNumber, UUID conversationId, boolean pinned, boolean waiting, long unread,
                   String preview, Instant sentAt, Boolean fromTeacher, boolean studentCanWrite,
                   String previewAuthor, boolean ownPreview) {}
    record Members(UUID accountId, UUID teacherId, UUID studentId, String accountName, int maxLabs, UUID notificationTeacher) {}
    record Message(long id, boolean fromTeacher, String body, Instant sentAt, boolean telegram, boolean broadcast,
                   UUID authorId, String authorName) {}
    record History(List<Message> messages, long selfRead, long peerRead, boolean older, boolean newer, long firstId,
                   Map<UUID,String> authors) {}

    @Transactional(readOnly = true)
    public List<Contact> contacts(UUID user) {
        return db.sql("""
                SELECT r.student_id, r.account_id, r.teacher_id, r.full_name, r.student_code,
                       coalesce(assigned.chat_display_name,r.teacher_name) AS teacher_name,
                       r.group_id, r.group_name, r.study_year, r.flow_name, r.pair_number, r.conversation_id,
                       coalesce(st.pinned,false) AS pinned,
                       coalesce(NOT personal.from_teacher AND NOT resolved,false) AS waiting,
                       (SELECT count(*) FROM chat_messages m WHERE m.conversation_id=r.conversation_id
                         AND m.from_teacher=(r.account_id=:uid)
                         AND m.id > CASE WHEN r.account_id=:uid THEN student_read ELSE coalesce(st.read_through,0) END) AS unread,
                       left(last.body,160) AS preview, last.sent_at, last.from_teacher, r.student_can_write,
                       coalesce(author.chat_display_name,author.username) AS preview_author,
                       coalesce(last.author_id=:uid,false) AS own_preview
                FROM chat_roster r LEFT JOIN chat_staff_state st ON st.conversation_id=r.conversation_id AND st.staff_id=:uid
                JOIN users assigned ON assigned.id=r.teacher_id
                LEFT JOIN LATERAL (
                  SELECT body, sent_at, from_teacher, author_id FROM chat_messages
                  WHERE conversation_id=r.conversation_id ORDER BY id DESC LIMIT 1
                ) last ON true
                LEFT JOIN users author ON author.id=last.author_id
                LEFT JOIN LATERAL (
                  SELECT from_teacher FROM chat_messages
                  WHERE conversation_id=r.conversation_id AND broadcast_id IS NULL ORDER BY id DESC LIMIT 1
                ) personal ON true
                WHERE (:uid=r.account_id OR chat_is_staff(:uid))
                """).param("uid", user).query(Contact.class).list();
    }

    @Transactional(readOnly = true)
    public long unread(UUID user) {
        return db.sql("""
                SELECT count(*) FROM chat_roster r JOIN chat_messages m USING(conversation_id)
                LEFT JOIN chat_staff_state st ON st.conversation_id=r.conversation_id AND st.staff_id=:uid
                WHERE (:uid=r.account_id OR chat_is_staff(:uid)) AND m.from_teacher=(r.account_id=:uid)
                  AND m.id > CASE WHEN r.account_id=:uid THEN student_read ELSE coalesce(st.read_through,0) END
                """).param("uid", user).query(Long.class).single();
    }

    public UUID open(UUID user, UUID student, UUID account, UUID teacher) {
        return db.sql("""
                INSERT INTO chat_conversations(student_id, account_id, teacher_id)
                SELECT student_id, account_id, teacher_id FROM chat_roster
                WHERE student_id=? AND account_id=? AND teacher_id=? AND (?=account_id OR chat_is_staff(?))
                ON CONFLICT (student_id, account_id, teacher_id) DO UPDATE SET student_id=excluded.student_id
                RETURNING id
                """).params(student, account, teacher, user,user).query(UUID.class).optional().orElseThrow(ChatService::denied);
    }

    static ResponseStatusException denied() {
        return new ResponseStatusException(HttpStatus.FORBIDDEN, "Диалог недоступен");
    }

    @Transactional(readOnly = true)
    public Members members(UUID user, UUID id) {
        return db.sql("""
                SELECT account_id,teacher_id,student_id,account_name,max_labs,notification_teacher FROM chat_roster
                WHERE conversation_id=? AND (?=account_id OR chat_is_staff(?))
                """).params(id, user,user).query(Members.class).optional().orElseThrow(ChatService::denied);
    }

    private Members lock(UUID user, UUID id) {
        // Serialize writes and hold the current assignment and account stable through commit.
        return db.sql("""
                SELECT r.account_id,r.teacher_id,r.student_id,r.account_name,r.max_labs,r.notification_teacher
                FROM chat_roster r JOIN chat_conversations c ON c.id=r.conversation_id
                JOIN students s ON s.id=r.student_id JOIN academic_groups g ON g.id=r.group_id
                WHERE c.id=? AND (?=r.account_id OR chat_is_staff(?))
                FOR UPDATE OF c FOR SHARE OF g,s
                """).params(id, user,user).query(Members.class).optional().orElseThrow(ChatService::denied);
    }

    @Transactional(readOnly = true)
    public History history(UUID user, UUID id, Long before, Long after) {
        if (before != null && after != null) {
            throw new IllegalArgumentException("Укажите только before или after");
        }
        boolean teacher = !members(user, id).accountId().equals(user);
        var reads = db.sql("""
                SELECT c.student_read,c.teacher_read,coalesce(st.read_through,0),
                       (SELECT min(id) FROM chat_messages WHERE conversation_id=c.id)
                FROM chat_conversations c LEFT JOIN chat_staff_state st ON st.conversation_id=c.id AND st.staff_id=?
                WHERE c.id=?
                """).params(user,id).query((rs, row) -> new long[]{
                        rs.getLong(1),rs.getLong(2),rs.getLong(3),rs.getLong(4)}).single();
        long self = reads[teacher ? 2 : 0];
        if (before == null && after == null) {
            // Include context before the first unread, even when unread messages span many pages.
            after = db.sql("""
                    SELECT coalesce((SELECT id FROM chat_messages
                                     WHERE conversation_id=:id AND id < first_unread.id
                                     ORDER BY id DESC OFFSET 20 LIMIT 1),0)
                    FROM (SELECT id FROM chat_messages WHERE conversation_id=:id AND id>:self AND from_teacher<>:teacher
                          ORDER BY id LIMIT 1) first_unread
                    """).param("id", id).param("self", self).param("teacher", teacher)
                    .query(Long.class).optional().orElse(null);
        }
        String range = after != null ? "m.id > ? ORDER BY m.id" : "m.id < ? ORDER BY m.id DESC";
        var page = db.sql("""
                SELECT m.id,m.from_teacher,m.body,m.sent_at,m.telegram_message IS NOT NULL OR EXISTS (
                    SELECT FROM chat_broadcasts b WHERE b.id=m.broadcast_id AND via_telegram
                ) AS telegram, m.broadcast_id IS NOT NULL AS broadcast,
                    m.author_id, coalesce(u.chat_display_name,u.username) AS author_name
                FROM chat_messages m LEFT JOIN users u ON u.id=m.author_id
                WHERE m.conversation_id=? AND
                """ + range + " LIMIT 60").params(id, after != null ? after : before == null ? Long.MAX_VALUE : before)
                .query(Message.class).list();
        if (after == null) page = page.reversed();
        boolean older = !page.isEmpty() && exists(id, "<", page.getFirst().id());
        boolean newer = !page.isEmpty() && exists(id, ">", page.getLast().id());
        // Incremental requests may return no messages after a rename. Update cached signatures too.
        var authors = new HashMap<UUID,String>();
        db.sql("""
                SELECT u.id,coalesce(u.chat_display_name,u.username) FROM users u
                JOIN (SELECT DISTINCT author_id FROM chat_messages
                      WHERE conversation_id=? AND author_id IS NOT NULL) a ON a.author_id=u.id
                """).param(id).query(rs -> { authors.put(rs.getObject(1, UUID.class),rs.getString(2)); });
        return new History(page, self, reads[teacher ? 0 : 1], older, newer, reads[3], authors);
    }

    private boolean exists(UUID id, String op, long bound) {
        return db.sql("SELECT EXISTS(SELECT FROM chat_messages WHERE conversation_id=? AND id " + op + " ?)")
                .params(id, bound).query(Boolean.class).single();
    }

    public void send(UUID user, UUID id, String text, Long chat, Long telegramMessage, Long replyTo) {
        var pair = lock(user, id);
        boolean teacher = !pair.accountId().equals(user);
        if (!teacher && !db.sql("""
                SELECT p.student_writing AND g.student_writing AND s.student_writing
                FROM students s JOIN academic_groups g ON g.id=s.group_id CROSS JOIN chat_policy p
                WHERE s.id=? FOR SHARE OF p
                """).param(pair.studentId()).query(Boolean.class).single()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Преподаватель отключил отправку сообщений");
        }
        if (chat != null && teacher && !user.equals(pair.notificationTeacher())) throw denied();
        validateText(text);
        if (!teacher && db.sql("""
                SELECT count(*) FROM chat_messages WHERE conversation_id=? AND NOT from_teacher
                AND sent_at > now() - interval '1 minute'
                """).param(id).query(Long.class).single() >= 30) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Слишком много сообщений. Подождите минуту");
        }
        var inserted = db.sql("""
                INSERT INTO chat_messages(conversation_id,from_teacher,body,telegram_chat,telegram_message,author_id)
                VALUES (?,?,?,?,?,?) ON CONFLICT (telegram_chat,telegram_message) DO NOTHING RETURNING id
                """).param(id).param(teacher).param(text.strip()).param(chat).param(telegramMessage).param(teacher ? user : null)
                .query(Long.class).optional();
        if (inserted.isEmpty()) return;
        db.sql("UPDATE chat_conversations SET resolved=false WHERE id=?").param(id).update();
        if (!teacher) {
            db.sql("""
                    INSERT INTO chat_telegram_queue(message_id,chat_id)
                    SELECT ?,chat_id FROM chat_telegram_links WHERE teacher_id=? AND enabled AND chat_id IS NOT NULL FOR SHARE
                    """).param(inserted.get()).param(pair.notificationTeacher()).update();
            if (replyTo != null) {
                advance(id, null, replyTo);
            }
        } else {
            db.sql("""
                    INSERT INTO chat_telegram_queue(message_id,chat_id)
                    SELECT ?,chat_id FROM chat_telegram_links
                    WHERE teacher_id=? AND enabled AND notify_chat AND chat_id IS NOT NULL FOR SHARE
                    """).param(inserted.get()).param(pair.accountId()).update();
            if (replyTo != null) {
                advance(id, user, replyTo);
            }
        }
        changed(pair);
    }

    static void validateText(String text) {
        if (text == null || text.isBlank() || text.length() > 3000 || text.indexOf(0) >= 0) {
            throw new IllegalArgumentException("Введите от 1 до 3000 символов");
        }
    }

    public void read(UUID user, UUID id, long through) {
        var pair = lock(user, id);
        if (advance(id, pair.accountId().equals(user) ? null : user, through)) changed(pair);
    }

    private boolean advance(UUID id, UUID staff, long through) {
        if (staff == null) {
            return db.sql("""
                    UPDATE chat_conversations SET student_read=? WHERE id=? AND student_read<?
                    AND EXISTS(SELECT FROM chat_messages WHERE conversation_id=? AND id=? AND from_teacher)
                    """).params(through,id,through,id,through).update() > 0;
        }
        int updated = db.sql("""
                INSERT INTO chat_staff_state(conversation_id,staff_id,read_through)
                SELECT conversation_id,?,id FROM chat_messages WHERE conversation_id=? AND id=? AND NOT from_teacher
                ON CONFLICT (conversation_id,staff_id) DO UPDATE SET read_through=excluded.read_through
                WHERE chat_staff_state.read_through<excluded.read_through
                """).params(staff,id,through).update();
        if (updated > 0) db.sql("UPDATE chat_conversations SET teacher_read=greatest(teacher_read,?) WHERE id=?")
                .params(through,id).update();
        return updated > 0;
    }

    public void preferences(UUID user, UUID id, Boolean pinned, Long resolveThrough) {
        var pair = lock(user, id);
        if (pair.accountId().equals(user)) throw denied();
        if (pinned != null) {
            db.sql("""
                    INSERT INTO chat_staff_state(conversation_id,staff_id,pinned) VALUES (?,?,?)
                    ON CONFLICT (conversation_id,staff_id) DO UPDATE SET pinned=excluded.pinned
                    """).params(id,user,pinned).update();
        }
        boolean resolvedUpdated = false;
        if (resolveThrough != null) {
            resolvedUpdated = db.sql("""
                    UPDATE chat_conversations SET resolved=true WHERE id=? AND
                    (SELECT max(id) FROM chat_messages WHERE conversation_id=?)=?
                    """).params(id, id, resolveThrough).update() > 0;
        }
        if (resolvedUpdated) {
            changed(pair);
        } else if (pinned != null) {
            events.publishEvent(new ChatEvents.StaffOnly(user));
        }
    }

    private void changed(Members pair) {
        events.publishEvent(new ChatEvents.Changed(pair.accountId(), pair.teacherId()));
    }
}
