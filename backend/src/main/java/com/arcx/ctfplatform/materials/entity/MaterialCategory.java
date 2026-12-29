package com.arcx.ctfplatform.materials.entity;

import java.util.Locale;

public final class MaterialCategory {
    public static final String COURSE_OVERVIEW = "COURSE_OVERVIEW";
    public static final String LECTURE = "LECTURE";
    public static final String LAB = "LAB";
    public static final String OTHER = "OTHER";
    public static final int MAX_LENGTH = 100;

    private MaterialCategory() {
    }

    public static String normalize(String raw) {
        if (raw == null || raw.isBlank()) {
            return OTHER;
        }
        String trimmed = raw.trim();
        if (trimmed.length() > MAX_LENGTH) {
            throw new IllegalArgumentException("Category must not exceed " + MAX_LENGTH + " characters");
        }
        return switch (trimmed.toUpperCase(Locale.ROOT)) {
            case COURSE_OVERVIEW -> COURSE_OVERVIEW;
            case LECTURE -> LECTURE;
            case LAB -> LAB;
            case OTHER -> OTHER;
            default -> trimmed;
        };
    }

    public static String displayLabel(String category) {
        if (category == null || category.isBlank()) {
            return "Другое";
        }
        return switch (category.trim().toUpperCase(Locale.ROOT)) {
            case COURSE_OVERVIEW -> "Обзор курса";
            case LECTURE -> "Лекция";
            case LAB -> "Лабораторная работа";
            case OTHER -> "Другое";
            default -> category.trim();
        };
    }
}
