package com.arcx.ctfplatform.messaging;

import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.users.entity.User;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Set;
import java.util.UUID;

@RestController
@RequestMapping("/api/messages/writing")
@PreAuthorize("hasAnyRole('ADMIN','INSTRUCTOR')")
@RequiredArgsConstructor
public class ChatPolicyController {
    private final JdbcClient db;
    private final ApplicationEventPublisher events;
    private final AuditService auditService;

    record Group(UUID id, String name, boolean allowed) {}
    record Student(UUID id, UUID groupId, String fullName, boolean allowed) {}
    record Policy(boolean allowed, List<Group> groups, List<Student> students) {}
    enum Scope { ALL, GROUP, STUDENT }
    record Change(@NotNull Scope scope, UUID id, @NotNull Boolean allowed) {}

    @GetMapping
    @Transactional(readOnly = true)
    public Policy settings() {
        return new Policy(db.sql("SELECT student_writing FROM chat_policy").query(Boolean.class).single(),
                db.sql("SELECT id,name,student_writing AS allowed FROM academic_groups ORDER BY name")
                        .query(Group.class).list(),
                db.sql("""
                        SELECT s.id, s.group_id,
                               concat_ws(' ', s.last_name, s.first_name, nullif(s.middle_name,'')) AS full_name,
                               s.student_writing AS allowed
                        FROM students s JOIN users a ON a.id=s.user_id AND a.status='ACTIVE' AND a.role='STUDENT'
                        WHERE s.status NOT IN ('BLOCKED','PENDING_BINDING_VERIFICATION')
                        ORDER BY full_name
                        """).query(Student.class).list());
    }

    @PutMapping
    @Transactional
    public void change(@AuthenticationPrincipal User user, @Valid @RequestBody Change change) {
        if ((change.scope==Scope.ALL) != (change.id==null)) throw new IllegalArgumentException("Уточните получателей");
        int updated = switch (change.scope) {
            case ALL -> db.sql("UPDATE chat_policy SET student_writing=?").param(change.allowed).update();
            case GROUP -> db.sql("UPDATE academic_groups SET student_writing=? WHERE id=?")
                    .params(change.allowed, change.id).update();
            case STUDENT -> db.sql("UPDATE students SET student_writing=? WHERE id=?")
                    .params(change.allowed, change.id).update();
        };
        if (updated != 1) throw new IllegalArgumentException("Проверьте выбранную группу или студента");
        auditService.logEvent(
                user.getId(),
                user.getUsername(),
                user.getRole() != null ? user.getRole().name() : null,
                "CHAT_WRITING_POLICY_UPDATE",
                change.scope.name() + (change.id != null ? ":" + change.id : ""),
                null,
                "allowed=" + change.allowed,
                null
        );
        switch (change.scope) {
            case ALL -> events.publishEvent(new ChatEvents.Changed(null, null));
            case GROUP -> {
                var accounts = db.sql("""
                        SELECT s.user_id FROM students s
                        JOIN users a ON a.id=s.user_id AND a.status='ACTIVE' AND a.role='STUDENT'
                        WHERE s.group_id=?
                        """).param(change.id).query(UUID.class).list();
                events.publishEvent(new ChatEvents.Broadcast(Set.copyOf(accounts)));
            }
            case STUDENT -> {
                var account = db.sql("SELECT user_id FROM students WHERE id=?")
                        .param(change.id).query(UUID.class).optional();
                events.publishEvent(new ChatEvents.Broadcast(account.map(Set::of).orElseGet(Set::of)));
            }
        }
    }
}
