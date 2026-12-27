package com.arcx.ctfplatform.messaging;

import com.arcx.ctfplatform.academic.gradebook.GradebookService;
import com.arcx.ctfplatform.common.security.JwtAuthenticationFilter;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.entity.Role;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/messages")
@RequiredArgsConstructor
public class ChatController {
    private final ChatService chats;
    private final BroadcastService broadcasts;
    private final ChatEvents streams;
    private final GradebookService gradebook;
    private final JdbcClient db;
    private final ApplicationEventPublisher events;

    record Open(@NotNull UUID studentId, @NotNull UUID accountId, @NotNull UUID teacherId) {}
    record Text(String body) {}
    record Broadcast(UUID id, List<BroadcastService.Recipient> recipients, String body) {}
    record Read(long through) {}
    record Preferences(Boolean pinned, Long resolveThrough) {}
    record ChatName(String username, String displayName) {}
    record Rename(@NotNull @Size(max = 64) String displayName) {}
    record Group(UUID id, String name, Integer studyYear, UUID teacherId) {}
    record Teacher(UUID id, String username) {}
    record Routing(List<Group> groups, List<Teacher> teachers) {}
    record Assignment(@Min(1) @Max(12) Integer studyYear, UUID teacherId) {}
    record Progress(int accepted, int maxLabs, int ctf, List<Double> kt) {}

    @GetMapping(value = "/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    SseEmitter events(@AuthenticationPrincipal User user, jakarta.servlet.http.HttpServletRequest request) {
        Instant expiry = (Instant) request.getAttribute(JwtAuthenticationFilter.ATTR_TOKEN_EXPIRES_AT);
        return streams.subscribe(user.getId(), user.getRole() == Role.ADMIN ||
                user.getRole() == Role.INSTRUCTOR, expiry);
    }

    @GetMapping("/unread")
    long unread(@AuthenticationPrincipal User user) {
        return chats.unread(user.getId());
    }

    @GetMapping
    List<ChatService.Contact> contacts(@AuthenticationPrincipal User user) {
        return chats.contacts(user.getId());
    }

    @GetMapping("/display-name")
    @PreAuthorize("hasAnyRole('ADMIN','INSTRUCTOR')")
    public ChatName displayName(@AuthenticationPrincipal User user) {
        return db.sql("SELECT username,chat_display_name AS display_name FROM users WHERE id=?")
                .param(user.getId()).query(ChatName.class).single();
    }

    @PutMapping("/display-name")
    @PreAuthorize("hasAnyRole('ADMIN','INSTRUCTOR')")
    @Transactional
    public ChatName rename(@AuthenticationPrincipal User user, @Valid @RequestBody Rename input) {
        String name = input.displayName().strip().replaceAll("\\p{Zs}+", " ").strip();
        if (!input.displayName().isEmpty() && (name.isEmpty() ||
                input.displayName().matches("(?s).*[\\p{C}\\p{Zl}\\p{Zp}].*") ||
                name.codePoints().noneMatch(Character::isLetterOrDigit))) {
            throw new IllegalArgumentException("Введите имя в одну строку, используя буквы или цифры");
        }
        var saved = db.sql("""
                UPDATE users SET chat_display_name=nullif(?, '') WHERE id=? AND chat_is_staff(id)
                RETURNING username,chat_display_name AS display_name
                """).params(name,user.getId()).query(ChatName.class).optional().orElseThrow(ChatService::denied);
        events.publishEvent(new ChatEvents.Changed(null,null));
        return saved;
    }

    @PostMapping("/broadcasts")
    @PreAuthorize("hasAnyRole('ADMIN','INSTRUCTOR')")
    public BroadcastService.Receipt broadcast(@AuthenticationPrincipal User user, @RequestBody Broadcast input) {
        return broadcasts.send(user.getId(),input.id(),input.recipients(),input.body(),false);
    }

    @PostMapping("/open")
    UUID open(@AuthenticationPrincipal User user, @Valid @RequestBody Open request) {
        return chats.open(user.getId(), request.studentId(), request.accountId(), request.teacherId());
    }

    @GetMapping("/{id}/history")
    ChatService.History history(@AuthenticationPrincipal User user, @PathVariable UUID id,
                                @RequestParam(required = false) Long before, @RequestParam(required = false) Long after) {
        return chats.history(user.getId(), id, before, after);
    }

    @PostMapping("/{id}/send")
    void send(@AuthenticationPrincipal User user, @PathVariable UUID id, @RequestBody Text text) {
        chats.send(user.getId(), id, text.body(), null, null, null);
    }

    @PostMapping("/{id}/read")
    void read(@AuthenticationPrincipal User user, @PathVariable UUID id, @RequestBody Read read) {
        chats.read(user.getId(), id, read.through());
    }

    @PostMapping("/{id}/preferences")
    void preferences(@AuthenticationPrincipal User user, @PathVariable UUID id, @RequestBody Preferences prefs) {
        chats.preferences(user.getId(), id, prefs.pinned(), prefs.resolveThrough());
    }

    @GetMapping("/{id}/progress")
    @PreAuthorize("hasAnyRole('ADMIN','INSTRUCTOR')")
    Progress progress(@AuthenticationPrincipal User user, @PathVariable UUID id) {
        var pair = chats.members(user.getId(), id);
        var row = gradebook.getMyGradebookRow(pair.accountName())
                .filter(r -> pair.studentId().equals(r.studentId())).orElseThrow(ChatService::denied);
        return new Progress(row.acceptedLabsCount(), pair.maxLabs(), row.ctfScore(),
                List.of(row.kt1(), row.kt2(), row.kt3(), row.kt4()));
    }

    @GetMapping("/routing")
    @PreAuthorize("hasRole('ADMIN')")
    public Routing routing() {
        return new Routing(db.sql("""
                SELECT id,name,study_year,chat_teacher_id AS teacher_id FROM academic_groups ORDER BY name
                """).query(Group.class).list(), db.sql("""
                SELECT id,username FROM users WHERE role IN ('ADMIN','INSTRUCTOR') AND status='ACTIVE' ORDER BY username
                """).query(Teacher.class).list());
    }

    @PutMapping("/routing/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @Transactional
    public void assign(@PathVariable UUID id, @Valid @RequestBody Assignment input) {
        if (input.teacherId() != null && !db.sql("""
                SELECT EXISTS(SELECT FROM users WHERE id=? AND role IN ('ADMIN','INSTRUCTOR') AND status='ACTIVE')
                """).param(input.teacherId()).query(Boolean.class).single()) {
            throw new IllegalArgumentException("Преподаватель недоступен");
        }
        if (db.sql("UPDATE academic_groups SET study_year=?,chat_teacher_id=? WHERE id=?")
                .param(input.studyYear()).param(input.teacherId()).param(id).update() == 0) {
            throw new IllegalArgumentException("Группа не найдена");
        }
        events.publishEvent(new ChatEvents.Changed(null, null));
    }
}
