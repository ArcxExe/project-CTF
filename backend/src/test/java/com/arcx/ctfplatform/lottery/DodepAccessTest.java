package com.arcx.ctfplatform.lottery;

import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.common.exception.GlobalExceptionHandler;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.lottery.controller.DodepAccessController;
import com.arcx.ctfplatform.lottery.service.DodepAccessService;
import com.arcx.ctfplatform.lottery.controller.DodepThemeController;
import com.arcx.ctfplatform.lottery.controller.DuelController;
import com.arcx.ctfplatform.lottery.service.DuelService;
import tools.jackson.databind.ObjectMapper;
import com.arcx.ctfplatform.lottery.service.DodepThemeService;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.test.context.junit.jupiter.web.SpringJUnitWebConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;

import java.time.Clock;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringJUnitWebConfig
class DodepAccessTest {
    @Configuration
    @EnableWebMvc
    @EnableWebSecurity
    @EnableMethodSecurity
    @Import({DodepAccessConfig.class, DodepAccessController.class, DodepAccessService.class,
            DodepThemeController.class, DodepThemeService.class, DuelController.class, DuelService.class,
            ObjectMapper.class, GlobalExceptionHandler.class, Games.class})
    static class Config {
        @Bean TimeProvider timeProvider() { return new TimeProvider(Clock.systemUTC()); }
        @Bean AuditService auditService() { return mock(AuditService.class); }
        @Bean JdbcTemplate jdbc() {
            JdbcTemplate db = mock(JdbcTemplate.class);
            when(db.queryForObject(anyString(), eq(Boolean.class))).thenReturn(true);
            when(db.update(anyString(), anyBoolean())).thenReturn(1);
            return db;
        }
    }

    @RestController
    static class Games {
        @RequestMapping({"/api/lottery/**", "/api/poker/**", "/api/admin/lottery", "/api/profile"})
        String play() { return "ok"; }
    }

    private MockMvc mvc;
    private AuditService auditService;

    @BeforeEach
    void setup(@Autowired WebApplicationContext context, @Autowired DodepAccessService access,
               @Autowired AuditService auditService) {
        mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
        this.auditService = auditService;
        access.setEnabled(true);
        reset(auditService);
    }

    @ParameterizedTest
    @ValueSource(strings = {"INSTRUCTOR", "ADMIN"})
    void closesAllStudentGamesAndReopens(String role) throws Exception {
        var teacher = user("teacher").roles(role);
        var student = user("student").roles("STUDENT");
        mvc.perform(put("/api/admin/dodep/access").with(teacher).with(csrf())
                        .contentType("application/json").content("{\"enabled\":false}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.enabled").value(false));
        verify(auditService).logEvent(isNull(), eq("teacher"), eq(role),
                eq("DODEP_ACCESS_TOGGLE"), eq("DODEP:1"), eq("enabled=true"), eq("enabled=false"), isNull());
        mvc.perform(get("/api/dodep/access").with(student))
                .andExpect(status().isOk()).andExpect(jsonPath("$.enabled").value(false));
        for (String path : new String[]{"/api/lottery", "/api/lottery/spin", "/api/lottery/blackjack/deal",
                "/api/lottery/crash", "/api/lottery/drop", "/api/lottery/slots", "/api/lottery/roulette/spin",
                "/api/lottery/roulette/access", "/api/lottery/roulette/transfer",
                "/api/lottery/theme", "/api/lottery/duel", "/api/lottery/rating", "/api/poker", "/api/poker/access"}) {
            mvc.perform(get(path).with(student)).andExpect(status().isForbidden())
                    .andExpect(header().string("X-Dodep-Disabled", "true"));
            mvc.perform(post(path).with(student).with(csrf())).andExpect(status().isForbidden());
        }
        mvc.perform(get("/api/admin/lottery").with(teacher)).andExpect(status().isOk());
        mvc.perform(get("/api/lottery/drop/artwork/icon").with(teacher)).andExpect(status().isOk());
        mvc.perform(get("/api/profile").with(student)).andExpect(status().isOk());
        mvc.perform(put("/api/admin/dodep/access").with(teacher).with(csrf())
                        .contentType("application/json").content("{\"enabled\":true}"))
                .andExpect(status().isOk());
        mvc.perform(get("/api/poker").with(student)).andExpect(status().isOk());
    }

    @Test
    void requiresAnExistingThemeAndRejectsDirectUnlock(@Autowired JdbcTemplate db) throws Exception {
        UUID id = UUID.randomUUID();
        var student = user(User.builder().id(id).role(Role.STUDENT).build());
        String url = "/api/lottery/theme";
        String body = "{\"theme\":\"night\",\"accountId\":\"" + id + "\"}";
        mvc.perform(get(url).with(student)).andExpect(status().isOk()).andExpect(jsonPath("$.theme").isEmpty());
        mvc.perform(put(url).with(student).with(csrf()).contentType("application/json").content(body))
                .andExpect(status().isForbidden());

        mvc.perform(post(url + "/unlock").with(student).with(csrf()).contentType("application/json").content(body))
                .andExpect(status().isForbidden());
        verify(db, never()).update(contains("INSERT INTO dodep_themes"), eq(id));
        when(db.update(startsWith("UPDATE dodep_themes"), eq("night"), eq(id))).thenReturn(1);
        mvc.perform(put(url).with(student).with(csrf()).contentType("application/json").content(body))
                .andExpect(status().isOk()).andExpect(jsonPath("$.theme").value("night"));
    }

    @Test
    void rejectsStaleAccountsAndInvalidThemes() throws Exception {
        var student = user(User.builder().id(UUID.randomUUID()).role(Role.STUDENT).build());
        String body = "{\"accountId\":\"" + UUID.randomUUID() + "\",\"theme\":\"classic\"}";
        mvc.perform(put("/api/lottery/theme").with(student).with(csrf()).contentType("application/json").content(body))
                .andExpect(status().isForbidden());
        mvc.perform(put("/api/lottery/theme").with(student).with(csrf()).contentType("application/json")
                        .content(body.replace("classic", "invalid")))
                .andExpect(status().isBadRequest());
    }

    @Test
    void checksDuelIdentityAndOnlyAcceptsPlayerChoices() throws Exception {
        UUID id = UUID.randomUUID();
        var student = user(User.builder().id(id).role(Role.STUDENT).build());
        String body = "{\"accountId\":\"" + id + "\",\"action\":\"start\"}";
        String url = "/api/lottery/duel";
        mvc.perform(post(url).with(student).with(csrf()).contentType("application/json")
                        .content(body.replace(id.toString(), UUID.randomUUID().toString())))
                .andExpect(status().isForbidden());
        mvc.perform(post(url).with(student).with(csrf()).contentType("application/json")
                        .content(body.replace("start", "win")))
                .andExpect(status().isBadRequest());
        mvc.perform(post(url).with(student).with(csrf()).contentType("application/json")
                        .content(body.replace("start", "next")))
                .andExpect(status().isConflict());
        mvc.perform(post(url).with(student).with(csrf()).contentType("application/json").content(body))
                .andExpect(status().isOk()).andExpect(jsonPath("$.frames[0].round").value(1))
                .andExpect(jsonPath("$.frames[0].phase.kind").value("show"))
                .andExpect(jsonPath("$..drum").isEmpty()).andExpect(jsonPath("$..memory").isEmpty());
    }

    @Test
    void rejectsStudentWritesAndMissingValues() throws Exception {
        mvc.perform(put("/api/admin/dodep/access").with(user("student").roles("STUDENT")).with(csrf())
                .contentType("application/json").content("{\"enabled\":false}")).andExpect(status().isForbidden());
        mvc.perform(put("/api/admin/dodep/access").with(user("admin").roles("ADMIN")).with(csrf())
                .contentType("application/json").content("{}")).andExpect(status().isBadRequest());
    }

    @Test
    void loadsSavedStateAndDoesNotPublishFailedWrites() {
        JdbcTemplate db = mock(JdbcTemplate.class);
        when(db.queryForObject(anyString(), eq(Boolean.class))).thenReturn(false);
        var access = new DodepAccessService(db);
        assertThat(access.isEnabled()).isFalse();
        assertThatThrownBy(() -> access.setEnabled(true)).isInstanceOf(IllegalStateException.class);
        assertThat(access.isEnabled()).isFalse();
    }
}
