package com.arcx.ctfplatform.messaging;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class BroadcastAndChatExtrasTest {

    @Mock
    private JdbcClient db;
    @Mock
    private JdbcClient.StatementSpec spec;
    @Mock
    private JdbcClient.MappedQuerySpec<Boolean> boolQuerySpec;
    @Mock
    private JdbcClient.MappedQuerySpec<BroadcastService.HistoryItem> historyQuerySpec;
    @Mock
    private ApplicationEventPublisher events;

    @InjectMocks
    private BroadcastService broadcastService;

    @Test
    void formatAudienceLabelHandlesRussianPluralsAndGroups() {
        assertThat(BroadcastService.formatAudienceLabel(1, List.of("ИБ-301")))
                .isEqualTo("1 студент · ИБ-301");
        assertThat(BroadcastService.formatAudienceLabel(3, List.of("ИБ-301", "ИБ-301")))
                .isEqualTo("3 студента · ИБ-301");
        assertThat(BroadcastService.formatAudienceLabel(12, List.of("ИБ-301", "ИБ-302", "ИБ-303")))
                .isEqualTo("12 студентов · ИБ-301, ИБ-302 +1");
        assertThat(BroadcastService.formatAudienceLabel(5, List.of()))
                .isEqualTo("5 студентов");
    }

    @Test
    void broadcastHistoryDeniesNonStaff() {
        UUID studentUserId = UUID.randomUUID();
        when(db.sql("SELECT chat_is_staff(?)")).thenReturn(spec);
        when(spec.param(studentUserId)).thenReturn(spec);
        when(spec.query(Boolean.class)).thenReturn(boolQuerySpec);
        when(boolQuerySpec.single()).thenReturn(false);

        assertThatThrownBy(() -> broadcastService.history(studentUserId))
                .isInstanceOf(ResponseStatusException.class);
    }

    @Test
    void broadcastHistoryReturnsItemsForStaff() {
        UUID staffId = UUID.randomUUID();
        var item = new BroadcastService.HistoryItem(
                UUID.randomUUID(),
                "Важное объявление",
                "3 студента · ИБ-301",
                3,
                false,
                Instant.now(),
                "Преподаватель"
        );
        when(db.sql(anyString())).thenReturn(spec);
        when(spec.param(any(UUID.class))).thenReturn(spec);
        when(spec.query(Boolean.class)).thenReturn(boolQuerySpec);
        when(boolQuerySpec.single()).thenReturn(true);
        when(spec.query(BroadcastService.HistoryItem.class)).thenReturn(historyQuerySpec);
        when(historyQuerySpec.list()).thenReturn(List.of(item));

        assertThat(broadcastService.history(staffId)).containsExactly(item);
    }

    @Test
    void escapeLikeEscapesWildcardsAndBackslash() {
        assertThat(ChatService.escapeLike("100%_done\\now")).isEqualTo("100\\%\\_done\\\\now");
    }

    @Test
    void normalizeAllowedMimeTypeAcceptsAllowlistAndRejectsOthers() {
        assertThat(ChatService.normalizeAllowedMimeType("image/png; charset=utf-8")).isEqualTo("image/png");
        assertThat(ChatService.normalizeAllowedMimeType("application/pdf")).isEqualTo("application/pdf");
        assertThat(ChatService.normalizeAllowedMimeType("text/plain")).isEqualTo("text/plain");
        assertThat(ChatService.normalizeAllowedMimeType("text/markdown")).isEqualTo("text/markdown");
        assertThat(ChatService.normalizeAllowedMimeType("text/markdown; charset=utf-8")).isEqualTo("text/markdown");
        assertThat(ChatService.normalizeAllowedMimeType("text/x-markdown")).isEqualTo("text/markdown");
        assertThat(ChatService.normalizeAllowedMimeType("application/zip")).isEqualTo("application/zip");

        assertThat(ChatService.normalizeAllowedMimeType(null, "notes.md")).isEqualTo("text/markdown");
        assertThat(ChatService.normalizeAllowedMimeType("", "README.markdown")).isEqualTo("text/markdown");
        assertThat(ChatService.normalizeAllowedMimeType("application/octet-stream", "notes.md")).isEqualTo("text/markdown");
        assertThat(ChatService.normalizeAllowedMimeType("text/plain", "notes.md")).isEqualTo("text/markdown");

        assertThatThrownBy(() -> ChatService.normalizeAllowedMimeType("text/html"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> ChatService.normalizeAllowedMimeType("text/html", "notes.md"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> ChatService.normalizeAllowedMimeType("application/octet-stream", "file.exe"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> ChatService.normalizeAllowedMimeType("application/octet-stream", null))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> ChatService.normalizeAllowedMimeType(null))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void messageSecondaryConstructorDefaultsAttachmentsToEmptyList() {
        var msg = new ChatService.Message(1L, true, "Привет", Instant.now(), false, false, null, "Teacher");
        assertThat(msg.attachments()).isEmpty();
    }
}
