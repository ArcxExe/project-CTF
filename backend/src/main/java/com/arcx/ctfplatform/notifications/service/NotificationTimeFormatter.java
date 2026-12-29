package com.arcx.ctfplatform.notifications.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;

@Component
public class NotificationTimeFormatter {

    private static final Locale RU_LOCALE = Locale.forLanguageTag("ru-RU");
    private static final DateTimeFormatter SHORT_DATE_TIME =
            DateTimeFormatter.ofPattern("d MMM, HH:mm", RU_LOCALE);
    private static final DateTimeFormatter TIME_ONLY =
            DateTimeFormatter.ofPattern("HH:mm", RU_LOCALE);

    private final ZoneId zoneId;

    public NotificationTimeFormatter(@Value("${app.notifications.timezone:}") String timezone) {
        this.zoneId = resolveZone(timezone);
    }

    public String format(Instant instant) {
        return formatWithZone(instant, zoneId);
    }

    public String formatRange(Instant startsAt, Instant endsAt) {
        if (startsAt == null) {
            return "";
        }
        ZoneId effectiveZone = zoneId != null ? zoneId : ZoneId.systemDefault();
        if (endsAt == null) {
            return SHORT_DATE_TIME.withZone(effectiveZone).format(startsAt);
        }
        if (startsAt.atZone(effectiveZone).toLocalDate().equals(endsAt.atZone(effectiveZone).toLocalDate())) {
            return SHORT_DATE_TIME.withZone(effectiveZone).format(startsAt)
                    + "–" + TIME_ONLY.withZone(effectiveZone).format(endsAt);
        }
        return SHORT_DATE_TIME.withZone(effectiveZone).format(startsAt)
                + " – " + SHORT_DATE_TIME.withZone(effectiveZone).format(endsAt);
    }

    public static String formatDefault(Instant instant) {
        return formatWithZone(instant, ZoneId.systemDefault());
    }

    private static String formatWithZone(Instant instant, ZoneId zone) {
        if (instant == null) {
            return "";
        }
        return SHORT_DATE_TIME.withZone(zone != null ? zone : ZoneId.systemDefault()).format(instant);
    }

    private static ZoneId resolveZone(String timezone) {
        if (timezone == null || timezone.isBlank()) {
            return ZoneId.systemDefault();
        }
        try {
            return ZoneId.of(timezone.trim());
        } catch (RuntimeException ignored) {
            return ZoneId.systemDefault();
        }
    }
}
