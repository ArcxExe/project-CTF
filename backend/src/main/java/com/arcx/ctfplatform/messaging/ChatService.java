package com.arcx.ctfplatform.messaging;

import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Transactional
public class ChatService {
    public static final long MAX_ATTACHMENT_SIZE_BYTES = 5L * 1024L * 1024L;
    public static final String CHAT_ATTACHMENTS_SUBDIR = "chat-attachments";
    private static final Set<String> ALLOWED_ATTACHMENT_TYPES = Set.of(
            "image/png",
            "image/jpeg",
            "image/webp",
            "image/gif",
            "application/pdf",
            "text/plain",
            "text/markdown",
            "text/x-markdown",
            "application/zip"
    );

    private final JdbcClient db;
    private final ApplicationEventPublisher events;

    @Value("${app.storage.upload-dir:uploads}")
    private String uploadDir = "uploads";

    void setUploadDir(String uploadDir) {
        this.uploadDir = uploadDir;
    }

    public record AttachmentDto(UUID id, String fileName, String contentType, long sizeBytes) {}
    public record AttachmentDownload(String fileName, String contentType, long sizeBytes, Resource resource) {}
    record Contact(UUID studentId, UUID accountId, UUID teacherId, String fullName, String studentCode,
                   String teacherName, UUID groupId, String groupName, Integer studyYear, String flowName,
                   Integer pairNumber, UUID conversationId, boolean pinned, boolean waiting, long unread,
                   String preview, Instant sentAt, Boolean fromTeacher, boolean studentCanWrite,
                   String previewAuthor, boolean ownPreview) {}
    record Members(UUID accountId, UUID teacherId, UUID studentId, String accountName, int maxLabs, UUID notificationTeacher) {}
    record Message(long id, boolean fromTeacher, String body, Instant sentAt, boolean telegram, boolean broadcast,
                   UUID authorId, String authorName, List<AttachmentDto> attachments) {
        Message(long id, boolean fromTeacher, String body, Instant sentAt, boolean telegram, boolean broadcast,
                UUID authorId, String authorName) {
            this(id, fromTeacher, body, sentAt, telegram, broadcast, authorId, authorName, List.of());
        }
        Message {
            attachments = attachments == null ? List.of() : List.copyOf(attachments);
        }
    }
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
                .query((rs, rowNum) -> new Message(
                        rs.getLong("id"),
                        rs.getBoolean("from_teacher"),
                        rs.getString("body"),
                        rs.getTimestamp("sent_at").toInstant(),
                        rs.getBoolean("telegram"),
                        rs.getBoolean("broadcast"),
                        rs.getObject("author_id", UUID.class),
                        rs.getString("author_name"),
                        List.of()
                )).list();
        if (after == null) page = page.reversed();
        page = attachFiles(page);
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

    private List<Message> attachFiles(List<Message> messages) {
        if (messages.isEmpty()) {
            return messages;
        }
        List<Long> messageIds = messages.stream().map(Message::id).toList();
        Map<Long, List<AttachmentDto>> byMessage = new HashMap<>();
        db.sql("""
                SELECT id, message_id, file_name, content_type, size_bytes
                FROM chat_message_attachments
                WHERE message_id IN (:ids)
                ORDER BY created_at ASC, id ASC
                """)
                .param("ids", messageIds)
                .query(rs -> {
                    long msgId = rs.getLong("message_id");
                    byMessage.computeIfAbsent(msgId, ignored -> new ArrayList<>())
                            .add(new AttachmentDto(
                                    rs.getObject("id", UUID.class),
                                    rs.getString("file_name"),
                                    rs.getString("content_type"),
                                    rs.getLong("size_bytes")
                            ));
                });
        if (byMessage.isEmpty()) {
            return messages;
        }
        return messages.stream()
                .map(m -> new Message(
                        m.id(),
                        m.fromTeacher(),
                        m.body(),
                        m.sentAt(),
                        m.telegram(),
                        m.broadcast(),
                        m.authorId(),
                        m.authorName(),
                        byMessage.getOrDefault(m.id(), List.of())
                ))
                .toList();
    }

    static String escapeLike(String raw) {
        return raw.replace("\\", "\\\\")
                .replace("%", "\\%")
                .replace("_", "\\_");
    }

    @Transactional(readOnly = true)
    public List<Message> search(UUID user, UUID id, String query) {
        members(user, id);
        if (query == null || query.isBlank()) {
            return List.of();
        }
        String pattern = "%" + escapeLike(query.strip()) + "%";
        List<Message> matches = db.sql("""
                SELECT m.id,m.from_teacher,m.body,m.sent_at,m.telegram_message IS NOT NULL OR EXISTS (
                    SELECT FROM chat_broadcasts b WHERE b.id=m.broadcast_id AND via_telegram
                ) AS telegram, m.broadcast_id IS NOT NULL AS broadcast,
                    m.author_id, coalesce(u.chat_display_name,u.username) AS author_name
                FROM chat_messages m LEFT JOIN users u ON u.id=m.author_id
                WHERE m.conversation_id = :id AND m.body ILIKE :pattern ESCAPE '\\'
                ORDER BY m.id DESC
                LIMIT 50
                """)
                .param("id", id)
                .param("pattern", pattern)
                .query((rs, rowNum) -> new Message(
                        rs.getLong("id"),
                        rs.getBoolean("from_teacher"),
                        rs.getString("body"),
                        rs.getTimestamp("sent_at").toInstant(),
                        rs.getBoolean("telegram"),
                        rs.getBoolean("broadcast"),
                        rs.getObject("author_id", UUID.class),
                        rs.getString("author_name"),
                        List.of()
                ))
                .list();
        return attachFiles(matches);
    }

    public Message sendAttachment(UUID user, UUID id, MultipartFile file, String caption) {
        var pair = lock(user, id);
        boolean teacher = !pair.accountId().equals(user);
        if (!teacher && !db.sql("""
                SELECT p.student_writing AND g.student_writing AND s.student_writing
                FROM students s JOIN academic_groups g ON g.id=s.group_id CROSS JOIN chat_policy p
                WHERE s.id=? FOR SHARE OF p
                """).param(pair.studentId()).query(Boolean.class).single()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Преподаватель отключил отправку сообщений");
        }
        if (!teacher && db.sql("""
                SELECT count(*) FROM chat_messages WHERE conversation_id=? AND NOT from_teacher
                AND sent_at > now() - interval '1 minute'
                """).param(id).query(Long.class).single() >= 30) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Слишком много сообщений. Подождите минуту");
        }
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Выберите файл для отправки");
        }
        if (file.getSize() > MAX_ATTACHMENT_SIZE_BYTES) {
            throw new IllegalArgumentException("Размер файла превышает 5 МБ");
        }
        String originalName = sanitizeOriginalFilename(file.getOriginalFilename());
        String contentType = normalizeAllowedMimeType(file.getContentType(), originalName);
        String body = caption != null && !caption.isBlank() ? caption.strip() : originalName;
        validateText(body);

        Path targetDir = resolveAttachmentRoot();
        String storedName = UUID.randomUUID() + extractSafeExtension(originalName);
        Path targetPath = targetDir.resolve(storedName).normalize();
        if (!targetPath.startsWith(targetDir)) {
            throw new IllegalArgumentException("Недопустимый путь для сохранения файла");
        }
        try {
            Files.createDirectories(targetDir);
            try (InputStream in = file.getInputStream()) {
                Files.copy(in, targetPath, StandardCopyOption.REPLACE_EXISTING);
            }
            if ("text/markdown".equals(contentType) || "text/plain".equals(contentType)) {
                validateNoNulBytes(targetPath);
            }
        } catch (IllegalArgumentException ex) {
            try {
                Files.deleteIfExists(targetPath);
            } catch (IOException ignored) {
                // Best-effort cleanup on validation failure.
            }
            throw ex;
        } catch (IOException ex) {
            try {
                Files.deleteIfExists(targetPath);
            } catch (IOException ignored) {
                // Best-effort cleanup on copy failure.
            }
            throw new IllegalStateException("Не удалось сохранить вложение", ex);
        }

        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCompletion(int status) {
                    if (status != STATUS_COMMITTED) {
                        try {
                            Files.deleteIfExists(targetPath);
                        } catch (IOException ignored) {
                            // Best-effort cleanup on rollback.
                        }
                    }
                }
            });
        }

        String storagePath = CHAT_ATTACHMENTS_SUBDIR + "/" + storedName;
        var row = db.sql("""
                INSERT INTO chat_messages(conversation_id,from_teacher,body,author_id)
                VALUES (?,?,?,?)
                RETURNING id, sent_at
                """)
                .params(id, teacher, body, teacher ? user : null)
                .query((rs, rowNum) -> new Object[]{rs.getLong("id"), rs.getTimestamp("sent_at").toInstant()})
                .single();
        long messageId = (long) row[0];
        Instant sentAt = (Instant) row[1];

        UUID attachmentId = db.sql("""
                INSERT INTO chat_message_attachments(message_id, file_name, content_type, size_bytes, storage_path)
                VALUES (?, ?, ?, ?, ?)
                RETURNING id
                """)
                .params(messageId, originalName, contentType, file.getSize(), storagePath)
                .query(UUID.class)
                .single();

        db.sql("UPDATE chat_conversations SET resolved=false WHERE id=?").param(id).update();
        if (!teacher) {
            db.sql("""
                    INSERT INTO chat_telegram_queue(message_id,chat_id)
                    SELECT ?,chat_id FROM chat_telegram_links WHERE teacher_id=? AND enabled AND chat_id IS NOT NULL FOR SHARE
                    """).param(messageId).param(pair.notificationTeacher()).update();
        } else {
            db.sql("""
                    INSERT INTO chat_telegram_queue(message_id,chat_id)
                    SELECT ?,chat_id FROM chat_telegram_links
                    WHERE teacher_id=? AND enabled AND notify_chat AND chat_id IS NOT NULL FOR SHARE
                    """).param(messageId).param(pair.accountId()).update();
        }
        changed(pair);
        String authorName = teacher
                ? db.sql("SELECT coalesce(chat_display_name, username) FROM users WHERE id=?")
                        .param(user).query(String.class).optional().orElse(null)
                : null;
        return new Message(
                messageId,
                teacher,
                body,
                sentAt,
                false,
                false,
                teacher ? user : null,
                authorName,
                List.of(new AttachmentDto(attachmentId, originalName, contentType, file.getSize()))
        );
    }

    @Transactional(readOnly = true)
    public AttachmentDownload downloadAttachment(UUID user, UUID attachmentId) {
        var meta = db.sql("""
                SELECT a.id, a.file_name, a.content_type, a.size_bytes, a.storage_path, m.conversation_id
                FROM chat_message_attachments a
                JOIN chat_messages m ON m.id = a.message_id
                WHERE a.id = ?
                """)
                .param(attachmentId)
                .query((rs, rowNum) -> new StoredAttachmentRow(
                        rs.getObject("id", UUID.class),
                        rs.getString("file_name"),
                        rs.getString("content_type"),
                        rs.getLong("size_bytes"),
                        rs.getString("storage_path"),
                        rs.getObject("conversation_id", UUID.class)
                ))
                .optional()
                .orElseThrow(() -> new NoSuchElementException("Вложение не найдено"));

        // Strictly verify caller is a member of the conversation or staff.
        members(user, meta.conversationId());

        Path root = Paths.get(uploadDir).toAbsolutePath().normalize();
        Path resolved = root.resolve(meta.storagePath()).normalize();
        if (!resolved.startsWith(root) || !Files.isRegularFile(resolved)) {
            throw new NoSuchElementException("Файл вложения недоступен");
        }
        return new AttachmentDownload(
                meta.fileName(),
                meta.contentType(),
                meta.sizeBytes(),
                new FileSystemResource(resolved)
        );
    }

    private Path resolveAttachmentRoot() {
        return Paths.get(uploadDir).toAbsolutePath().normalize().resolve(CHAT_ATTACHMENTS_SUBDIR).normalize();
    }

    static String normalizeAllowedMimeType(String contentType) {
        return normalizeAllowedMimeType(contentType, null);
    }

    static String normalizeAllowedMimeType(String contentType, String originalFilename) {
        String normalized = contentType == null
                ? ""
                : contentType.split(";", 2)[0].strip().toLowerCase(Locale.ROOT);
        String lowerName = originalFilename == null ? "" : originalFilename.toLowerCase(Locale.ROOT);
        boolean isMarkdownFilename = lowerName.endsWith(".md") || lowerName.endsWith(".markdown");
        if (isMarkdownFilename && (normalized.isEmpty()
                || "application/octet-stream".equals(normalized)
                || "text/plain".equals(normalized)
                || "text/markdown".equals(normalized)
                || "text/x-markdown".equals(normalized))) {
            return "text/markdown";
        }
        if ("text/x-markdown".equals(normalized)) {
            return "text/markdown";
        }
        if (normalized.isEmpty()) {
            throw new IllegalArgumentException("Недопустимый тип файла");
        }
        if (!ALLOWED_ATTACHMENT_TYPES.contains(normalized)) {
            throw new IllegalArgumentException("Тип файла не поддерживается: " + normalized);
        }
        return normalized;
    }

    private static void validateNoNulBytes(Path file) throws IOException {
        try (InputStream in = Files.newInputStream(file)) {
            byte[] buffer = new byte[8192];
            int read;
            while ((read = in.read(buffer)) != -1) {
                for (int i = 0; i < read; i++) {
                    if (buffer[i] == 0) {
                        throw new IllegalArgumentException("Некорректное содержимое текстового файла");
                    }
                }
            }
        }
    }

    private static String sanitizeOriginalFilename(String rawName) {
        if (rawName == null || rawName.isBlank()) {
            return "attachment";
        }
        String normalized = rawName.replace('\\', '/');
        int slash = normalized.lastIndexOf('/');
        String base = slash >= 0 ? normalized.substring(slash + 1) : normalized;
        base = base.replaceAll("[\\p{Cntrl}]", "").strip();
        if (base.isEmpty()) {
            return "attachment";
        }
        return base.length() > 255 ? base.substring(base.length() - 255) : base;
    }

    private static String extractSafeExtension(String fileName) {
        int dot = fileName.lastIndexOf('.');
        if (dot <= 0 || dot == fileName.length() - 1) {
            return "";
        }
        String ext = fileName.substring(dot).toLowerCase(Locale.ROOT);
        return ext.matches("\\.[a-z0-9]{1,10}") ? ext : "";
    }

    private record StoredAttachmentRow(UUID id, String fileName, String contentType, long sizeBytes,
                                       String storagePath, UUID conversationId) {}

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
