package com.arcx.ctfplatform.academic.util;

import java.time.LocalDate;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class AcademicYearUtil {

    private static final Pattern FORMAT = Pattern.compile("^(\\d{4})/(\\d{4})$");

    private AcademicYearUtil() {
    }

    /** Current academic year ("YYYY/YYYY"); the year starts on September 1st. */
    public static String current() {
        return current(LocalDate.now());
    }

    public static String current(LocalDate today) {
        int startYear = today.getMonthValue() >= 9 ? today.getYear() : today.getYear() - 1;
        return startYear + "/" + (startYear + 1);
    }

    /** Validates that the value looks like "YYYY/YYYY" with consecutive years. */
    public static boolean isValid(String value) {
        if (value == null) {
            return false;
        }
        Matcher m = FORMAT.matcher(value);
        return m.matches() && Integer.parseInt(m.group(2)) == Integer.parseInt(m.group(1)) + 1;
    }
}
