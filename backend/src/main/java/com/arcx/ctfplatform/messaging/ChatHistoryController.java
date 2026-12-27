package com.arcx.ctfplatform.messaging;

import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;

@RestController
@RequestMapping("/api/messages/history")
@PreAuthorize("hasAnyRole('ADMIN','INSTRUCTOR')")
@RequiredArgsConstructor
public class ChatHistoryController {
    private final ChatService chats;
    private final JdbcClient db;
    private final ApplicationEventPublisher events;
    private final AuditService auditService;

    enum Scope { STUDENT, ALL }
    record Target(@NotNull Scope scope, UUID conversationId) {}
    record Preview(long students, long messages, long through) {}
    record Clear(@Valid @NotNull Target target, @Positive long through, @Positive long messages, String confirmation) {}

    // One student's previous teacher assignments are included, but never a different account.
    private static final String FILTER = """
            FROM chat_conversations c WHERE c.id=m.conversation_id
              AND c.student_id=:student AND c.account_id=:account
            """;

    private ChatService.Members resolve(User user, Target target) {
        if ((target.scope == Scope.ALL) != (target.conversationId == null)) {
            throw new IllegalArgumentException("Проверьте область очистки");
        }
        if (target.scope == Scope.ALL && user.getRole() != Role.ADMIN) {
            throw new AccessDeniedException("Только администратор может очистить всю историю переписок");
        }
        return target.scope == Scope.ALL ? null : chats.members(user.getId(),target.conversationId);
    }

    @PostMapping("/preview-clear")
    @Transactional(readOnly = true)
    public Preview preview(@AuthenticationPrincipal User user, @Valid @RequestBody Target target) {
        var pair = resolve(user,target);
        var query = db.sql("""
                SELECT count(DISTINCT c.student_id) AS students, count(*) AS messages, coalesce(max(m.id),0) AS through
                FROM chat_messages m JOIN chat_conversations c ON c.id=m.conversation_id
                """ + (pair == null ? "" : "WHERE c.student_id=:student AND c.account_id=:account"));
        if (pair != null) query.param("student",pair.studentId()).param("account",pair.accountId());
        return query.query(Preview.class).single();
    }

    @PostMapping("/clear")
    @Transactional
    public void clear(@AuthenticationPrincipal User user, @Valid @RequestBody Clear input) {
        var pair = resolve(user,input.target);
        if (pair == null && !"УДАЛИТЬ".equals(input.confirmation)) {
            throw new IllegalArgumentException("Подтвердите очистку всех переписок");
        }
        // Keep the conversations, permissions, pins and broadcast receipts. Queue entries cascade.
        // Never delete messages newer than the preview, even if the confirmation was left open.
        var query = db.sql("DELETE FROM chat_messages m WHERE m.id<=:through" +
                (pair == null ? "" : " AND EXISTS (SELECT 1 " + FILTER + ")")).param("through",input.through);
        if (pair != null) query.param("student",pair.studentId()).param("account",pair.accountId());
        if (query.update() != input.messages) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "История изменилась. Повторите проверку.");
        }
        auditService.logEvent(
                user.getId(),
                user.getUsername(),
                user.getRole() != null ? user.getRole().name() : null,
                pair == null ? "CHAT_HISTORY_CLEAR_ALL" : "CHAT_HISTORY_CLEAR_STUDENT",
                pair == null ? "chat:all" : "student:" + pair.studentId(),
                null,
                "messages=" + input.messages + ",through=" + input.through,
                null
        );
        events.publishEvent(pair == null ? new ChatEvents.Changed(null,null) :
                new ChatEvents.Changed(pair.accountId(),pair.teacherId()));
    }
}
