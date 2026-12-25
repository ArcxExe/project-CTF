package com.arcx.ctfplatform.modifiers.controller;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.modifiers.dto.PromoCodeClaimDto;
import com.arcx.ctfplatform.modifiers.dto.PromoCodeCreateRequest;
import com.arcx.ctfplatform.modifiers.dto.PromoCodeResponse;
import com.arcx.ctfplatform.modifiers.entity.PromoCode;
import com.arcx.ctfplatform.modifiers.entity.PromoCodeClaim;
import com.arcx.ctfplatform.modifiers.entity.PromoModifierType;
import com.arcx.ctfplatform.modifiers.repository.PromoCodeClaimRepository;
import com.arcx.ctfplatform.modifiers.repository.PromoCodeRepository;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.repository.UserRepository;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/admin/promo-codes")
@PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
@RequiredArgsConstructor
public class AdminPromoCodeController {

    private static final int RECENT_CLAIMS_LIMIT = 3;
    private static final BigDecimal MAX_CTF_VALUE = BigDecimal.valueOf(10000);
    private static final BigDecimal MAX_LAB_VALUE = BigDecimal.valueOf(143);
    private static final BigDecimal MAX_KT_VALUE = BigDecimal.valueOf(100);
    private static final BigDecimal MIN_EXAM_GRADE = BigDecimal.valueOf(2);
    private static final BigDecimal MAX_EXAM_GRADE = BigDecimal.valueOf(5);

    private final PromoCodeRepository promoCodeRepository;
    private final PromoCodeClaimRepository promoCodeClaimRepository;
    private final StudentRepository studentRepository;
    private final AcademicGroupRepository academicGroupRepository;
    private final UserRepository userRepository;
    private final TimeProvider timeProvider;

    @GetMapping
    public ResponseEntity<List<PromoCodeResponse>> getAllPromoCodes() {
        Instant now = timeProvider.now();
        ClaimLookup lookup = buildClaimLookup();

        List<PromoCodeClaim> allClaims = promoCodeClaimRepository.findAllWithPromoCodeOrderByClaimedAtDesc();
        Map<UUID, List<PromoCodeClaim>> claimsByPromoCode = allClaims.stream()
                .filter(c -> c.getPromoCode() != null && c.getPromoCode().getId() != null)
                .collect(Collectors.groupingBy(c -> c.getPromoCode().getId()));

        List<PromoCodeResponse> responseList = promoCodeRepository.findAll().stream()
                .map(promo -> {
                    List<PromoCodeClaim> claims = claimsByPromoCode.getOrDefault(promo.getId(), List.of()).stream()
                            .sorted(Comparator.comparing(PromoCodeClaim::getClaimedAt,
                                    Comparator.nullsLast(Comparator.reverseOrder())))
                            .toList();

                    Optional<PromoCodeClaim> latestClaimOpt = claims.stream().findFirst();

                    List<PromoCodeClaimDto> recentClaims = claims.stream()
                            .limit(RECENT_CLAIMS_LIMIT)
                            .map(c -> toClaimDto(c, lookup))
                            .toList();

                    String usedByStudentName = recentClaims.stream()
                            .map(PromoCodeClaimDto::studentName)
                            .collect(Collectors.joining(", "));
                    if (usedByStudentName.isEmpty()) {
                        usedByStudentName = null;
                    }

                    boolean isUsed = promo.getUsedCount() > 0;
                    UUID usedByStudentId = latestClaimOpt.map(PromoCodeClaim::getStudentId).orElse(null);
                    Instant usedAt = latestClaimOpt.map(PromoCodeClaim::getClaimedAt).orElse(null);

                    return new PromoCodeResponse(
                            promo.getId(),
                            promo.getCode(),
                            promo.getModifierType(),
                            promo.getValue(),
                            isUsed,
                            usedByStudentId,
                            usedByStudentName,
                            usedAt,
                            promo.getMaxUses(),
                            promo.getUsedCount(),
                            promo.getExpiresAt(),
                            promo.resolveStatus(now),
                            recentClaims
                    );
                })
                .collect(Collectors.toList());
        return ResponseEntity.ok(responseList);
    }

    @GetMapping("/{id}/claims")
    public ResponseEntity<List<PromoCodeClaimDto>> getPromoCodeClaims(@PathVariable UUID id) {
        if (promoCodeRepository.findById(id).isEmpty()) {
            return ResponseEntity.notFound().build();
        }
        ClaimLookup lookup = buildClaimLookup();
        List<PromoCodeClaimDto> claims = promoCodeClaimRepository.findAllByPromoCodeIdOrderByClaimedAtDesc(id).stream()
                .sorted(Comparator.comparing(PromoCodeClaim::getClaimedAt,
                        Comparator.nullsLast(Comparator.reverseOrder())))
                .map(c -> toClaimDto(c, lookup))
                .toList();
        return ResponseEntity.ok(claims);
    }

    @PostMapping
    public ResponseEntity<PromoCodeResponse> createPromoCode(@Valid @RequestBody PromoCodeCreateRequest request) {
        String normalizedCode = request.code().trim().toUpperCase(Locale.ROOT);
        if (promoCodeRepository.findByCode(normalizedCode).isPresent()) {
            throw new IllegalArgumentException("Промокод с таким кодом уже существует");
        }

        PromoModifierType type = request.modifierType();
        if (type == null || type.isLegacy()) {
            throw new IllegalArgumentException("Устаревший тип промокода недоступен для создания");
        }

        BigDecimal value = validateAndNormalizeValue(type, request.value());

        int maxUses = request.maxUses() != null ? request.maxUses() : 1;
        if (maxUses < 1) {
            throw new IllegalArgumentException("Лимит использований должен быть не меньше 1");
        }

        Instant now = timeProvider.now();
        Instant expiresAt = request.expiresAt();
        if (expiresAt != null && !expiresAt.isAfter(now)) {
            throw new IllegalArgumentException("Дата окончания действия должна быть в будущем");
        }

        PromoCode promo = PromoCode.builder()
                .code(normalizedCode)
                .modifierType(type)
                .value(value)
                .maxUses(maxUses)
                .usedCount(0)
                .expiresAt(expiresAt)
                .build();

        PromoCode saved = promoCodeRepository.save(promo);
        PromoCodeResponse response = new PromoCodeResponse(
                saved.getId(),
                saved.getCode(),
                saved.getModifierType(),
                saved.getValue(),
                false,
                null,
                null,
                null,
                saved.getMaxUses(),
                saved.getUsedCount(),
                saved.getExpiresAt(),
                saved.resolveStatus(now),
                List.of()
        );
        return ResponseEntity.ok(response);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deletePromoCode(@PathVariable UUID id) {
        if (!promoCodeRepository.existsById(id)) {
            return ResponseEntity.notFound().build();
        }
        promoCodeRepository.deleteById(id);
        return ResponseEntity.noContent().build();
    }

    private BigDecimal validateAndNormalizeValue(PromoModifierType type, BigDecimal rawValue) {
        if (rawValue == null || rawValue.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Значение промокода должно быть больше 0");
        }
        BigDecimal stripped = rawValue.stripTrailingZeros();
        int effectiveScale = Math.max(0, stripped.scale());

        switch (type) {
            case EXAM_GRADE -> {
                if (effectiveScale > 0
                        || rawValue.compareTo(MIN_EXAM_GRADE) < 0
                        || rawValue.compareTo(MAX_EXAM_GRADE) > 0) {
                    throw new IllegalArgumentException("Оценка за экзамен должна быть целым числом от 2 до 5");
                }
            }
            case ADD_CTF, SUB_CTF -> {
                if (effectiveScale > 0
                        || rawValue.compareTo(BigDecimal.ONE) < 0
                        || rawValue.compareTo(MAX_CTF_VALUE) > 0) {
                    throw new IllegalArgumentException("Количество баллов CTF должно быть целым числом от 1 до 10000");
                }
            }
            case ADD_LAB, SUB_LAB -> {
                if (effectiveScale > 2 || rawValue.compareTo(MAX_LAB_VALUE) > 0) {
                    throw new IllegalArgumentException("Количество баллов ЛР должно быть больше 0 и не превышать 143 (до 2 знаков после запятой)");
                }
            }
            case ADD_KT, SUB_KT -> {
                if (effectiveScale > 2 || rawValue.compareTo(MAX_KT_VALUE) > 0) {
                    throw new IllegalArgumentException("Количество баллов КТ должно быть больше 0 и не превышать 100 (до 2 знаков после запятой)");
                }
            }
            default -> throw new IllegalArgumentException("Устаревший тип промокода недоступен для создания");
        }

        return rawValue.setScale(2, RoundingMode.UNNECESSARY);
    }

    private record ClaimLookup(
            Map<UUID, Student> studentById,
            Map<UUID, String> userIdToUsername,
            Map<UUID, String> groupIdToName
    ) {}

    private ClaimLookup buildClaimLookup() {
        List<Student> students = studentRepository.findAll();
        List<User> users = userRepository.findAll();
        List<AcademicGroup> groups = academicGroupRepository.findAll();

        Map<UUID, String> userIdToUsername = users.stream()
                .collect(Collectors.toMap(
                        User::getId,
                        u -> u.getUsername() != null && !u.getUsername().isBlank() ? u.getUsername() : u.getEmail(),
                        (u1, u2) -> u1
                ));
        Map<UUID, String> groupIdToName = groups.stream()
                .collect(Collectors.toMap(AcademicGroup::getId, AcademicGroup::getName, (g1, g2) -> g1));
        Map<UUID, Student> studentById = students.stream()
                .collect(Collectors.toMap(Student::getId, s -> s, (s1, s2) -> s1));

        return new ClaimLookup(studentById, userIdToUsername, groupIdToName);
    }

    private PromoCodeClaimDto toClaimDto(PromoCodeClaim claim, ClaimLookup lookup) {
        PromoCode promo = claim.getPromoCode();
        Student student = lookup.studentById().get(claim.getStudentId());

        String studentName = "Unknown";
        String groupName = null;
        if (student != null) {
            boolean hasExplicitName = (student.getLastName() != null && !student.getLastName().isBlank())
                    || (student.getFirstName() != null && !student.getFirstName().isBlank())
                    || (student.getMiddleName() != null && !student.getMiddleName().isBlank());
            if (hasExplicitName) {
                studentName = student.getFullName();
            } else if (student.getUserId() != null) {
                studentName = lookup.userIdToUsername().getOrDefault(student.getUserId(), "Unknown");
            }
            UUID groupId = student.getGroupId();
            if (groupId != null) {
                groupName = lookup.groupIdToName().get(groupId);
            }
        }

        return new PromoCodeClaimDto(
                claim.getId(),
                promo != null ? promo.getId() : null,
                promo != null ? promo.getCode() : null,
                promo != null ? promo.getModifierType() : null,
                promo != null ? promo.getValue() : null,
                claim.getStudentId(),
                studentName,
                groupName,
                claim.getClaimedAt(),
                claim.getAppliedAt(),
                claim.getStatus(),
                claim.getRemainingValue(),
                claim.getAppliedDelta(),
                claim.getPreviousValue(),
                claim.getNewValue(),
                claim.getAllocations() != null ? List.copyOf(claim.getAllocations()) : List.of()
        );
    }
}
