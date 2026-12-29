package com.arcx.ctfplatform.challenges.hints;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.challenges.repository.CtfTaskRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class TaskHintService {

    private final JdbcClient db;
    private final CtfTaskRepository ctfTaskRepository;
    private final StudentRepository studentRepository;

    @Transactional(readOnly = true)
    public List<AdminTaskHintResponse> listAdminHints(UUID taskId) {
        ensureTaskExists(taskId);
        return db.sql("""
                SELECT id, task_id, sort_order, title, body, penalty_points, created_at
                FROM ctf_task_hints
                WHERE task_id = ?
                ORDER BY sort_order ASC, created_at ASC
                """)
                .param(taskId)
                .query(AdminTaskHintResponse.class)
                .list();
    }

    @Transactional
    public AdminTaskHintResponse createHint(UUID taskId, AdminTaskHintRequest request) {
        ensureTaskExists(taskId);
        validateRequest(request);
        return db.sql("""
                INSERT INTO ctf_task_hints (task_id, sort_order, title, body, penalty_points)
                VALUES (?, ?, ?, ?, ?)
                RETURNING id, task_id, sort_order, title, body, penalty_points, created_at
                """)
                .params(
                        taskId,
                        request.sortOrder(),
                        request.title().strip(),
                        request.body().strip(),
                        request.penaltyPoints()
                )
                .query(AdminTaskHintResponse.class)
                .single();
    }

    @Transactional
    public AdminTaskHintResponse updateHint(UUID taskId, UUID hintId, AdminTaskHintRequest request) {
        ensureTaskExists(taskId);
        validateRequest(request);
        return db.sql("""
                UPDATE ctf_task_hints
                SET sort_order = ?, title = ?, body = ?, penalty_points = ?
                WHERE id = ? AND task_id = ?
                RETURNING id, task_id, sort_order, title, body, penalty_points, created_at
                """)
                .params(
                        request.sortOrder(),
                        request.title().strip(),
                        request.body().strip(),
                        request.penaltyPoints(),
                        hintId,
                        taskId
                )
                .query(AdminTaskHintResponse.class)
                .optional()
                .orElseThrow(() -> new NoSuchElementException("Подсказка не найдена"));
    }

    @Transactional
    public void deleteHint(UUID taskId, UUID hintId) {
        ensureTaskExists(taskId);
        int deleted = db.sql("DELETE FROM ctf_task_hints WHERE id = ? AND task_id = ?")
                .params(hintId, taskId)
                .update();
        if (deleted == 0) {
            throw new NoSuchElementException("Подсказка не найдена");
        }
    }

    @Transactional(readOnly = true)
    public List<StudentTaskHintResponse> listStudentHints(UUID userId, UUID taskId) {
        ensureTaskExists(taskId);
        Student student = findStudent(userId);
        UUID studentId = student != null ? student.getId() : null;
        return db.sql("""
                SELECT h.id,
                       h.task_id,
                       h.sort_order,
                       h.title,
                       h.penalty_points,
                       (u.id IS NOT NULL) AS unlocked,
                       CASE WHEN u.id IS NOT NULL THEN h.body ELSE NULL END AS body,
                       u.unlocked_at
                FROM ctf_task_hints h
                LEFT JOIN student_task_hint_unlocks u
                       ON u.hint_id = h.id AND u.student_id = :studentId
                WHERE h.task_id = :taskId
                ORDER BY h.sort_order ASC, h.created_at ASC
                """)
                .param("studentId", studentId)
                .param("taskId", taskId)
                .query((rs, rowNum) -> {
                    boolean unlocked = rs.getBoolean("unlocked");
                    java.sql.Timestamp unlockedTs = rs.getTimestamp("unlocked_at");
                    Instant unlockedAt = unlockedTs != null ? unlockedTs.toInstant() : null;
                    return new StudentTaskHintResponse(
                            rs.getObject("id", UUID.class),
                            rs.getObject("task_id", UUID.class),
                            rs.getInt("sort_order"),
                            rs.getString("title"),
                            rs.getInt("penalty_points"),
                            unlocked,
                            unlocked ? rs.getString("body") : null,
                            unlockedAt
                    );
                })
                .list();
    }

    @Transactional
    public StudentTaskHintResponse unlockHint(UUID userId, UUID taskId, UUID hintId) {
        ensureTaskExists(taskId);
        Student student = studentRepository.findByUserId(userId)
                .orElseThrow(() -> new IllegalArgumentException("Student not found"));

        var hintRow = db.sql("""
                SELECT id, task_id, sort_order, title, body, penalty_points
                FROM ctf_task_hints
                WHERE id = ? AND task_id = ?
                """)
                .params(hintId, taskId)
                .query((rs, rowNum) -> new HintRow(
                        rs.getObject("id", UUID.class),
                        rs.getObject("task_id", UUID.class),
                        rs.getInt("sort_order"),
                        rs.getString("title"),
                        rs.getString("body"),
                        rs.getInt("penalty_points")
                ))
                .optional()
                .orElseThrow(() -> new NoSuchElementException("Подсказка не найдена"));

        db.sql("""
                INSERT INTO student_task_hint_unlocks (hint_id, student_id)
                VALUES (?, ?)
                ON CONFLICT (hint_id, student_id) DO NOTHING
                """)
                .params(hintId, student.getId())
                .update();

        Instant unlockedAt = db.sql("""
                SELECT unlocked_at FROM student_task_hint_unlocks
                WHERE hint_id = ? AND student_id = ?
                """)
                .params(hintId, student.getId())
                .query(Instant.class)
                .single();

        return new StudentTaskHintResponse(
                hintRow.id(),
                hintRow.taskId(),
                hintRow.sortOrder(),
                hintRow.title(),
                hintRow.penaltyPoints(),
                true,
                hintRow.body(),
                unlockedAt
        );
    }

    @Transactional(readOnly = true)
    public int getUnlockedPenaltySum(UUID studentId, UUID taskId) {
        if (studentId == null || taskId == null) {
            return 0;
        }
        Integer sum = db.sql("""
                SELECT coalesce(sum(h.penalty_points), 0)
                FROM student_task_hint_unlocks u
                JOIN ctf_task_hints h ON h.id = u.hint_id
                WHERE u.student_id = ? AND h.task_id = ?
                """)
                .params(studentId, taskId)
                .query(Integer.class)
                .single();
        return sum != null ? Math.max(0, sum) : 0;
    }

    private void ensureTaskExists(UUID taskId) {
        if (!ctfTaskRepository.existsById(taskId)) {
            throw new NoSuchElementException("Задание не найдено");
        }
    }

    private Student findStudent(UUID userId) {
        if (userId == null) {
            return null;
        }
        return studentRepository.findByUserId(userId).orElse(null);
    }

    private void validateRequest(AdminTaskHintRequest request) {
        if (request == null || request.title() == null || request.title().isBlank()) {
            throw new IllegalArgumentException("Заголовок подсказки обязателен");
        }
        if (request.body() == null || request.body().isBlank()) {
            throw new IllegalArgumentException("Текст подсказки обязателен");
        }
        if (request.penaltyPoints() < 0) {
            throw new IllegalArgumentException("Штраф не может быть отрицательным");
        }
    }

    private record HintRow(UUID id, UUID taskId, int sortOrder, String title, String body, int penaltyPoints) {}
}
