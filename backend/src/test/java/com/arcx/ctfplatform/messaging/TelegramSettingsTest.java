package com.arcx.ctfplatform.messaging;

import com.arcx.ctfplatform.users.entity.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;

import java.sql.ResultSet;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class TelegramSettingsTest {

    private JdbcClient db;
    private BridgeConfig config;
    private BotServer bot;
    private TelegramSettings settings;
    private User user;

    @BeforeEach
    void setUp() {
        db = mock(JdbcClient.class);
        config = mock(BridgeConfig.class);
        bot = mock(BotServer.class);
        settings = new TelegramSettings(db, config, bot);
        user = new User();
        user.setId(UUID.randomUUID());
    }

    @Test
    @SuppressWarnings("unchecked")
    void stateReturnsDefaultWhenNoLinkRowExists() {
        JdbcClient.StatementSpec spec = mock(JdbcClient.StatementSpec.class);
        JdbcClient.MappedQuerySpec<TelegramSettings.State> querySpec = mock(JdbcClient.MappedQuerySpec.class);

        when(bot.ready()).thenReturn(true);
        when(bot.botUsername()).thenReturn("ctf_test_bot");
        when(db.sql(anyString())).thenReturn(spec);
        when(spec.param(user.getId())).thenReturn(spec);
        when(spec.query(any(RowMapper.class))).thenReturn(querySpec);
        when(querySpec.optional()).thenReturn(Optional.empty());

        TelegramSettings.State state = settings.state(user);

        assertThat(state.configured()).isTrue();
        assertThat(state.linked()).isFalse();
        assertThat(state.botUsername()).isEqualTo("ctf_test_bot");
        assertThat(state.expiresAt()).isNull();
        assertThat(state.pendingConfirmation()).isFalse();
        assertThat(state.remainingConfirmAttempts()).isEqualTo(TelegramSettings.MAX_CONFIRM_ATTEMPTS);
    }

    @Test
    @SuppressWarnings("unchecked")
    void stateComputesPendingConfirmationAndRemainingAttempts() throws Exception {
        JdbcClient.StatementSpec spec = mock(JdbcClient.StatementSpec.class);
        JdbcClient.MappedQuerySpec<TelegramSettings.State> querySpec = mock(JdbcClient.MappedQuerySpec.class);
        Instant future = Instant.now().plus(3, ChronoUnit.MINUTES);

        when(bot.ready()).thenReturn(true);
        when(bot.botUsername()).thenReturn("ctf_test_bot");
        when(db.sql(anyString())).thenReturn(spec);
        when(spec.param(user.getId())).thenReturn(spec);
        when(spec.query(any(RowMapper.class))).thenAnswer(inv -> {
            RowMapper<TelegramSettings.State> mapper = inv.getArgument(0);
            ResultSet rs = mock(ResultSet.class);
            when(rs.getBoolean(1)).thenReturn(false); // linked
            when(rs.getBoolean(2)).thenReturn(true);  // enabled
            when(rs.getBoolean(3)).thenReturn(true);  // include_profile
            when(rs.getBoolean(4)).thenReturn(true);  // include_text
            when(rs.getBoolean(5)).thenReturn(true);  // notify_chat
            when(rs.getBoolean(6)).thenReturn(true);  // notify_grades
            when(rs.getBoolean(7)).thenReturn(true);  // notify_events
            when(rs.getTimestamp(8)).thenReturn(Timestamp.from(future)); // expires_at
            when(rs.getBoolean(9)).thenReturn(true);  // pending_chat IS NOT NULL
            when(rs.getInt(10)).thenReturn(2);        // failed_confirm_attempts
            TelegramSettings.State mapped = mapper.mapRow(rs, 0);
            when(querySpec.optional()).thenReturn(Optional.ofNullable(mapped));
            return querySpec;
        });

        TelegramSettings.State state = settings.state(user);

        assertThat(state.linked()).isFalse();
        assertThat(state.pendingConfirmation()).isTrue();
        assertThat(state.expiresAt()).isEqualTo(future);
        assertThat(state.remainingConfirmAttempts()).isEqualTo(3);
    }

    @Test
    @SuppressWarnings("unchecked")
    void linkReturnsUrlAndExpiresAt() {
        JdbcClient.StatementSpec spec = mock(JdbcClient.StatementSpec.class);
        when(bot.ready()).thenReturn(true);
        when(bot.botUsername()).thenReturn("ctf_test_bot");
        when(db.sql(anyString())).thenReturn(spec);
        when(spec.params(any(Object[].class))).thenReturn(spec);
        when(spec.update()).thenReturn(1);

        Instant before = Instant.now();
        TelegramSettings.Link link = settings.link(user);

        assertThat(link.url()).startsWith("https://t.me/ctf_test_bot?start=");
        assertThat(link.expiresAt()).isAfter(before.plus(4, ChronoUnit.MINUTES));
    }

    @Test
    @SuppressWarnings("unchecked")
    void confirmReportsRemainingAttemptsOnWrongCode() {
        JdbcClient.StatementSpec confirmSpec = mock(JdbcClient.StatementSpec.class);
        JdbcClient.StatementSpec failSpec = mock(JdbcClient.StatementSpec.class);
        JdbcClient.MappedQuerySpec<int[]> querySpec = mock(JdbcClient.MappedQuerySpec.class);

        when(db.sql(anyString())).thenReturn(confirmSpec, failSpec);
        when(confirmSpec.params(user.getId(), 12345L)).thenReturn(confirmSpec);
        when(confirmSpec.update()).thenReturn(0);
        when(failSpec.param(user.getId())).thenReturn(failSpec);
        when(failSpec.query(any(RowMapper.class))).thenReturn(querySpec);
        when(querySpec.optional()).thenReturn(Optional.of(new int[]{2, 0}));

        assertThatThrownBy(() -> settings.confirm(user, new TelegramSettings.Confirm(12345L)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("3 из 5");
    }

    @Test
    @SuppressWarnings("unchecked")
    void confirmReportsInvalidationAfterFiveFailedAttempts() {
        JdbcClient.StatementSpec confirmSpec = mock(JdbcClient.StatementSpec.class);
        JdbcClient.StatementSpec failSpec = mock(JdbcClient.StatementSpec.class);
        JdbcClient.MappedQuerySpec<int[]> querySpec = mock(JdbcClient.MappedQuerySpec.class);

        when(db.sql(anyString())).thenReturn(confirmSpec, failSpec);
        when(confirmSpec.params(user.getId(), 12345L)).thenReturn(confirmSpec);
        when(confirmSpec.update()).thenReturn(0);
        when(failSpec.param(user.getId())).thenReturn(failSpec);
        when(failSpec.query(any(RowMapper.class))).thenReturn(querySpec);
        when(querySpec.optional()).thenReturn(Optional.of(new int[]{0, 1}));

        assertThatThrownBy(() -> settings.confirm(user, new TelegramSettings.Confirm(12345L)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("аннулирована");
    }
}
