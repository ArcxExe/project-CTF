package com.arcx.ctfplatform.common.security;

import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.entity.UserStatus;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;

import java.lang.reflect.Method;
import java.time.Clock;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class JwtAuthenticationFilterTest {

    private static final String TEST_SECRET = "Y3RmLXRlc3Qtc2VjcmV0LWtleS1hdC1sZWFzdC0zMi1ieXRlcy1sb25nIQ==";

    @Mock
    private CustomUserDetailsService userDetailsService;

    private AtomicReference<Instant> currentNow;
    private JwtService jwtService;
    private SseTicketService sseTicketService;
    private JwtAuthenticationFilter filter;

    @BeforeEach
    void setUp() {
        SecurityContextHolder.clearContext();
        currentNow = new AtomicReference<>(Instant.now());
        jwtService = new JwtService(TEST_SECRET, 3_600_000L, new StandardEnvironment());
        sseTicketService = new SseTicketService(currentNow::get);
        filter = new JwtAuthenticationFilter(jwtService, userDetailsService, sseTicketService);
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    @DisplayName("Issue #55: Rejects Bearer JWT passed via ?token= query or form parameter on REST and SSE endpoints")
    void rejectsBearerJwtInTokenQueryParameter() throws Exception {
        User student = User.builder()
                .id(UUID.randomUUID())
                .username("student1")
                .email("s1@ctf.local")
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .build();
        String jwt = jwtService.generateAccessToken(student);

        MockHttpServletRequest adminReq = new MockHttpServletRequest("GET", "/api/admin/students");
        adminReq.setServletPath("/api/admin/students");
        adminReq.setQueryString("token=" + jwt);
        adminReq.setParameter("token", jwt);

        filter.doFilter(adminReq, new MockHttpServletResponse(), new MockFilterChain());
        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();

        MockHttpServletRequest sseReq = new MockHttpServletRequest("GET", "/api/leaderboard/live");
        sseReq.setServletPath("/api/leaderboard/live");
        sseReq.setQueryString("token=" + jwt);
        sseReq.setParameter("token", jwt);

        filter.doFilter(sseReq, new MockHttpServletResponse(), new MockFilterChain());
        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
        verify(userDetailsService, never()).loadUserById(student.getId());
    }

    @Test
    @DisplayName("Issue #55: Accepts Authorization Bearer header and attaches token expiration attribute")
    void acceptsAuthorizationBearerHeaderAndSetsExpiryAttribute() throws Exception {
        UUID userId = UUID.randomUUID();
        User student = User.builder()
                .id(userId)
                .username("student1")
                .email("s1@ctf.local")
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .build();
        String jwt = jwtService.generateAccessToken(student);
        when(userDetailsService.loadUserById(userId)).thenReturn(student);

        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/leaderboard");
        req.setServletPath("/api/leaderboard");
        req.addHeader(HttpHeaders.AUTHORIZATION, "Bearer " + jwt);

        filter.doFilter(req, new MockHttpServletResponse(), new MockFilterChain());

        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNotNull();
        assertThat(req.getAttribute(JwtAuthenticationFilter.ATTR_TOKEN_EXPIRES_AT)).isInstanceOf(Instant.class);
    }

    @Test
    @DisplayName("Issue #55: Single-use SSE ticket works once on GET /api/leaderboard/live, fails on replay, expiry, and non-SSE endpoints")
    void singleUseSseTicketLifecycle() throws Exception {
        UUID userId = UUID.randomUUID();
        User student = User.builder()
                .id(userId)
                .username("student1")
                .email("s1@ctf.local")
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .build();
        Instant sessionExpiry = currentNow.get().plusSeconds(1800);
        when(userDetailsService.loadUserById(userId)).thenReturn(student);

        String adminAttemptTicket = sseTicketService.issueTicket(userId, sessionExpiry);
        MockHttpServletRequest restReq = new MockHttpServletRequest("GET", "/api/leaderboard");
        restReq.setServletPath("/api/leaderboard");
        restReq.setQueryString("ticket=" + adminAttemptTicket);
        filter.doFilter(restReq, new MockHttpServletResponse(), new MockFilterChain());
        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();

        String validTicket = sseTicketService.issueTicket(userId, sessionExpiry);
        MockHttpServletRequest sseReq1 = new MockHttpServletRequest("GET", "/api/leaderboard/live");
        sseReq1.setServletPath("/api/leaderboard/live");
        sseReq1.setQueryString("ticket=" + validTicket);
        filter.doFilter(sseReq1, new MockHttpServletResponse(), new MockFilterChain());
        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNotNull();
        assertThat(sseReq1.getAttribute(JwtAuthenticationFilter.ATTR_TOKEN_EXPIRES_AT)).isEqualTo(sessionExpiry);

        SecurityContextHolder.clearContext();
        MockHttpServletRequest sseReplay = new MockHttpServletRequest("GET", "/api/leaderboard/live");
        sseReplay.setServletPath("/api/leaderboard/live");
        sseReplay.setQueryString("ticket=" + validTicket);
        filter.doFilter(sseReplay, new MockHttpServletResponse(), new MockFilterChain());
        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();

        String expiringTicket = sseTicketService.issueTicket(userId, sessionExpiry);
        currentNow.set(currentNow.get().plusSeconds(31));
        MockHttpServletRequest sseExpired = new MockHttpServletRequest("GET", "/api/leaderboard/events");
        sseExpired.setServletPath("/api/leaderboard/events");
        sseExpired.setQueryString("ticket=" + expiringTicket);
        filter.doFilter(sseExpired, new MockHttpServletResponse(), new MockFilterChain());
        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
    }

    @Test
    @DisplayName("Issue #55: SecurityConfig.writeErrorResponse does not write JSON onto an already-committed SSE response")
    void writeErrorResponseSkipsCommittedResponse() throws Exception {
        ObjectMapper mapper = JsonMapper.builder().findAndAddModules().build();
        TimeProvider tp = new TimeProvider(Clock.systemUTC());
        SecurityConfig config = new SecurityConfig(
                mock(AuthRateLimitFilter.class),
                filter,
                mock(CsrfProtectingFilter.class),
                mapper,
                tp
        );

        HttpServletRequest req = new MockHttpServletRequest("GET", "/api/leaderboard/live");
        HttpServletResponse committedResp = mock(HttpServletResponse.class);
        when(committedResp.isCommitted()).thenReturn(true);

        Method m = SecurityConfig.class.getDeclaredMethod(
                "writeErrorResponse",
                HttpServletRequest.class,
                HttpServletResponse.class,
                HttpStatus.class,
                String.class
        );
        m.setAccessible(true);
        m.invoke(config, req, committedResp, HttpStatus.UNAUTHORIZED, "Требуется авторизация");

        verify(committedResp, never()).getWriter();
        verify(committedResp, never()).setStatus(401);
    }
}
