package com.arcx.ctfplatform.modifiers.controller;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.lottery.dto.StudentLotteryBalancesDto;
import com.arcx.ctfplatform.lottery.entity.LotteryStakeSource;
import com.arcx.ctfplatform.modifiers.dto.ApplyPromoTargetRequest;
import com.arcx.ctfplatform.modifiers.dto.ApplyPromoTargetResponse;
import com.arcx.ctfplatform.modifiers.dto.PromoCodeBatchRequest;
import com.arcx.ctfplatform.modifiers.dto.PromoCodeClaimDto;
import com.arcx.ctfplatform.modifiers.dto.PromoCodeCreateRequest;
import com.arcx.ctfplatform.modifiers.dto.PromoCodeResponse;
import com.arcx.ctfplatform.modifiers.dto.RedeemPromoCodeResponse;
import com.arcx.ctfplatform.modifiers.dto.StudentPromoStateDto;
import com.arcx.ctfplatform.modifiers.entity.PromoCode;
import com.arcx.ctfplatform.modifiers.entity.PromoCodeClaim;
import com.arcx.ctfplatform.modifiers.entity.PromoCodeClaimStatus;
import com.arcx.ctfplatform.modifiers.entity.PromoCodeStatus;
import com.arcx.ctfplatform.modifiers.entity.PromoModifierType;
import com.arcx.ctfplatform.modifiers.repository.PromoCodeClaimRepository;
import com.arcx.ctfplatform.modifiers.repository.PromoCodeRepository;
import com.arcx.ctfplatform.modifiers.service.PromoCodeService;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AdminPromoCodeControllerTest {

    @Mock
    private PromoCodeRepository promoCodeRepository;
    @Mock
    private PromoCodeClaimRepository promoCodeClaimRepository;
    @Mock
    private StudentRepository studentRepository;
    @Mock
    private AcademicGroupRepository academicGroupRepository;
    @Mock
    private UserRepository userRepository;
    @Mock
    private TimeProvider timeProvider;
    @Mock
    private PromoCodeService promoCodeService;

    private AdminPromoCodeController adminController;
    private PromoCodeController studentController;

    private Instant now;

    @BeforeEach
    void setUp() {
        adminController = new AdminPromoCodeController(
                promoCodeRepository,
                promoCodeClaimRepository,
                studentRepository,
                academicGroupRepository,
                userRepository,
                timeProvider
        );
        studentController = new PromoCodeController(promoCodeService);
        now = Instant.parse("2026-12-25T12:00:00Z");
        lenient().when(timeProvider.now()).thenReturn(now);
        lenient().when(promoCodeRepository.save(any(PromoCode.class))).thenAnswer(inv -> {
            PromoCode p = inv.getArgument(0);
            if (p.getId() == null) {
                p.setId(UUID.randomUUID());
            }
            return p;
        });
    }

    @Test
    @DisplayName("POST rejects legacy types, invalid value bounds, duplicate code, past/equal expiresAt, and accepts valid decimal ADD_LAB")
    void createPromoCodeValidation() {
        when(promoCodeRepository.findByCode(any())).thenReturn(Optional.empty());

        // Legacy types rejected
        for (PromoModifierType legacy : List.of(
                PromoModifierType.FIXED_ADD,
                PromoModifierType.FIXED_SUB,
                PromoModifierType.DOUBLE_COEFF,
                PromoModifierType.TEMP_MULTIPLIER
        )) {
            assertThatThrownBy(() -> adminController.createPromoCode(
                    new PromoCodeCreateRequest("OLD1", legacy, BigDecimal.TEN, 1, null)))
                    .isInstanceOf(IllegalArgumentException.class)
                    .hasMessage("Устаревший тип промокода недоступен для создания");
        }

        // Duplicate code rejected with Russian message
        when(promoCodeRepository.findByCode("DUPCODE")).thenReturn(Optional.of(
                PromoCode.builder().id(UUID.randomUUID()).code("DUPCODE").build()));
        assertThatThrownBy(() -> adminController.createPromoCode(
                new PromoCodeCreateRequest(" dupcode ", PromoModifierType.ADD_CTF, BigDecimal.TEN, 1, null)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Промокод с таким кодом уже существует");

        // EXAM_GRADE outside 2..5 or fractional
        assertThatThrownBy(() -> adminController.createPromoCode(
                new PromoCodeCreateRequest("EX1", PromoModifierType.EXAM_GRADE, BigDecimal.ONE, 1, null)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> adminController.createPromoCode(
                new PromoCodeCreateRequest("EX6", PromoModifierType.EXAM_GRADE, BigDecimal.valueOf(6), 1, null)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> adminController.createPromoCode(
                new PromoCodeCreateRequest("EX35", PromoModifierType.EXAM_GRADE, new BigDecimal("3.5"), 1, null)))
                .isInstanceOf(IllegalArgumentException.class);

        // ADD_CTF fractional or < 1
        assertThatThrownBy(() -> adminController.createPromoCode(
                new PromoCodeCreateRequest("CTF0", PromoModifierType.ADD_CTF, BigDecimal.ZERO, 1, null)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> adminController.createPromoCode(
                new PromoCodeCreateRequest("CTF15", PromoModifierType.ADD_CTF, new BigDecimal("1.5"), 1, null)))
                .isInstanceOf(IllegalArgumentException.class);

        // ADD_LAB > 143 or <= 0
        assertThatThrownBy(() -> adminController.createPromoCode(
                new PromoCodeCreateRequest("LAB0", PromoModifierType.ADD_LAB, BigDecimal.ZERO, 1, null)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> adminController.createPromoCode(
                new PromoCodeCreateRequest("LAB144", PromoModifierType.ADD_LAB, new BigDecimal("143.01"), 1, null)))
                .isInstanceOf(IllegalArgumentException.class);

        // ADD_KT > 100
        assertThatThrownBy(() -> adminController.createPromoCode(
                new PromoCodeCreateRequest("KT101", PromoModifierType.ADD_KT, new BigDecimal("100.5"), 1, null)))
                .isInstanceOf(IllegalArgumentException.class);

        // expiresAt <= now rejected
        assertThatThrownBy(() -> adminController.createPromoCode(
                new PromoCodeCreateRequest("EXP1", PromoModifierType.ADD_LAB, new BigDecimal("1.5"), 1, now)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Дата окончания действия должна быть в будущем");
        assertThatThrownBy(() -> adminController.createPromoCode(
                new PromoCodeCreateRequest("EXP2", PromoModifierType.ADD_LAB, new BigDecimal("1.5"), 1, now.minusSeconds(1))))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Дата окончания действия должна быть в будущем");

        // Valid decimal ADD_LAB with future expiresAt accepted
        Instant future = now.plusSeconds(3600);
        ResponseEntity<PromoCodeResponse> response = adminController.createPromoCode(
                new PromoCodeCreateRequest(" lab_ok ", PromoModifierType.ADD_LAB, new BigDecimal("1.5"), 3, future));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        PromoCodeResponse body = response.getBody();
        assertThat(body).isNotNull();
        assertThat(body.code()).isEqualTo("LAB_OK");
        assertThat(body.modifierType()).isEqualTo(PromoModifierType.ADD_LAB);
        assertThat(body.value()).isEqualByComparingTo("1.50");
        assertThat(body.maxUses()).isEqualTo(3);
        assertThat(body.usedCount()).isZero();
        assertThat(body.expiresAt()).isEqualTo(future);
        assertThat(body.status()).isEqualTo(PromoCodeStatus.ACTIVE);
        assertThat(body.recentClaims()).isEmpty();
    }

    @Test
    @DisplayName("GET /api/admin/promo-codes returns status, caps recentClaims at 3 DESC, resolves studentName fallback and groupName")
    void getAllPromoCodesReturnsStatusAndRecentClaims() {
        UUID groupId = UUID.randomUUID();
        AcademicGroup group = AcademicGroup.builder().id(groupId).name("ИБ-31").build();

        UUID u1 = UUID.randomUUID();
        UUID u2 = UUID.randomUUID();
        User user1 = User.builder().id(u1).username("ivanov").email("ivanov@example.com").build();
        User user2 = User.builder().id(u2).username("petrov_u").email("petrov@example.com").build();

        Student s1 = Student.builder()
                .id(UUID.randomUUID())
                .userId(u1)
                .firstName("Иван")
                .lastName("Иванов")
                .academicGroup(group)
                .build();
        Student s2 = Student.builder()
                .id(UUID.randomUUID())
                .userId(u2)
                .firstName("")
                .lastName("")
                .academicGroup(null)
                .build();

        PromoCode active = PromoCode.builder()
                .id(UUID.randomUUID())
                .code("ACTIVE5")
                .modifierType(PromoModifierType.ADD_CTF)
                .value(BigDecimal.valueOf(5))
                .maxUses(10)
                .usedCount(4)
                .expiresAt(now.plusSeconds(3600))
                .build();
        PromoCode expired = PromoCode.builder()
                .id(UUID.randomUUID())
                .code("EXPIRED1")
                .modifierType(PromoModifierType.ADD_LAB)
                .value(BigDecimal.ONE)
                .maxUses(5)
                .usedCount(0)
                .expiresAt(now.minusSeconds(10))
                .build();
        PromoCode exhausted = PromoCode.builder()
                .id(UUID.randomUUID())
                .code("EXHAUSTED1")
                .modifierType(PromoModifierType.EXAM_GRADE)
                .value(BigDecimal.valueOf(5))
                .maxUses(2)
                .usedCount(2)
                .expiresAt(now.minusSeconds(10))
                .build();

        PromoCodeClaim c1 = PromoCodeClaim.builder()
                .id(UUID.randomUUID()).promoCode(active).studentId(s1.getId())
                .claimedAt(now.minusSeconds(400)).status(PromoCodeClaimStatus.APPLIED).allocations(List.of()).build();
        PromoCodeClaim c2 = PromoCodeClaim.builder()
                .id(UUID.randomUUID()).promoCode(active).studentId(s1.getId())
                .claimedAt(now.minusSeconds(300)).status(PromoCodeClaimStatus.APPLIED).allocations(List.of()).build();
        PromoCodeClaim c3 = PromoCodeClaim.builder()
                .id(UUID.randomUUID()).promoCode(active).studentId(s2.getId())
                .claimedAt(now.minusSeconds(200)).status(PromoCodeClaimStatus.APPLIED).allocations(List.of()).build();
        PromoCodeClaim c4 = PromoCodeClaim.builder()
                .id(UUID.randomUUID()).promoCode(active).studentId(s1.getId())
                .claimedAt(now.minusSeconds(100)).status(PromoCodeClaimStatus.APPLIED).allocations(List.of()).build();

        when(studentRepository.findAll()).thenReturn(List.of(s1, s2));
        when(userRepository.findAll()).thenReturn(List.of(user1, user2));
        when(academicGroupRepository.findAll()).thenReturn(List.of(group));
        when(promoCodeRepository.findAll()).thenReturn(List.of(active, expired, exhausted));
        when(promoCodeClaimRepository.findAllWithPromoCodeOrderByClaimedAtDesc()).thenReturn(List.of(c4, c3, c2, c1));

        ResponseEntity<List<PromoCodeResponse>> resp = adminController.getAllPromoCodes();
        assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.OK);
        List<PromoCodeResponse> list = resp.getBody();
        assertThat(list).hasSize(3);

        PromoCodeResponse activeResp = list.get(0);
        assertThat(activeResp.status()).isEqualTo(PromoCodeStatus.ACTIVE);
        assertThat(activeResp.recentClaims()).hasSize(3);
        assertThat(activeResp.recentClaims())
                .extracting(PromoCodeClaimDto::id)
                .containsExactly(c4.getId(), c3.getId(), c2.getId());
        assertThat(activeResp.recentClaims().get(0).studentName()).isEqualTo("Иванов Иван");
        assertThat(activeResp.recentClaims().get(0).groupName()).isEqualTo("ИБ-31");
        assertThat(activeResp.recentClaims().get(1).studentName()).isEqualTo("petrov_u");
        assertThat(activeResp.recentClaims().get(1).groupName()).isNull();

        assertThat(list.get(1).status()).isEqualTo(PromoCodeStatus.EXPIRED);
        assertThat(list.get(2).status()).isEqualTo(PromoCodeStatus.EXHAUSTED);
    }

    @Test
    @DisplayName("GET /api/admin/promo-codes/{id}/claims returns all 5 claims DESC and 404 for unknown id")
    void getPromoCodeClaimsReturnsAllOr404() {
        UUID missingId = UUID.randomUUID();
        when(promoCodeRepository.findById(missingId)).thenReturn(Optional.empty());
        assertThat(adminController.getPromoCodeClaims(missingId).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);

        UUID promoId = UUID.randomUUID();
        PromoCode promo = PromoCode.builder()
                .id(promoId)
                .code("HIST5")
                .modifierType(PromoModifierType.ADD_CTF)
                .value(BigDecimal.TEN)
                .maxUses(10)
                .usedCount(5)
                .build();
        UUID groupId = UUID.randomUUID();
        AcademicGroup group = AcademicGroup.builder().id(groupId).name("КБ-12").build();
        UUID userId = UUID.randomUUID();
        User user = User.builder().id(userId).username("sidorov").build();
        Student student = Student.builder()
                .id(UUID.randomUUID())
                .userId(userId)
                .firstName("Пётр")
                .lastName("Сидоров")
                .academicGroup(group)
                .build();

        List<PromoCodeClaim> claims = List.of(
                PromoCodeClaim.builder().id(UUID.randomUUID()).promoCode(promo).studentId(student.getId())
                        .claimedAt(now.minusSeconds(10)).status(PromoCodeClaimStatus.APPLIED).allocations(List.of()).build(),
                PromoCodeClaim.builder().id(UUID.randomUUID()).promoCode(promo).studentId(student.getId())
                        .claimedAt(now.minusSeconds(20)).status(PromoCodeClaimStatus.APPLIED).allocations(List.of()).build(),
                PromoCodeClaim.builder().id(UUID.randomUUID()).promoCode(promo).studentId(student.getId())
                        .claimedAt(now.minusSeconds(30)).status(PromoCodeClaimStatus.APPLIED).allocations(List.of()).build(),
                PromoCodeClaim.builder().id(UUID.randomUUID()).promoCode(promo).studentId(student.getId())
                        .claimedAt(now.minusSeconds(40)).status(PromoCodeClaimStatus.APPLIED).allocations(List.of()).build(),
                PromoCodeClaim.builder().id(UUID.randomUUID()).promoCode(promo).studentId(student.getId())
                        .claimedAt(now.minusSeconds(50)).status(PromoCodeClaimStatus.APPLIED).allocations(List.of()).build()
        );

        when(promoCodeRepository.findById(promoId)).thenReturn(Optional.of(promo));
        when(promoCodeClaimRepository.findAllByPromoCodeIdOrderByClaimedAtDesc(promoId)).thenReturn(claims);
        when(studentRepository.findAll()).thenReturn(List.of(student));
        when(userRepository.findAll()).thenReturn(List.of(user));
        when(academicGroupRepository.findAll()).thenReturn(List.of(group));

        ResponseEntity<List<PromoCodeClaimDto>> resp = adminController.getPromoCodeClaims(promoId);
        assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(resp.getBody()).hasSize(5);
        assertThat(resp.getBody())
                .extracting(PromoCodeClaimDto::id)
                .containsExactlyElementsOf(claims.stream().map(PromoCodeClaim::getId).toList());
        assertThat(resp.getBody().get(0).studentName()).isEqualTo("Сидоров Пётр");
        assertThat(resp.getBody().get(0).groupName()).isEqualTo("КБ-12");
    }

    @Test
    @DisplayName("PromoCodeController delegates /my-state, /redeem, /claims/{claimId}/apply-target cleanly")
    void studentControllerDelegatesCleanly() {
        UUID userId = UUID.randomUUID();
        UUID claimId = UUID.randomUUID();
        User user = User.builder().id(userId).username("student1").build();
        StudentLotteryBalancesDto balances = new StudentLotteryBalancesDto(10, List.of(), List.of(), null);
        StudentPromoStateDto expectedState = new StudentPromoStateDto(balances, List.of(), List.of());
        RedeemPromoCodeResponse expectedRedeem = new RedeemPromoCodeResponse(true, "OK", 10, 0, null, balances);
        ApplyPromoTargetRequest applyReq = new ApplyPromoTargetRequest(1, LotteryStakeSource.LAB);
        ApplyPromoTargetResponse expectedApply = new ApplyPromoTargetResponse(null, balances);

        when(promoCodeService.getStudentState(userId)).thenReturn(expectedState);
        when(promoCodeService.redeemCode(userId, "CODE1")).thenReturn(expectedRedeem);
        when(promoCodeService.applyTarget(userId, claimId, applyReq)).thenReturn(expectedApply);

        assertThat(studentController.getMyState(user).getBody()).isEqualTo(expectedState);
        assertThat(studentController.redeemPromoCode(new PromoCodeController.ClaimRequest("CODE1"), user).getBody())
                .isEqualTo(expectedRedeem);
        assertThat(studentController.applyTarget(claimId, applyReq, user).getBody()).isEqualTo(expectedApply);

        verify(promoCodeService).getStudentState(userId);
        verify(promoCodeService).redeemCode(userId, "CODE1");
        verify(promoCodeService).applyTarget(userId, claimId, applyReq);
    }

    @Test
    @DisplayName("POST /api/admin/promo-codes/batch generates unique prefixed codes and validates bounds")
    void createPromoCodeBatchGeneratesUniqueCodesAndValidates() {
        when(promoCodeRepository.findByCode(any())).thenReturn(Optional.empty());
        when(promoCodeRepository.saveAll(any())).thenAnswer(inv -> {
            List<PromoCode> list = inv.getArgument(0);
            list.forEach(p -> {
                if (p.getId() == null) {
                    p.setId(UUID.randomUUID());
                }
            });
            return list;
        });

        assertThatThrownBy(() -> adminController.createPromoCodeBatch(
                new PromoCodeBatchRequest("CTF", 0, PromoModifierType.ADD_CTF, BigDecimal.TEN, 1, null)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> adminController.createPromoCodeBatch(
                new PromoCodeBatchRequest("CTF", 101, PromoModifierType.ADD_CTF, BigDecimal.TEN, 1, null)))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> adminController.createPromoCodeBatch(
                new PromoCodeBatchRequest("CTF", 5, PromoModifierType.FIXED_ADD, BigDecimal.TEN, 1, null)))
                .isInstanceOf(IllegalArgumentException.class);

        Instant future = now.plusSeconds(7200);
        ResponseEntity<List<PromoCodeResponse>> resp = adminController.createPromoCodeBatch(
                new PromoCodeBatchRequest("spring 26!", 5, PromoModifierType.ADD_CTF, BigDecimal.valueOf(25), 2, future));

        assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        List<PromoCodeResponse> body = resp.getBody();
        assertThat(body).hasSize(5);
        assertThat(body)
                .extracting(PromoCodeResponse::code)
                .doesNotHaveDuplicates()
                .allMatch(code -> code.startsWith("SPRING26-"));
        assertThat(body).allSatisfy(item -> {
            assertThat(item.modifierType()).isEqualTo(PromoModifierType.ADD_CTF);
            assertThat(item.value()).isEqualByComparingTo("25.00");
            assertThat(item.maxUses()).isEqualTo(2);
            assertThat(item.expiresAt()).isEqualTo(future);
            assertThat(item.status()).isEqualTo(PromoCodeStatus.ACTIVE);
        });
    }
}
