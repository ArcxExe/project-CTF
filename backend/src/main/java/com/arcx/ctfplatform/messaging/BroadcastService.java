package com.arcx.ctfplatform.messaging;

import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Service
@RequiredArgsConstructor
@Transactional
public class BroadcastService {
    static final int MAX_RECIPIENTS = 5000;

    private final JdbcClient db;
    private final ApplicationEventPublisher events;

    record Recipient(UUID studentId, UUID accountId, UUID groupId, Integer studyYear, String flowName, Integer pairNumber) {}
    record Row(UUID studentId, UUID accountId, UUID groupId, Integer studyYear, String flowName, Integer pairNumber,
               String groupName, UUID flowId) {
        Recipient recipient() {
            return new Recipient(studentId,accountId,groupId,studyYear,flowName,pairNumber);
        }
    }
    record Receipt(int delivered) {}

    @Transactional(readOnly = true)
    public List<Row> roster(UUID teacher) {
        return db.sql("""
                SELECT r.student_id,r.account_id,r.group_id,r.study_year,r.flow_name,r.pair_number,r.group_name,g.flow_id
                FROM chat_roster r JOIN academic_groups g ON g.id=r.group_id WHERE chat_is_staff(?)
                ORDER BY r.group_name,r.student_id
                """).param(teacher).query(Row.class).list();
    }

    public Receipt send(UUID teacher, UUID id, List<Recipient> recipients, String body, boolean telegram) {
        ChatService.validateText(body);
        if (id == null || recipients == null || recipients.isEmpty()) {
            throw new IllegalArgumentException("Выберите получателей");
        }
        if (recipients.size() > MAX_RECIPIENTS) {
            throw new IllegalArgumentException("Слишком много получателей (максимум " + MAX_RECIPIENTS + ")");
        }
        if (!Boolean.TRUE.equals(db.sql("SELECT chat_is_staff(?)").param(teacher).query(Boolean.class).single())) {
            throw new IllegalArgumentException("Рассылка доступна только преподавателям");
        }
        var ids = new HashSet<UUID>();
        for (var recipient : recipients) {
            if (recipient == null || recipient.studentId() == null || !ids.add(recipient.studentId())) {
                throw new IllegalArgumentException("Проверьте список получателей");
            }
        }
        if (db.sql("""
                INSERT INTO chat_broadcasts(id,teacher_id,via_telegram,delivered) VALUES (?,?,?,?)
                ON CONFLICT (id) DO NOTHING
                """).params(id,teacher,telegram,ids.size()).update() == 0) {
            return db.sql("SELECT delivered FROM chat_broadcasts WHERE id=? AND teacher_id=? AND via_telegram=?")
                    .params(id,teacher,telegram).query(Receipt.class).optional().orElseThrow(ChatService::denied);
        }

        // Recheck the exact account and group from the preview, even for a student without a dialog yet.
        var current = db.sql("""
                SELECT r.student_id,r.account_id,r.group_id,r.study_year,r.flow_name,r.pair_number
                FROM chat_roster r JOIN students s ON s.id=r.student_id JOIN academic_groups g ON g.id=r.group_id
                JOIN users a ON a.id=r.account_id JOIN users t ON t.id=r.teacher_id
                WHERE chat_is_staff(:teacher) AND r.student_id IN (:ids)
                ORDER BY r.student_id FOR SHARE OF s,g,a,t
                """).param("teacher",teacher).param("ids",ids).query(Recipient.class).list();
        if (!new HashSet<>(current).equals(new HashSet<>(recipients))) {
            throw new IllegalArgumentException("Список получателей изменился. Обновите список и проверьте рассылку заново.");
        }

        // Lock conversations in a stable order, like individual sends. A broadcast never resolves a question.
        int delivered = db.sql("""
                WITH dialogs AS (
                  INSERT INTO chat_conversations(student_id,account_id,teacher_id)
                  SELECT student_id,account_id,teacher_id FROM chat_roster
                  WHERE chat_is_staff(:teacher) AND student_id IN (:ids) ORDER BY student_id
                  ON CONFLICT (student_id,account_id,teacher_id) DO UPDATE SET student_id=excluded.student_id
                  RETURNING id, account_id
                ), sent AS (
                  INSERT INTO chat_messages(conversation_id,from_teacher,body,broadcast_id,author_id)
                  SELECT id,true,:body,:broadcast,:teacher FROM dialogs
                  RETURNING id, conversation_id
                ), queued AS (
                  INSERT INTO chat_telegram_queue(message_id,chat_id)
                  SELECT s.id, l.chat_id
                  FROM sent s
                  JOIN dialogs d ON d.id=s.conversation_id
                  JOIN chat_telegram_links l ON l.teacher_id=d.account_id
                    AND l.enabled AND l.notify_chat AND l.chat_id IS NOT NULL
                )
                SELECT count(*) FROM sent
                """).param("teacher",teacher).param("ids",ids).param("body",body.strip()).param("broadcast",id)
                .query(Integer.class).single();
        if (delivered != ids.size()) throw ChatService.denied();
        var accounts = new HashSet<UUID>();
        current.forEach(r -> accounts.add(r.accountId()));
        accounts.add(teacher);
        events.publishEvent(new ChatEvents.Broadcast(accounts));
        return new Receipt(delivered);
    }
}
