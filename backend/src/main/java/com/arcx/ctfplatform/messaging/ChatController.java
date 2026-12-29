package com.arcx.ctfplatform.messaging;

import com.arcx.ctfplatform.academic.gradebook.GradebookService;
import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.common.security.JwtAuthenticationFilter;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.HashSet;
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
    private final AuditService auditService;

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
    public SseEmitter events(@AuthenticationPrincipal User user, jakarta.servlet.http.HttpServletRequest request) {
        Instant expiry = (Instant) request.getAttribute(JwtAuthenticationFilter.ATTR_TOKEN_EXPIRES_AT);
        return streams.subscribe(user.getId(), user.getRole() == Role.ADMIN ||
                user.getRole() == Role.INSTRUCTOR, expiry);
    }

    @GetMapping("/unread")
    public long unread(@AuthenticationPrincipal User user) {
        return chats.unread(user.getId());
    }

    @GetMapping
    public List<ChatService.Contact> contacts(@AuthenticationPrincipal User user) {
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
        var affectedAccounts = new HashSet<>(db.sql("""
                SELECT DISTINCT c.account_id FROM chat_conversations c
                WHERE c.teacher_id=? OR EXISTS (
                    SELECT 1 FROM chat_messages m WHERE m.conversation_id=c.id AND m.author_id=?
                )
                """).params(user.getId(), user.getId()).query(UUID.class).list());
        events.publishEvent(new ChatEvents.Broadcast(affectedAccounts));
        return saved;
    }

    @GetMapping("/broadcasts")
    @PreAuthorize("hasAnyRole('ADMIN','INSTRUCTOR')")
    public List<BroadcastService.HistoryItem> broadcastHistory(@AuthenticationPrincipal User user) {
        return broadcasts.history(user.getId());
    }

    @PostMapping("/broadcasts")
    @PreAuthorize("hasAnyRole('ADMIN','INSTRUCTOR')")
    public BroadcastService.Receipt broadcast(@AuthenticationPrincipal User user, @RequestBody Broadcast input) {
        return broadcasts.send(user.getId(),input.id(),input.recipients(),input.body(),false);
    }

    @PostMapping("/open")
    public UUID open(@AuthenticationPrincipal User user, @Valid @RequestBody Open request) {
        return chats.open(user.getId(), request.studentId(), request.accountId(), request.teacherId());
    }

    @GetMapping("/{id}/history")
    public ChatService.History history(@AuthenticationPrincipal User user, @PathVariable UUID id,
                                       @RequestParam(required = false) Long before, @RequestParam(required = false) Long after) {
        return chats.history(user.getId(), id, before, after);
    }

    @GetMapping("/{id}/search")
    public List<ChatService.Message> search(@AuthenticationPrincipal User user, @PathVariable UUID id,
                                            @RequestParam(name = "q", defaultValue = "") String query) {
        return chats.search(user.getId(), id, query);
    }

    @PostMapping(value = "/{id}/attachments", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ChatService.Message sendAttachment(@AuthenticationPrincipal User user,
                                              @PathVariable UUID id,
                                              @RequestPart("file") MultipartFile file,
                                              @RequestParam(name = "body", required = false) String body) {
        return chats.sendAttachment(user.getId(), id, file, body);
    }

    @GetMapping("/attachments/{attachmentId}")
    public ResponseEntity<Resource> downloadAttachment(@AuthenticationPrincipal User user,
                                                       @PathVariable UUID attachmentId) {
        var download = chats.downloadAttachment(user.getId(), attachmentId);
        boolean inline = download.contentType().startsWith("image/")
                || "application/pdf".equals(download.contentType())
                || "text/markdown".equals(download.contentType())
                || "text/plain".equals(download.contentType());
        ContentDisposition disposition = (inline ? ContentDisposition.inline() : ContentDisposition.attachment())
                .filename(download.fileName(), StandardCharsets.UTF_8)
                .build();
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .header("X-Content-Type-Options", "nosniff")
                .contentType(MediaType.parseMediaType(download.contentType()))
                .contentLength(download.sizeBytes())
                .body(download.resource());
    }

    @PostMapping("/{id}/send")
    public void send(@AuthenticationPrincipal User user, @PathVariable UUID id, @RequestBody Text text) {
        chats.send(user.getId(), id, text.body(), null, null, null);
    }

    @PostMapping("/{id}/read")
    public void read(@AuthenticationPrincipal User user, @PathVariable UUID id, @RequestBody Read read) {
        chats.read(user.getId(), id, read.through());
    }

    @PostMapping("/{id}/preferences")
    public void preferences(@AuthenticationPrincipal User user, @PathVariable UUID id, @RequestBody Preferences prefs) {
        chats.preferences(user.getId(), id, prefs.pinned(), prefs.resolveThrough());
    }

    @GetMapping("/{id}/progress")
    @PreAuthorize("hasAnyRole('ADMIN','INSTRUCTOR')")
    public Progress progress(@AuthenticationPrincipal User user, @PathVariable UUID id) {
        var pair = chats.members(user.getId(), id);
        var row = gradebook.getMyGradebookRow(pair.accountName())
                .filter(r -> pair.studentId().equals(r.studentId())).orElseThrow(ChatService::denied);
        return new Progress(row.acceptedLabsCount(), pair.maxLabs(), row.ctfScore(),
                row.ktScores() != null && !row.ktScores().isEmpty()
                        ? java.util.stream.IntStream.rangeClosed(1, row.ktCount())
                                .mapToObj(slot -> row.ktScores().getOrDefault(slot, 0.0))
                                .toList()
                        : List.of(row.kt1(), row.kt2(), row.kt3(), row.kt4()));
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
    public void assign(@AuthenticationPrincipal User user, @PathVariable UUID id, @Valid @RequestBody Assignment input) {
        if (input.teacherId() != null && !db.sql("""
                SELECT EXISTS(SELECT 1 FROM users WHERE id=? AND role IN ('ADMIN','INSTRUCTOR') AND status='ACTIVE' FOR SHARE)
                """).param(input.teacherId()).query(Boolean.class).single()) {
            throw new IllegalArgumentException("Преподаватель недоступен");
        }
        if (db.sql("UPDATE academic_groups SET study_year=?,chat_teacher_id=? WHERE id=?")
                .param(input.studyYear()).param(input.teacherId()).param(id).update() == 0) {
            throw new IllegalArgumentException("Группа не найдена");
        }
        auditService.logEvent(
                user.getId(),
                user.getUsername(),
                user.getRole() != null ? user.getRole().name() : null,
                "CHAT_GROUP_ROUTING_UPDATE",
                "group:" + id,
                null,
                "studyYear=" + input.studyYear() + ",teacherId=" + input.teacherId(),
                null
        );
        events.publishEvent(new ChatEvents.Changed(null, null));
    }
}
