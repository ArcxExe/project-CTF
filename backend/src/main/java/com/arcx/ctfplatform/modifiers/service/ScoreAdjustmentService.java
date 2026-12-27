package com.arcx.ctfplatform.modifiers.service;

import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.Sort;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.repository.CompetitionRepository;
import com.arcx.ctfplatform.modifiers.entity.ScoreAdjustment;
import com.arcx.ctfplatform.modifiers.repository.ScoreAdjustmentRepository;
import com.arcx.ctfplatform.leaderboard.service.LeaderboardService;
import com.arcx.ctfplatform.notifications.entity.NotificationType;
import com.arcx.ctfplatform.notifications.event.NotificationEvent;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.repository.UserRepository;

@Service
public class ScoreAdjustmentService {

    private final ScoreAdjustmentRepository scoreAdjustmentRepository;
    private final LeaderboardService leaderboardService;
    private final StudentRepository studentRepository;
    private final UserRepository userRepository;

    @Autowired(required = false)
    private ApplicationEventPublisher eventPublisher;

    @Autowired(required = false)
    private CompetitionRepository competitionRepository;

    public void setEventPublisher(ApplicationEventPublisher eventPublisher) {
        this.eventPublisher = eventPublisher;
    }

    public void setCompetitionRepository(CompetitionRepository competitionRepository) {
        this.competitionRepository = competitionRepository;
    }

    public ScoreAdjustmentService(
            ScoreAdjustmentRepository scoreAdjustmentRepository,
            LeaderboardService leaderboardService
    ) {
        this(scoreAdjustmentRepository, leaderboardService, null, null);
    }

    @Autowired
    public ScoreAdjustmentService(
            ScoreAdjustmentRepository scoreAdjustmentRepository,
            LeaderboardService leaderboardService,
            @Autowired(required = false) StudentRepository studentRepository,
            @Autowired(required = false) UserRepository userRepository
    ) {
        this.scoreAdjustmentRepository = scoreAdjustmentRepository;
        this.leaderboardService = leaderboardService;
        this.studentRepository = studentRepository;
        this.userRepository = userRepository;
    }

    @Transactional
    public ScoreAdjustment createAdjustment(UUID studentId, UUID competitionId, Integer points, String reason) {
        return createAdjustment(studentId, competitionId, points, reason, resolveUserId(null));
    }

    @Transactional
    public ScoreAdjustment createAdjustment(
            UUID studentId,
            UUID competitionId,
            Integer points,
            String reason,
            UUID createdByUserId
    ) {
        UUID resolvedAuthorId = createdByUserId != null ? createdByUserId : resolveUserId(null);
        ScoreAdjustment adjustment = ScoreAdjustment.builder()
                .studentId(studentId)
                .competitionId(competitionId)
                .points(points)
                .reason(reason)
                .createdByUserId(resolvedAuthorId)
                .build();
        ScoreAdjustment saved = scoreAdjustmentRepository.save(adjustment);
        leaderboardService.broadcastUpdate();
        publishScoreAdjustmentNotification(saved);
        return saved;
    }

    private void publishScoreAdjustmentNotification(ScoreAdjustment saved) {
        if (eventPublisher == null || studentRepository == null || saved == null || saved.getStudentId() == null) {
            return;
        }
        try {
            studentRepository.findById(saved.getStudentId())
                    .map(Student::getUserId)
                    .ifPresent(userId -> {
                        int pts = saved.getPoints() != null ? saved.getPoints() : 0;
                        String ptsLabel = pts >= 0 ? "+" + pts : String.valueOf(pts);
                        String compTitle = null;
                        if (saved.getCompetitionId() != null && competitionRepository != null) {
                            compTitle = competitionRepository.findById(saved.getCompetitionId())
                                    .map(Competition::getTitle)
                                    .filter(t -> !t.isBlank())
                                    .orElse(null);
                        }
                        String title = compTitle != null
                                ? "Баллы CTF: " + ptsLabel + " (" + compTitle + ")"
                                : "Баллы CTF: " + ptsLabel;
                        String link = saved.getCompetitionId() != null
                                ? "/participant/competitions/" + saved.getCompetitionId()
                                : "/participant/profile";
                        eventPublisher.publishEvent(NotificationEvent.forUser(
                                userId,
                                NotificationType.CTF_SCORE_UPDATED,
                                title,
                                saved.getReason(),
                                link
                        ));
                    });
        } catch (RuntimeException ignored) {
            // Notification failures must not disrupt score adjustments
        }
    }

    @Transactional(readOnly = true)
    public List<ScoreAdjustment> getAllAdjustments() {
        return scoreAdjustmentRepository.findAll(Sort.by(Sort.Direction.DESC, "createdAt"));
    }

    @Transactional(readOnly = true)
    public List<ScoreAdjustment> getAdjustmentsForCaller(User user) {
        if (isAdminOrInstructor(user)) {
            return getAllAdjustments();
        }
        UUID resolvedUserId = resolveUserId(user);
        if (resolvedUserId == null || studentRepository == null) {
            return Collections.emptyList();
        }
        return studentRepository.findByUserId(resolvedUserId)
                .map(s -> scoreAdjustmentRepository.findAllByStudentId(s.getId()).stream()
                        .sorted(Comparator.comparing(ScoreAdjustment::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder())))
                        .toList())
                .orElse(Collections.emptyList());
    }

    private boolean isAdminOrInstructor(User user) {
        if (user != null) {
            return user.getRole() == Role.ADMIN || user.getRole() == Role.INSTRUCTOR;
        }
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null) {
            return false;
        }
        if (auth.getPrincipal() instanceof User u) {
            return u.getRole() == Role.ADMIN || u.getRole() == Role.INSTRUCTOR;
        }
        return auth.getAuthorities().stream().anyMatch(a -> {
            String r = a.getAuthority();
            return "ROLE_ADMIN".equals(r) || "ADMIN".equals(r)
                    || "ROLE_INSTRUCTOR".equals(r) || "INSTRUCTOR".equals(r)
                    || "ROLE_TEACHER".equals(r) || "TEACHER".equals(r);
        });
    }

    private UUID resolveUserId(User user) {
        if (user != null && user.getId() != null) {
            return user.getId();
        }
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null) {
            if (auth.getPrincipal() instanceof User u) {
                return u.getId();
            }
            if (userRepository != null && auth.getName() != null) {
                return userRepository.findByUsername(auth.getName())
                        .or(() -> userRepository.findByEmail(auth.getName()))
                        .map(User::getId)
                        .orElse(null);
            }
        }
        return null;
    }
}
