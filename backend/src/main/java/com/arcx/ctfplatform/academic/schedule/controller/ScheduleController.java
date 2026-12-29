package com.arcx.ctfplatform.academic.schedule.controller;

import com.arcx.ctfplatform.academic.attendance.entity.SessionType;
import com.arcx.ctfplatform.academic.schedule.dto.ScheduleSessionDto;
import com.arcx.ctfplatform.academic.schedule.dto.ScheduleSessionRequest;
import com.arcx.ctfplatform.academic.schedule.dto.StudentScheduleOverviewDto;
import com.arcx.ctfplatform.academic.schedule.service.ScheduleService;
import com.arcx.ctfplatform.users.entity.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
public class ScheduleController {

    private final ScheduleService scheduleService;

    @GetMapping("/api/admin/schedule")
    @PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
    public ResponseEntity<List<ScheduleSessionDto>> listForAdmin(
            @RequestParam(required = false) UUID groupId,
            @RequestParam(required = false) UUID flowId,
            @RequestParam(required = false) SessionType sessionType
    ) {
        return ResponseEntity.ok(scheduleService.listForAdmin(groupId, flowId, sessionType));
    }

    @PostMapping("/api/admin/schedule")
    @PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
    public ResponseEntity<ScheduleSessionDto> createSession(
            @Valid @RequestBody ScheduleSessionRequest request,
            @AuthenticationPrincipal User user
    ) {
        ScheduleSessionDto created = scheduleService.createSession(request, user != null ? user.getId() : null);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PutMapping("/api/admin/schedule/{id}")
    @PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
    public ResponseEntity<ScheduleSessionDto> updateSession(
            @PathVariable UUID id,
            @Valid @RequestBody ScheduleSessionRequest request,
            @AuthenticationPrincipal User user
    ) {
        return ResponseEntity.ok(scheduleService.updateSession(id, request, user != null ? user.getId() : null));
    }

    @DeleteMapping("/api/admin/schedule/{id}")
    @PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
    public ResponseEntity<Void> deleteSession(
            @PathVariable UUID id,
            @AuthenticationPrincipal User user
    ) {
        scheduleService.deleteSession(id, user != null ? user.getId() : null);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/api/schedule/my")
    public ResponseEntity<StudentScheduleOverviewDto> getMySchedule(@AuthenticationPrincipal User user) {
        return ResponseEntity.ok(scheduleService.getStudentSchedule(user != null ? user.getId() : null));
    }

    @GetMapping("/api/schedule/my/{id}")
    public ResponseEntity<ScheduleSessionDto> getMySession(
            @PathVariable UUID id,
            @AuthenticationPrincipal User user
    ) {
        return ResponseEntity.ok(scheduleService.getStudentSession(user != null ? user.getId() : null, id));
    }

    @PostMapping("/api/schedule/my/{id}/check-in")
    public ResponseEntity<ScheduleSessionDto> checkIn(
            @PathVariable UUID id,
            @AuthenticationPrincipal User user
    ) {
        return ResponseEntity.ok(scheduleService.checkIn(user != null ? user.getId() : null, id));
    }

    @DeleteMapping("/api/schedule/my/{id}/check-in")
    public ResponseEntity<ScheduleSessionDto> cancelCheckIn(
            @PathVariable UUID id,
            @AuthenticationPrincipal User user
    ) {
        return ResponseEntity.ok(scheduleService.cancelCheckIn(user != null ? user.getId() : null, id));
    }

    @GetMapping("/api/schedule/my/export.ics")
    public ResponseEntity<byte[]> exportAllIcs(@AuthenticationPrincipal User user) {
        byte[] ics = scheduleService.exportAllIcs(user != null ? user.getId() : null);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"schedule.ics\"")
                .contentType(MediaType.parseMediaType("text/calendar; charset=UTF-8"))
                .body(ics);
    }

    @GetMapping("/api/schedule/my/{id}/export.ics")
    public ResponseEntity<byte[]> exportSessionIcs(
            @PathVariable UUID id,
            @AuthenticationPrincipal User user
    ) {
        byte[] ics = scheduleService.exportSessionIcs(user != null ? user.getId() : null, id);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"session.ics\"")
                .contentType(MediaType.parseMediaType("text/calendar; charset=UTF-8"))
                .body(ics);
    }
}
