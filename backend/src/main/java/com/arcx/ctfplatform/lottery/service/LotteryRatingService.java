package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.lottery.dto.LotteryRatingGameFilter;
import com.arcx.ctfplatform.lottery.dto.LotteryRatingResponseDto;
import com.arcx.ctfplatform.lottery.dto.LotteryRatingRowDto;
import com.arcx.ctfplatform.lottery.entity.BlackjackRound;
import com.arcx.ctfplatform.lottery.entity.LotteryAllocation;
import com.arcx.ctfplatform.lottery.entity.LotteryRewardType;
import com.arcx.ctfplatform.lottery.entity.LotterySpin;
import com.arcx.ctfplatform.lottery.entity.LotteryStakeSource;
import com.arcx.ctfplatform.lottery.repository.BlackjackRoundRepository;
import com.arcx.ctfplatform.lottery.repository.CrashRoundRepository;
import com.arcx.ctfplatform.lottery.repository.SlotRoundRepository;
import com.arcx.ctfplatform.lottery.repository.LotterySpinRepository;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class LotteryRatingService {

    private final LotterySpinRepository spinRepository;
    private final BlackjackRoundRepository blackjackRoundRepository;
    private final CrashRoundRepository crashRoundRepository;
    private final SlotRoundRepository slotRoundRepository;
    private final StudentRepository studentRepository;
    private final AcademicGroupRepository academicGroupRepository;
    private final UserRepository userRepository;

    public LotteryRatingResponseDto getRating(LotteryRatingGameFilter game, Authentication auth) {
        LotteryRatingGameFilter effectiveGame = game != null ? game : LotteryRatingGameFilter.ALL;
        UUID currentStudentId = resolveCurrentStudentId(auth);

        Map<UUID, StudentAccumulator> accMap = new HashMap<>();

        if (effectiveGame == LotteryRatingGameFilter.ALL || effectiveGame == LotteryRatingGameFilter.WHEEL) {
            List<LotterySpin> spins = spinRepository.findAll();
            if (spins != null) {
                for (LotterySpin spin : spins) {
                    if (spin == null || spin.getStudentId() == null) {
                        continue;
                    }
                    accMap.computeIfAbsent(spin.getStudentId(), id -> new StudentAccumulator())
                            .addSpin(spin);
                }
            }
        }

        if (effectiveGame == LotteryRatingGameFilter.ALL || effectiveGame == LotteryRatingGameFilter.BLACKJACK) {
            List<BlackjackRound> rounds = blackjackRoundRepository.findAllByFinishedAtIsNotNull();
            if (rounds != null) {
                for (BlackjackRound round : rounds) {
                    if (round == null || round.getStudentId() == null || round.getFinishedAt() == null) {
                        continue;
                    }
                    var acc = accMap.computeIfAbsent(round.getStudentId(), id -> new StudentAccumulator());
                    acc.blackjackRoundsCount++;
                    acc.addRound(round.getStakeSource(), round.getDelta(), round.getTransfers());
                }
            }
        }

        if (effectiveGame == LotteryRatingGameFilter.ALL || effectiveGame == LotteryRatingGameFilter.CRASH) {
            for (var flight : crashRoundRepository.findAllByFinishedAtIsNotNull()) {
                var acc = accMap.computeIfAbsent(flight.studentId(), id -> new StudentAccumulator());
                acc.crashRoundsCount++;
                acc.addRound(flight.stakeSource(), flight.delta(), flight.transfers());
            }
        }

        if (effectiveGame == LotteryRatingGameFilter.ALL || effectiveGame == LotteryRatingGameFilter.SLOTS) {
            for (var spin : slotRoundRepository.findAllByFinishedAtIsNotNull()) {
                var acc = accMap.computeIfAbsent(spin.studentId(), id -> new StudentAccumulator());
                acc.slotRoundsCount++;
                acc.addRound(spin.stakeSource(), spin.delta(), spin.transfers());
            }
        }

        if (accMap.isEmpty()) {
            return new LotteryRatingResponseDto(effectiveGame, currentStudentId, List.of());
        }

        Set<UUID> studentIds = accMap.keySet();
        Map<UUID, Student> studentMap = studentRepository.findAllById(studentIds).stream()
                .filter(Objects::nonNull)
                .collect(Collectors.toMap(Student::getId, s -> s, (a, b) -> a));

        Set<UUID> groupIds = studentMap.values().stream()
                .map(Student::getGroupId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        Map<UUID, String> groupNames = new HashMap<>();
        if (!groupIds.isEmpty()) {
            academicGroupRepository.findAllById(groupIds)
                    .forEach(g -> groupNames.put(g.getId(), g.getName()));
        }

        List<LotteryRatingRowDto> rows = accMap.entrySet().stream()
                .filter(e -> e.getValue().gamesCount() > 0)
                .map(e -> {
                    UUID studentId = e.getKey();
                    StudentAccumulator acc = e.getValue();
                    Student st = studentMap.get(studentId);
                    String studentName = st != null ? st.getFullName() : "Студент";
                    String groupName = st != null && st.getGroupId() != null
                            ? groupNames.getOrDefault(st.getGroupId(), "Без группы")
                            : "Без группы";
                    return acc.toDto(studentId, studentName, groupName);
                })
                .sorted(Comparator
                        .comparingInt(LotteryRatingRowDto::gamesCount).reversed()
                        .thenComparing(Comparator.comparingDouble(
                                (LotteryRatingRowDto r) -> r.lostLab() + r.lostCtf() + r.lostKt()).reversed())
                        .thenComparing(Comparator.comparingDouble(
                                (LotteryRatingRowDto r) -> r.wonLab() + r.wonCtf() + r.wonKt()).reversed())
                        .thenComparing(LotteryRatingRowDto::studentName, String.CASE_INSENSITIVE_ORDER))
                .toList();

        return new LotteryRatingResponseDto(effectiveGame, currentStudentId, rows);
    }

    private UUID resolveCurrentStudentId(Authentication auth) {
        if (auth == null || !auth.isAuthenticated()) {
            return null;
        }
        UUID userId = null;
        if (auth.getPrincipal() instanceof User u && u.getId() != null) {
            userId = u.getId();
        } else {
            String name = auth.getName();
            if (name != null && !name.isBlank()) {
                String normalized = name.trim();
                Optional<User> userOpt = normalized.contains("@")
                        ? userRepository.findByEmail(normalized).or(() -> userRepository.findByUsername(normalized))
                        : userRepository.findByUsername(normalized).or(() -> userRepository.findByEmail(normalized));
                userId = userOpt.map(User::getId).orElse(null);
            }
        }
        if (userId == null) {
            return null;
        }
        return studentRepository.findByUserId(userId).map(Student::getId).orElse(null);
    }

    private static final class StudentAccumulator {
        private int wheelSpinsCount = 0;
        private int blackjackRoundsCount = 0;
        private int crashRoundsCount = 0;
        private int slotRoundsCount = 0;
        private BigDecimal wonLab = BigDecimal.ZERO;
        private BigDecimal wonCtf = BigDecimal.ZERO;
        private BigDecimal wonKt = BigDecimal.ZERO;
        private BigDecimal lostLab = BigDecimal.ZERO;
        private BigDecimal lostCtf = BigDecimal.ZERO;
        private BigDecimal lostKt = BigDecimal.ZERO;
        private int examGradesWon = 0;
        private final Map<Integer, Integer> examGradeCounts = new HashMap<>();

        void addSpin(LotterySpin spin) {
            wheelSpinsCount++;

            if (spin.getStakeSource() != null && spin.getStakeAmount() != null && spin.getStakeAmount().signum() > 0) {
                addLost(spin.getStakeSource(), spin.getStakeAmount());
            }

            LotteryRewardType type = spin.getRewardType();
            if (type == null) {
                return;
            }

            if (type == LotteryRewardType.EXAM_GRADE) {
                examGradesWon++;
                BigDecimal gradeSource = spin.getNewValue() != null ? spin.getNewValue() : spin.getRewardValue();
                if (gradeSource != null) {
                    int grade = gradeSource.intValue();
                    if (grade > 0) {
                        examGradeCounts.merge(grade, 1, Integer::sum);
                    }
                }
                return;
            }

            List<LotteryAllocation> allocs = spin.getAllocations();
            if (allocs != null && !allocs.isEmpty()) {
                for (LotteryAllocation a : allocs) {
                    if (a == null || Math.abs(a.delta()) <= 1e-9) {
                        continue;
                    }
                    LotteryStakeSource src = a.source() != null ? a.source() : nativeSourceFor(type);
                    if (src == null) {
                        continue;
                    }
                    if (a.delta() > 0) {
                        addWon(src, BigDecimal.valueOf(a.delta()));
                    } else {
                        addLost(src, BigDecimal.valueOf(Math.abs(a.delta())));
                    }
                }
                return;
            }

            BigDecimal delta = spin.getAppliedDelta();
            if (delta == null || delta.signum() == 0) {
                return;
            }

            if (type == LotteryRewardType.ADD_LAB && delta.signum() > 0) {
                wonLab = wonLab.add(delta);
            } else if (type == LotteryRewardType.ADD_CTF && delta.signum() > 0) {
                wonCtf = wonCtf.add(delta);
            } else if (type == LotteryRewardType.ADD_KT && delta.signum() > 0) {
                wonKt = wonKt.add(delta);
            } else if (type == LotteryRewardType.SUB_LAB && delta.signum() < 0) {
                lostLab = lostLab.add(delta.abs());
            } else if (type == LotteryRewardType.SUB_CTF && delta.signum() < 0) {
                lostCtf = lostCtf.add(delta.abs());
            } else if (type == LotteryRewardType.SUB_KT && delta.signum() < 0) {
                lostKt = lostKt.add(delta.abs());
            }
        }

        private static LotteryStakeSource nativeSourceFor(LotteryRewardType type) {
            return switch (type) {
                case ADD_LAB, SUB_LAB -> LotteryStakeSource.LAB;
                case ADD_KT, SUB_KT -> LotteryStakeSource.KT;
                case ADD_CTF, SUB_CTF -> LotteryStakeSource.CTF;
                case EXAM_GRADE -> null;
            };
        }

        void addRound(LotteryStakeSource source, BigDecimal delta, List<LotteryAllocation> transfers) {
            if (delta == null) return;
            // The stored delta already includes transfers. Attribute each credit to its destination once.
            for (var transfer : transfers) {
                BigDecimal amount = BigDecimal.valueOf(transfer.delta());
                addWon(transfer.source(), amount);
                delta = delta.subtract(amount);
            }
            if (delta.signum() == 0 || source == null) {
                return;
            }
            if (delta.signum() > 0) {
                addWon(source, delta);
            } else {
                addLost(source, delta.abs());
            }
        }

        private void addWon(LotteryStakeSource source, BigDecimal amount) {
            switch (source) {
                case LAB -> wonLab = wonLab.add(amount);
                case CTF -> wonCtf = wonCtf.add(amount);
                case KT -> wonKt = wonKt.add(amount);
            }
        }

        private void addLost(LotteryStakeSource source, BigDecimal amount) {
            switch (source) {
                case LAB -> lostLab = lostLab.add(amount);
                case CTF -> lostCtf = lostCtf.add(amount);
                case KT -> lostKt = lostKt.add(amount);
            }
        }

        int gamesCount() {
            return wheelSpinsCount + blackjackRoundsCount + crashRoundsCount + slotRoundsCount;
        }

        LotteryRatingRowDto toDto(UUID studentId, String studentName, String groupName) {
            Map<Integer, Integer> sortedGrades = examGradeCounts.isEmpty()
                    ? Collections.emptyMap()
                    : examGradeCounts.entrySet().stream()
                            .sorted(Map.Entry.<Integer, Integer>comparingByKey().reversed())
                            .collect(Collectors.toMap(
                                    Map.Entry::getKey,
                                    Map.Entry::getValue,
                                    (a, b) -> a,
                                    LinkedHashMap::new
                            ));

            return new LotteryRatingRowDto(
                    studentId,
                    studentName,
                    groupName,
                    gamesCount(),
                    wheelSpinsCount,
                    blackjackRoundsCount,
                    crashRoundsCount,
                    slotRoundsCount,
                    round(wonLab),
                    round(wonCtf),
                    round(wonKt),
                    round(lostLab),
                    round(lostCtf),
                    round(lostKt),
                    examGradesWon,
                    sortedGrades
            );
        }

        private static double round(BigDecimal val) {
            return val.setScale(2, RoundingMode.HALF_UP).doubleValue();
        }
    }
}
