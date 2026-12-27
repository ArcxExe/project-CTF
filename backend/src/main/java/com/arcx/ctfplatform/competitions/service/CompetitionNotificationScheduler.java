package com.arcx.ctfplatform.competitions.service;

import com.arcx.ctfplatform.competitions.entity.Competition;
import com.arcx.ctfplatform.competitions.entity.CompetitionStatus;
import com.arcx.ctfplatform.competitions.repository.CompetitionRepository;
import com.arcx.ctfplatform.notifications.entity.NotificationType;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Slf4j
@Component
@RequiredArgsConstructor
public class CompetitionNotificationScheduler {

    private static final long REMINDER_WINDOW_SECONDS = 3600;
    private static final long OPEN_GRACE_WINDOW_SECONDS = 900;

    private final CompetitionRepository competitionRepository;
    private final CompetitionService competitionService;

    @Scheduled(fixedRate = 60_000)
    public void dispatchScheduledCompetitionNotifications() {
        try {
            processAt(Instant.now());
        } catch (Exception ex) {
            log.warn("Competition notification scheduler tick failed: {}", ex.getMessage());
        }
    }

    void processAt(Instant now) {
        List<Competition> active = competitionRepository.findAllByStatus(CompetitionStatus.ACTIVE);
        if (active == null || active.isEmpty()) {
            return;
        }
        for (Competition competition : active) {
            if (competition == null || competition.getId() == null) {
                continue;
            }
            processCompetition(competition, now);
        }
    }

    private void processCompetition(Competition competition, Instant now) {
        Instant start = competition.getStartDate();
        Instant end = competition.getEndDate();
        List<UUID> recipients = null;

        // 1. Reminder ~1 hour before start
        if (start != null && start.isAfter(now) && !start.isAfter(now.plusSeconds(REMINDER_WINDOW_SECONDS))) {
            if (competitionService.recordDispatchIfAbsent(
                    competition.getId(), NotificationType.COMPETITION_STARTING_SOON, start)) {
                recipients = competitionService.resolveCompetitionRecipients(competition);
                long minutesLeft = Duration.between(now, start).toMinutes();
                String title = minutesLeft >= 45
                        ? "Через 1 час старт CTF: " + competition.getTitle()
                        : "Скоро старт CTF: " + competition.getTitle();
                competitionService.publishCompetitionEvent(
                        competition,
                        recipients,
                        NotificationType.COMPETITION_STARTING_SOON,
                        title,
                        competitionService.formatCompetitionScheduleBody(start, end)
                );
            }
        }

        // 2. Actual opening at startDate
        if (start != null
                && !start.isAfter(now)
                && !start.isBefore(now.minusSeconds(OPEN_GRACE_WINDOW_SECONDS))
                && (end == null || end.isAfter(now))) {
            if (competitionService.recordDispatchIfAbsent(
                    competition.getId(), NotificationType.COMPETITION_OPENED, start)) {
                if (recipients == null) {
                    recipients = competitionService.resolveCompetitionRecipients(competition);
                }
                String body = end != null
                        ? "Окончание: " + competitionService.formatTime(end)
                                + (competition.getDescription() != null && !competition.getDescription().isBlank()
                                ? " · " + competition.getDescription().trim() : "")
                        : competition.getDescription();
                competitionService.publishCompetitionEvent(
                        competition,
                        recipients,
                        NotificationType.COMPETITION_OPENED,
                        "Открыто соревнование: " + competition.getTitle(),
                        body
                );
            }
        }

        // 3. Reminder ~1 hour before end
        if (end != null
                && end.isAfter(now)
                && !end.isAfter(now.plusSeconds(REMINDER_WINDOW_SECONDS))
                && (start == null || !start.isAfter(now))) {
            if (competitionService.recordDispatchIfAbsent(
                    competition.getId(), NotificationType.COMPETITION_ENDING_SOON, end)) {
                if (recipients == null) {
                    recipients = competitionService.resolveCompetitionRecipients(competition);
                }
                competitionService.publishCompetitionEvent(
                        competition,
                        recipients,
                        NotificationType.COMPETITION_ENDING_SOON,
                        "До окончания CTF остался 1 час: " + competition.getTitle(),
                        "Окончание: " + competitionService.formatTime(end)
                );
            }
        }
    }
}
