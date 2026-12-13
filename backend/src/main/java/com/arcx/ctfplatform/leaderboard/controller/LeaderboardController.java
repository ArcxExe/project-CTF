package com.arcx.ctfplatform.leaderboard.controller;

import com.arcx.ctfplatform.common.security.JwtAuthenticationFilter;
import com.arcx.ctfplatform.common.security.SseTicketService;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/leaderboard")
public class LeaderboardController {

    public record SseTicketResponse(String ticket, long expiresInSeconds) {
    }

    private final LeaderboardService leaderboardService;
    private final SseTicketService sseTicketService;

    public LeaderboardController(LeaderboardService leaderboardService) {
        this(leaderboardService, null);
    }

    @Autowired
    public LeaderboardController(
            LeaderboardService leaderboardService,
            @Autowired(required = false) SseTicketService sseTicketService
    ) {
        this.leaderboardService = leaderboardService;
        this.sseTicketService = sseTicketService;
    }

    @GetMapping
    public ResponseEntity<List<LeaderboardService.LeaderboardEntry>> getLeaderboard(
            @RequestParam(required = false) String scopeType,
            @RequestParam(required = false) UUID scopeId,
            @RequestParam(required = false) UUID competitionId) {
        return ResponseEntity.ok(leaderboardService.getLeaderboardSnapshot(scopeType, scopeId, competitionId));
    }

    public ResponseEntity<List<LeaderboardService.LeaderboardEntry>> getLeaderboard(
            String scopeType,
            UUID scopeId) {
        return getLeaderboard(scopeType, scopeId, null);
    }

    @PostMapping("/sse-ticket")
    public ResponseEntity<SseTicketResponse> issueSseTicket(HttpServletRequest request) {
        if (sseTicketService == null) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).build();
        }
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        UUID userId = leaderboardService.resolveCurrentUserId(auth);
        if (userId == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }
        Instant sessionExpiresAt = extractTokenExpiration(request);
        String ticket = sseTicketService.issueTicket(userId, sessionExpiresAt);
        return ResponseEntity.ok(new SseTicketResponse(ticket, SseTicketService.DEFAULT_TTL_SECONDS));
    }

    @GetMapping("/live")
    public SseEmitter streamLeaderboard(
            @RequestParam(required = false) String scopeType,
            @RequestParam(required = false) UUID scopeId,
            @RequestParam(required = false) UUID competitionId,
            HttpServletRequest request) {
        return leaderboardService.subscribe(scopeType, scopeId, extractTokenExpiration(request), competitionId);
    }

    @GetMapping("/events")
    public SseEmitter streamEvents(HttpServletRequest request) {
        return leaderboardService.subscribeEvents(extractTokenExpiration(request));
    }

    private static Instant extractTokenExpiration(HttpServletRequest request) {
        if (request == null) {
            return null;
        }
        Object attr = request.getAttribute(JwtAuthenticationFilter.ATTR_TOKEN_EXPIRES_AT);
        return attr instanceof Instant instant ? instant : null;
    }
}
