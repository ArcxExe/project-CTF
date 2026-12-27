package com.arcx.ctfplatform.messaging;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/messages/writing")
@PreAuthorize("hasAnyRole('ADMIN','INSTRUCTOR')")
@RequiredArgsConstructor
public class ChatPolicyController {
    private final JdbcClient db;
    private final ApplicationEventPublisher events;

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
                        SELECT s.id, r.group_id, r.full_name, s.student_writing AS allowed
                        FROM chat_roster r JOIN students s ON s.id=r.student_id ORDER BY r.full_name
                        """).query(Student.class).list());
    }

    @PutMapping
    @Transactional
    public void change(@Valid @RequestBody Change change) {
        if ((change.scope==Scope.ALL) != (change.id==null)) throw new IllegalArgumentException("Уточните получателей");
        int updated = switch (change.scope) {
            case ALL -> db.sql("UPDATE chat_policy SET student_writing=?").param(change.allowed).update();
            case GROUP -> db.sql("UPDATE academic_groups SET student_writing=? WHERE id=?")
                    .params(change.allowed, change.id).update();
            case STUDENT -> db.sql("UPDATE students SET student_writing=? WHERE id=?")
                    .params(change.allowed, change.id).update();
        };
        if (updated != 1) throw new IllegalArgumentException("Проверьте выбранную группу или студента");
        events.publishEvent(new ChatEvents.Changed(null,null));
    }
}
