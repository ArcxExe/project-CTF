package com.arcx.ctfplatform.academic.model;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.hibernate.Hibernate;

/**
 * Resolved per-group curriculum defining lab count, per-lab max scores,
 * KT count, and per-KT default max scores.
 *
 * Backward-compatibility rule:
 *   legacy maxLabs == null or <= 0 with labConfigs == null => 8 labs (143.0 pts total)
 *   legacy ktCount == null or <= 0 with ktConfigs == null => 4 KTs (25.0 pts each)
 */
public record GroupCurriculum(
        int labsCount,
        int ktCount,
        List<GroupLabConfig> labConfigs,
        List<GroupKtConfig> ktConfigs,
        double maxLabScore,
        double defaultTotalKtMax
) {
    public static final int DEFAULT_LABS_COUNT = 8;
    public static final int MIN_LABS_COUNT = 1;
    public static final int MAX_LABS_COUNT = 20;

    public static final int DEFAULT_KT_COUNT = 4;
    public static final int MIN_KT_COUNT = 1;
    public static final int MAX_KT_COUNT = 12;

    public static final double DEFAULT_EXTRA_LAB_RAW = 10.0;
    public static final double DEFAULT_EXTRA_LAB_DEFENSE = 2.0;
    public static final double DEFAULT_KT_MAX_SCORE = 25.0;
    public static final double MAX_CONFIG_SCORE = 1000.0;

    public static final List<GroupLabConfig> DEFAULT_LAB_CONFIGS = List.of(
            new GroupLabConfig(1, 8.0, 2.0),
            new GroupLabConfig(2, 10.0, 2.0),
            new GroupLabConfig(3, 10.0, 2.0),
            new GroupLabConfig(4, 12.0, 3.0),
            new GroupLabConfig(5, 20.0, 4.0),
            new GroupLabConfig(6, 24.0, 4.0),
            new GroupLabConfig(7, 16.0, 4.0),
            new GroupLabConfig(8, 18.0, 4.0)
    );

    public static final List<GroupKtConfig> DEFAULT_KT_CONFIGS = List.of(
            new GroupKtConfig(1, DEFAULT_KT_MAX_SCORE),
            new GroupKtConfig(2, DEFAULT_KT_MAX_SCORE),
            new GroupKtConfig(3, DEFAULT_KT_MAX_SCORE),
            new GroupKtConfig(4, DEFAULT_KT_MAX_SCORE)
    );

    public static final GroupCurriculum DEFAULT = new GroupCurriculum(
            DEFAULT_LABS_COUNT,
            DEFAULT_KT_COUNT,
            DEFAULT_LAB_CONFIGS,
            DEFAULT_KT_CONFIGS,
            143.0,
            100.0
    );

    public record GroupLabConfig(int labNumber, double maxRawScore, double maxDefenseScore) {
        public double maxTotal() {
            return roundToTwo(Math.max(0.0, maxRawScore) + Math.max(0.0, maxDefenseScore));
        }
    }

    public record GroupKtConfig(int ktNumber, double maxScore) {
    }

    public GroupLabConfig labConfig(int labNumber) {
        for (GroupLabConfig cfg : labConfigs) {
            if (cfg.labNumber() == labNumber) {
                return cfg;
            }
        }
        throw new IllegalArgumentException(
                "Invalid lab number: " + labNumber + ". Expected 1 to " + labsCount + "."
        );
    }

    public boolean hasLab(int labNumber) {
        return labNumber >= 1 && labNumber <= labsCount;
    }

    public double ktMaxScore(int ktNumber) {
        for (GroupKtConfig cfg : ktConfigs) {
            if (cfg.ktNumber() == ktNumber) {
                return cfg.maxScore();
            }
        }
        return DEFAULT_KT_MAX_SCORE;
    }

    public boolean hasKt(int ktNumber) {
        return ktNumber >= 1 && ktNumber <= ktCount;
    }

    public static GroupLabConfig defaultLabConfig(int labNumber) {
        if (labNumber >= 1 && labNumber <= DEFAULT_LAB_CONFIGS.size()) {
            return DEFAULT_LAB_CONFIGS.get(labNumber - 1);
        }
        return new GroupLabConfig(labNumber, DEFAULT_EXTRA_LAB_RAW, DEFAULT_EXTRA_LAB_DEFENSE);
    }

    public static List<GroupLabConfig> buildDefaultLabConfigs(int count) {
        int safeCount = clampLabsCount(count);
        List<GroupLabConfig> list = new ArrayList<>(safeCount);
        for (int i = 1; i <= safeCount; i++) {
            list.add(defaultLabConfig(i));
        }
        return Collections.unmodifiableList(list);
    }

    public static List<GroupKtConfig> buildDefaultKtConfigs(int count) {
        int safeCount = clampKtCount(count);
        List<GroupKtConfig> list = new ArrayList<>(safeCount);
        for (int i = 1; i <= safeCount; i++) {
            list.add(new GroupKtConfig(i, DEFAULT_KT_MAX_SCORE));
        }
        return Collections.unmodifiableList(list);
    }

    public static GroupCurriculum resolve(AcademicGroup group) {
        if (group == null) {
            return DEFAULT;
        }
        return resolve(group.getMaxLabs(), group.getKtCount(), group.getLabConfigs(), group.getKtConfigs());
    }

    public static GroupCurriculum resolve(
            Integer maxLabs,
            Integer ktCount,
            List<GroupLabConfig> rawLabConfigs,
            List<GroupKtConfig> rawKtConfigs
    ) {
        List<GroupLabConfig> resolvedLabs;
        if (rawLabConfigs != null && !rawLabConfigs.isEmpty()) {
            Map<Integer, GroupLabConfig> byNum = new LinkedHashMap<>();
            List<GroupLabConfig> sorted = rawLabConfigs.stream()
                    .filter(c -> c != null && c.labNumber() >= MIN_LABS_COUNT && c.labNumber() <= MAX_LABS_COUNT)
                    .sorted(Comparator.comparingInt(GroupLabConfig::labNumber))
                    .toList();
            for (GroupLabConfig cfg : sorted) {
                double raw = sanitizeNonNegative(cfg.maxRawScore());
                double def = sanitizeNonNegative(cfg.maxDefenseScore());
                if (raw + def <= 0.0) {
                    GroupLabConfig fallback = defaultLabConfig(cfg.labNumber());
                    raw = fallback.maxRawScore();
                    def = fallback.maxDefenseScore();
                }
                byNum.put(cfg.labNumber(), new GroupLabConfig(cfg.labNumber(), roundToTwo(raw), roundToTwo(def)));
            }
            int targetLabsCount = byNum.isEmpty() ? DEFAULT_LABS_COUNT : Math.min(MAX_LABS_COUNT, byNum.size());
            if (!byNum.isEmpty()) {
                int maxIdx = Collections.max(byNum.keySet());
                targetLabsCount = Math.max(targetLabsCount, maxIdx);
            }
            resolvedLabs = new ArrayList<>(targetLabsCount);
            for (int i = 1; i <= targetLabsCount; i++) {
                resolvedLabs.add(byNum.getOrDefault(i, defaultLabConfig(i)));
            }
        } else {
            int count = (maxLabs != null && maxLabs >= MIN_LABS_COUNT && maxLabs <= MAX_LABS_COUNT)
                    ? maxLabs
                    : DEFAULT_LABS_COUNT;
            resolvedLabs = new ArrayList<>(buildDefaultLabConfigs(count));
        }

        List<GroupKtConfig> resolvedKts;
        if (rawKtConfigs != null && !rawKtConfigs.isEmpty()) {
            Map<Integer, GroupKtConfig> byNum = new LinkedHashMap<>();
            List<GroupKtConfig> sorted = rawKtConfigs.stream()
                    .filter(c -> c != null && c.ktNumber() >= MIN_KT_COUNT && c.ktNumber() <= MAX_KT_COUNT)
                    .sorted(Comparator.comparingInt(GroupKtConfig::ktNumber))
                    .toList();
            for (GroupKtConfig cfg : sorted) {
                double maxScore = cfg.maxScore();
                if (!Double.isFinite(maxScore) || maxScore <= 0.0) {
                    maxScore = DEFAULT_KT_MAX_SCORE;
                }
                byNum.put(cfg.ktNumber(), new GroupKtConfig(cfg.ktNumber(), roundToTwo(Math.min(maxScore, MAX_CONFIG_SCORE))));
            }
            int targetKtCount = byNum.isEmpty() ? DEFAULT_KT_COUNT : Math.min(MAX_KT_COUNT, byNum.size());
            if (!byNum.isEmpty()) {
                targetKtCount = Math.max(targetKtCount, Collections.max(byNum.keySet()));
            }
            resolvedKts = new ArrayList<>(targetKtCount);
            for (int i = 1; i <= targetKtCount; i++) {
                resolvedKts.add(byNum.getOrDefault(i, new GroupKtConfig(i, DEFAULT_KT_MAX_SCORE)));
            }
        } else {
            int count = clampKtCount(ktCount != null ? ktCount : DEFAULT_KT_COUNT);
            resolvedKts = new ArrayList<>(buildDefaultKtConfigs(count));
        }

        double maxLabScore = roundToTwo(resolvedLabs.stream().mapToDouble(GroupLabConfig::maxTotal).sum());
        double defaultTotalKtMax = roundToTwo(resolvedKts.stream().mapToDouble(GroupKtConfig::maxScore).sum());
        return new GroupCurriculum(
                resolvedLabs.size(),
                resolvedKts.size(),
                Collections.unmodifiableList(resolvedLabs),
                Collections.unmodifiableList(resolvedKts),
                maxLabScore,
                defaultTotalKtMax
        );
    }

    public static GroupCurriculum resolveForStudent(Student student, Map<UUID, AcademicGroup> groupMap) {
        if (student == null) {
            return DEFAULT;
        }
        AcademicGroup group = null;
        UUID groupId = student.getGroupId();
        if (groupId != null && groupMap != null) {
            group = groupMap.get(groupId);
        }
        if (group == null && student.getAcademicGroup() != null && Hibernate.isInitialized(student.getAcademicGroup())) {
            group = student.getAcademicGroup();
        }
        return resolve(group);
    }

    public static int clampLabsCount(int count) {
        if (count < MIN_LABS_COUNT || count > MAX_LABS_COUNT) {
            return DEFAULT_LABS_COUNT;
        }
        return count;
    }

    public static int clampKtCount(int count) {
        if (count < MIN_KT_COUNT || count > MAX_KT_COUNT) {
            return DEFAULT_KT_COUNT;
        }
        return count;
    }

    private static double sanitizeNonNegative(double val) {
        if (!Double.isFinite(val) || val < 0.0) {
            return 0.0;
        }
        return Math.min(val, MAX_CONFIG_SCORE);
    }

    private static double roundToTwo(double val) {
        if (!Double.isFinite(val)) {
            return 0.0;
        }
        return BigDecimal.valueOf(val).setScale(2, RoundingMode.HALF_UP).doubleValue();
    }
}
