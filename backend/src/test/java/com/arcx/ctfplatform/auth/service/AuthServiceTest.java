package com.arcx.ctfplatform.auth.service;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.StudentBindingRequest;
import com.arcx.ctfplatform.academic.entity.StudentBindingRequestStatus;
import com.arcx.ctfplatform.academic.entity.StudentStatus;
import com.arcx.ctfplatform.academic.repository.StudentBindingRequestRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.auth.dto.AuthResponse;
import com.arcx.ctfplatform.auth.dto.LoginRequest;
import com.arcx.ctfplatform.auth.dto.RegisterRequest;
import com.arcx.ctfplatform.auth.entity.RefreshTokenRevokeReason;
import com.arcx.ctfplatform.common.security.JwtService;
import com.arcx.ctfplatform.users.dto.ChangePasswordRequest;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.entity.UserStatus;
import com.arcx.ctfplatform.users.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;

import java.lang.reflect.Method;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private StudentRepository studentRepository;

    @Mock
    private StudentBindingRequestRepository bindingRequestRepository;

    @Mock
    private PasswordEncoder passwordEncoder;

    @Mock
    private JwtService jwtService;

    private AuthService authService;

    @BeforeEach
    void setUp() {
        authService = new AuthService(
                userRepository,
                studentRepository,
                passwordEncoder,
                jwtService,
                null,
                false,
                bindingRequestRepository
        );
    }

    @Test
    void loginShouldAuthenticateByEmail() {
        User user = activeUser();
        LoginRequest request = new LoginRequest("student1@test.local", "password123");

        when(userRepository.findByEmail("student1@test.local")).thenReturn(Optional.of(user));
        stubLockedUserReload(user);
        when(passwordEncoder.matches("password123", user.getPasswordHash())).thenReturn(true);
        when(studentRepository.findByUserId(user.getId())).thenReturn(Optional.empty());
        when(jwtService.generateAccessToken(user)).thenReturn("token-by-email");
        when(jwtService.getAccessTokenTtl()).thenReturn(3_600_000L);

        AuthResponse response = authService.login(request);

        assertThat(response.accessToken()).isEqualTo("token-by-email");
        verify(userRepository, never()).findByUsername("student1@test.local");
    }

    @Test
    void loginShouldAuthenticateByUsernameWhenEmailNotFound() {
        User user = activeUser();
        LoginRequest request = new LoginRequest("student1", "password123");

        when(userRepository.findByEmail("student1")).thenReturn(Optional.empty());
        when(userRepository.findByUsername("student1")).thenReturn(Optional.of(user));
        stubLockedUserReload(user);
        when(passwordEncoder.matches("password123", user.getPasswordHash())).thenReturn(true);
        when(studentRepository.findByUserId(user.getId())).thenReturn(Optional.empty());
        when(jwtService.generateAccessToken(user)).thenReturn("token-by-username");
        when(jwtService.getAccessTokenTtl()).thenReturn(3_600_000L);

        AuthResponse response = authService.login(request);

        assertThat(response.accessToken()).isEqualTo("token-by-username");
        InOrder inOrder = inOrder(userRepository);
        inOrder.verify(userRepository).findByEmail("student1");
        inOrder.verify(userRepository).findByUsername("student1");
    }

    @Test
    void loginShouldRejectDeletedDemoStudentByDefaultAndRunDummyHashWithoutLeakingLoginToAudit() {
        AuditService auditService = mock(AuditService.class);
        AuthService auditedAuthService = new AuthService(
                userRepository, studentRepository, passwordEncoder, jwtService, auditService, false, bindingRequestRepository
        );
        LoginRequest request = new LoginRequest("MyMistypedSecretPassword!", "password");

        when(userRepository.findByEmail("mymistypedsecretpassword!")).thenReturn(Optional.empty());
        when(userRepository.findByUsername("mymistypedsecretpassword!")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> auditedAuthService.login(request))
                .isInstanceOf(BadCredentialsException.class)
                .hasMessage("Invalid credentials");

        verify(passwordEncoder).matches(eq("password"), anyString());
        verify(userRepository, never()).save(any(User.class));
        verify(studentRepository, never()).save(any(Student.class));

        ArgumentCaptor<String> actorUsernameCaptor = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<String> targetCaptor = ArgumentCaptor.forClass(String.class);
        verify(auditService).logEvent(
                org.mockito.ArgumentMatchers.isNull(),
                actorUsernameCaptor.capture(),
                eq("ANONYMOUS"),
                eq("LOGIN_FAILED"),
                targetCaptor.capture(),
                org.mockito.ArgumentMatchers.isNull(),
                eq("User not found"),
                org.mockito.ArgumentMatchers.isNull()
        );
        assertThat(actorUsernameCaptor.getValue()).isEqualTo("ANONYMOUS");
        assertThat(targetCaptor.getValue()).startsWith("LOGIN_HASH:");
        assertThat(targetCaptor.getValue()).doesNotContain("mymistypedsecretpassword");
    }

    @Test
    void loginShouldRejectOverlongPasswordBeforeBcrypt() {
        String longPassword = "a".repeat(73);
        LoginRequest request = new LoginRequest("student1@test.local", longPassword);

        assertThatThrownBy(() -> authService.login(request))
                .isInstanceOf(BadCredentialsException.class)
                .hasMessage("Invalid credentials");

        verify(userRepository, never()).findByEmail(anyString());
        verify(passwordEncoder, never()).matches(anyString(), anyString());
    }

    @Test
    void loginShouldNotAutoCreateDemoStudentProfileByDefault() {
        UUID demoUserId = UUID.fromString("00000000-0000-0000-0000-000000000002");
        User demoUser = User.builder()
                .id(demoUserId)
                .email("student@ctf.local")
                .username("student")
                .passwordHash("encoded-password")
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .build();
        LoginRequest request = new LoginRequest("student@ctf.local", "password");

        when(userRepository.findByEmail("student@ctf.local")).thenReturn(Optional.of(demoUser));
        stubLockedUserReload(demoUser);
        when(passwordEncoder.matches("password", "encoded-password")).thenReturn(true);
        when(studentRepository.findByUserId(demoUserId)).thenReturn(Optional.empty());
        when(jwtService.generateAccessToken(demoUser)).thenReturn("token-without-autoprofile");
        when(jwtService.getAccessTokenTtl()).thenReturn(3_600_000L);

        AuthResponse response = authService.login(request);

        assertThat(response.accessToken()).isEqualTo("token-without-autoprofile");
        verify(studentRepository, never()).save(any(Student.class));
    }

    @Test
    void loginShouldRestoreDemoStudentUserAndProfileOnlyWhenExplicitlyEnabled() {
        AuthService devAuthService = new AuthService(
                userRepository, studentRepository, passwordEncoder, jwtService, null, true, bindingRequestRepository
        );
        UUID restoredUserId = UUID.fromString("00000000-0000-0000-0000-000000000002");
        LoginRequest request = new LoginRequest("student@ctf.local", "password");

        when(userRepository.findByEmail("student@ctf.local")).thenReturn(Optional.empty());
        when(userRepository.findByUsername("student@ctf.local")).thenReturn(Optional.empty());
        when(userRepository.findByUsername("student")).thenReturn(Optional.empty());
        when(passwordEncoder.encode("password")).thenReturn("encoded-demo-password");
        when(userRepository.save(any(User.class))).thenAnswer(inv -> {
            User u = inv.getArgument(0);
            u.setId(restoredUserId);
            return u;
        });
        when(userRepository.findByIdForUpdate(restoredUserId)).thenAnswer(inv -> Optional.of(User.builder()
                .id(restoredUserId)
                .email("student@ctf.local")
                .username("student")
                .passwordHash("encoded-demo-password")
                .passwordChangedAt(Instant.now())
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .build()));
        when(passwordEncoder.matches("password", "encoded-demo-password")).thenReturn(true);
        when(studentRepository.findByUserId(restoredUserId)).thenReturn(Optional.empty());
        when(studentRepository.findByStudentCode("STU-0001")).thenReturn(Optional.empty());
        when(studentRepository.save(any(Student.class))).thenAnswer(inv -> inv.getArgument(0));
        when(jwtService.generateAccessToken(any(User.class))).thenReturn("demo-token");
        when(jwtService.getAccessTokenTtl()).thenReturn(3_600_000L);

        AuthResponse response = devAuthService.login(request);

        assertThat(response.accessToken()).isEqualTo("demo-token");
        assertThat(response.email()).isEqualTo("student@ctf.local");
        assertThat(response.role()).isEqualTo(Role.STUDENT);

        ArgumentCaptor<Student> studentCaptor = ArgumentCaptor.forClass(Student.class);
        verify(studentRepository).save(studentCaptor.capture());
        assertThat(studentCaptor.getValue().getStudentCode()).isEqualTo("STU-0001");
        assertThat(studentCaptor.getValue().getUserId()).isEqualTo(restoredUserId);
        assertThat(studentCaptor.getValue().getStatus()).isEqualTo(StudentStatus.ACTIVE);
    }

    @Test
    void loginShouldRestoreDemoStudentProfileWhenUserExistsWithoutStudentRecordAndDemoEnabled() {
        AuthService devAuthService = new AuthService(
                userRepository, studentRepository, passwordEncoder, jwtService, null, true, bindingRequestRepository
        );
        UUID demoUserId = UUID.fromString("00000000-0000-0000-0000-000000000002");
        User demoUser = User.builder()
                .id(demoUserId)
                .email("student@ctf.local")
                .username("student")
                .passwordHash("encoded-password")
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .build();
        LoginRequest request = new LoginRequest("student@ctf.local", "password");

        when(userRepository.findByEmail("student@ctf.local")).thenReturn(Optional.of(demoUser));
        stubLockedUserReload(demoUser);
        when(passwordEncoder.matches("password", "encoded-password")).thenReturn(true);
        when(studentRepository.findByUserId(demoUserId)).thenReturn(Optional.empty());
        when(studentRepository.findByStudentCode("STU-0001")).thenReturn(Optional.empty());
        when(studentRepository.save(any(Student.class))).thenAnswer(inv -> inv.getArgument(0));
        when(jwtService.generateAccessToken(demoUser)).thenReturn("demo-token");
        when(jwtService.getAccessTokenTtl()).thenReturn(3_600_000L);

        AuthResponse response = devAuthService.login(request);

        assertThat(response.accessToken()).isEqualTo("demo-token");
        ArgumentCaptor<Student> studentCaptor = ArgumentCaptor.forClass(Student.class);
        verify(studentRepository).save(studentCaptor.capture());
        assertThat(studentCaptor.getValue().getStudentCode()).isEqualTo("STU-0001");
        assertThat(studentCaptor.getValue().getUserId()).isEqualTo(demoUserId);
        assertThat(studentCaptor.getValue().getStatus()).isEqualTo(StudentStatus.ACTIVE);
    }

    @Test
    void registerShouldCreateIsolatedBindingRequestWithoutMutatingStudent() {
        UUID newUserId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        Student student = Student.builder()
                .id(studentId)
                .studentCode("STU-0099")
                .status(StudentStatus.OUT_OF_RATING)
                .build();
        RegisterRequest request = new RegisterRequest("newstudent@ctf.local", "password123", "  stu-0099  ", "newstudent");

        when(userRepository.existsByEmail("newstudent@ctf.local")).thenReturn(false);
        when(userRepository.existsByUsername("newstudent")).thenReturn(false);
        when(studentRepository.findByStudentCode("stu-0099")).thenReturn(Optional.empty());
        when(studentRepository.findByStudentCodeIgnoreCase("stu-0099")).thenReturn(Optional.of(student));
        when(studentRepository.findByIdWithLock(studentId)).thenReturn(Optional.of(student));
        when(passwordEncoder.encode("password123")).thenReturn("encoded-pw");
        when(userRepository.save(any(User.class))).thenAnswer(inv -> {
            User u = inv.getArgument(0);
            u.setId(newUserId);
            return u;
        });
        when(jwtService.generateAccessToken(any(User.class))).thenReturn("reg-token");
        when(jwtService.getAccessTokenTtl()).thenReturn(3_600_000L);

        AuthResponse response = authService.register(request);

        assertThat(response.accessToken()).isEqualTo("reg-token");
        // Student record must stay unlinked and keep OUT_OF_RATING until instructor approval (#52)
        assertThat(student.getUserId()).isNull();
        assertThat(student.getStatus()).isEqualTo(StudentStatus.OUT_OF_RATING);
        verify(studentRepository, never()).save(any(Student.class));

        ArgumentCaptor<StudentBindingRequest> reqCaptor = ArgumentCaptor.forClass(StudentBindingRequest.class);
        verify(bindingRequestRepository).save(reqCaptor.capture());
        assertThat(reqCaptor.getValue().getStudentId()).isEqualTo(studentId);
        assertThat(reqCaptor.getValue().getUserId()).isEqualTo(newUserId);
        assertThat(reqCaptor.getValue().getStatus()).isEqualTo(StudentBindingRequestStatus.PENDING);
    }

    @Test
    void registerShouldResolveUniqueUnlinkedTokenInfo() {
        UUID newUserId = UUID.randomUUID();
        UUID studentId = UUID.randomUUID();
        Student student = Student.builder()
                .id(studentId)
                .studentCode("BIST-1-A1B2")
                .tokenInfo("TOKEN-XYZ")
                .status(StudentStatus.ACTIVE)
                .build();
        RegisterRequest request = new RegisterRequest("tokstudent@ctf.local", "password123", "token-xyz", "tokstudent");

        when(userRepository.existsByEmail("tokstudent@ctf.local")).thenReturn(false);
        when(userRepository.existsByUsername("tokstudent")).thenReturn(false);
        when(studentRepository.findByStudentCode("token-xyz")).thenReturn(Optional.empty());
        when(studentRepository.findByStudentCodeIgnoreCase("token-xyz")).thenReturn(Optional.empty());
        when(studentRepository.findUnlinkedByTokenInfoIgnoreCase("token-xyz")).thenReturn(List.of(student));
        when(studentRepository.findByIdWithLock(studentId)).thenReturn(Optional.of(student));
        when(passwordEncoder.encode("password123")).thenReturn("encoded-pw");
        when(userRepository.save(any(User.class))).thenAnswer(inv -> {
            User u = inv.getArgument(0);
            u.setId(newUserId);
            return u;
        });
        when(jwtService.generateAccessToken(any(User.class))).thenReturn("token-reg");
        when(jwtService.getAccessTokenTtl()).thenReturn(3_600_000L);

        AuthResponse response = authService.register(request);

        assertThat(response.accessToken()).isEqualTo("token-reg");
        verify(bindingRequestRepository).save(any(StudentBindingRequest.class));
    }

    @Test
    void registerShouldRejectUsernameContainingAtSignToPreventEmailNamespaceCollision() {
        RegisterRequest request = new RegisterRequest(
                "attacker@ctf.local",
                "password123",
                "STU-0001",
                "victim@ctf.local"
        );

        when(userRepository.existsByEmail("attacker@ctf.local")).thenReturn(false);

        assertThatThrownBy(() -> authService.register(request))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Username may only contain letters, digits, '.', '_' or '-' (3-50 chars)");

        verify(userRepository, never()).save(any(User.class));
    }

    @Test
    void registerShouldRejectConcurrentlyClaimedStudentAfterPessimisticLockWithoutSavingOrphanUser() {
        UUID studentId = UUID.randomUUID();
        Student staleUnlockedSnapshot = Student.builder()
                .id(studentId)
                .studentCode("STU-RACE")
                .status(StudentStatus.ACTIVE)
                .userId(null)
                .build();
        Student lockedFreshRow = Student.builder()
                .id(studentId)
                .studentCode("STU-RACE")
                .status(StudentStatus.ACTIVE)
                .userId(UUID.randomUUID())
                .build();
        RegisterRequest request = new RegisterRequest("race@ctf.local", "password123", "STU-RACE", "raceuser");

        when(userRepository.existsByEmail("race@ctf.local")).thenReturn(false);
        when(userRepository.existsByUsername("raceuser")).thenReturn(false);
        when(studentRepository.findByStudentCode("STU-RACE")).thenReturn(Optional.of(staleUnlockedSnapshot));
        when(studentRepository.findByIdWithLock(studentId)).thenReturn(Optional.of(lockedFreshRow));

        assertThatThrownBy(() -> authService.register(request))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage(AuthService.INVALID_REGISTRATION_CODE_MESSAGE);

        verify(userRepository, never()).save(any(User.class));
        verify(bindingRequestRepository, never()).save(any());
    }

    @Test
    void registerShouldRejectStudentCodeWhileBindingRequestIsPending() {
        UUID studentId = UUID.randomUUID();
        Student student = Student.builder()
                .id(studentId)
                .studentCode("STU-PENDING")
                .status(StudentStatus.ACTIVE)
                .build();
        RegisterRequest request = new RegisterRequest("second@ctf.local", "password123", "STU-PENDING", "second");

        when(userRepository.existsByEmail("second@ctf.local")).thenReturn(false);
        when(userRepository.existsByUsername("second")).thenReturn(false);
        when(studentRepository.findByStudentCode("STU-PENDING")).thenReturn(Optional.of(student));
        when(studentRepository.findByIdWithLock(studentId)).thenReturn(Optional.of(student));
        when(bindingRequestRepository.existsByStudentIdAndStatus(studentId, StudentBindingRequestStatus.PENDING))
                .thenReturn(true);

        assertThatThrownBy(() -> authService.register(request))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage(AuthService.INVALID_REGISTRATION_CODE_MESSAGE);

        verify(userRepository, never()).save(any(User.class));
        verify(bindingRequestRepository, never()).save(any());
    }

    @Test
    void registerShouldRejectBlockedOrDisqualifiedStudentWithUnifiedMessage() {
        UUID blockedId = UUID.randomUUID();
        Student blockedStudent = Student.builder()
                .id(blockedId)
                .studentCode("STU-BLOCKED")
                .status(StudentStatus.BLOCKED)
                .build();
        RegisterRequest request = new RegisterRequest("blocked@ctf.local", "password123", "STU-BLOCKED", "blocked");

        when(userRepository.existsByEmail("blocked@ctf.local")).thenReturn(false);
        when(userRepository.existsByUsername("blocked")).thenReturn(false);
        when(studentRepository.findByStudentCode("STU-BLOCKED")).thenReturn(Optional.of(blockedStudent));
        when(studentRepository.findByIdWithLock(blockedId)).thenReturn(Optional.of(blockedStudent));

        assertThatThrownBy(() -> authService.register(request))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage(AuthService.INVALID_REGISTRATION_CODE_MESSAGE);

        UUID disqualifiedId = UUID.randomUUID();
        Student disqualifiedStudent = Student.builder()
                .id(disqualifiedId)
                .studentCode("STU-DISQ")
                .status(StudentStatus.DISQUALIFIED)
                .build();
        RegisterRequest disqRequest = new RegisterRequest("disq@ctf.local", "password123", "STU-DISQ", "disquser");
        when(userRepository.existsByEmail("disq@ctf.local")).thenReturn(false);
        when(userRepository.existsByUsername("disquser")).thenReturn(false);
        when(studentRepository.findByStudentCode("STU-DISQ")).thenReturn(Optional.of(disqualifiedStudent));
        when(studentRepository.findByIdWithLock(disqualifiedId)).thenReturn(Optional.of(disqualifiedStudent));

        assertThatThrownBy(() -> authService.register(disqRequest))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage(AuthService.INVALID_REGISTRATION_CODE_MESSAGE);

        verify(userRepository, never()).save(any(User.class));
        verify(studentRepository, never()).save(any(Student.class));
    }

    @Test
    void registerShouldRejectAmbiguousDuplicateTokenInfoWithUnifiedMessage() {
        Student s1 = Student.builder().id(UUID.randomUUID()).studentCode("STU-1").tokenInfo("SHARED-TOK").status(StudentStatus.ACTIVE).build();
        Student s2 = Student.builder().id(UUID.randomUUID()).studentCode("STU-2").tokenInfo("SHARED-TOK").status(StudentStatus.ACTIVE).build();
        RegisterRequest request = new RegisterRequest("dup@ctf.local", "password123", "shared-tok", "dupuser");

        when(userRepository.existsByEmail("dup@ctf.local")).thenReturn(false);
        when(userRepository.existsByUsername("dupuser")).thenReturn(false);
        when(studentRepository.findByStudentCode("shared-tok")).thenReturn(Optional.empty());
        when(studentRepository.findByStudentCodeIgnoreCase("shared-tok")).thenReturn(Optional.empty());
        when(studentRepository.findUnlinkedByTokenInfoIgnoreCase("shared-tok")).thenReturn(List.of(s1, s2));

        assertThatThrownBy(() -> authService.register(request))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage(AuthService.INVALID_REGISTRATION_CODE_MESSAGE);
    }

    @Test
    void changePasswordAndAdminResetPasswordShouldValidateAndPersistEncodedHash() {
        RefreshTokenService refreshTokenService = mock(RefreshTokenService.class);
        authService.setRefreshTokenService(refreshTokenService);

        User user = activeUser();
        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("oldPass123", "encoded-password")).thenReturn(true);
        when(passwordEncoder.matches("newSecurePass123", "encoded-password")).thenReturn(false);
        when(passwordEncoder.encode("newSecurePass123")).thenReturn("new-encoded-hash");

        authService.changePassword(user, new ChangePasswordRequest("oldPass123", "newSecurePass123"));

        assertThat(user.getPasswordHash()).isEqualTo("new-encoded-hash");
        verify(userRepository).save(user);
        verify(refreshTokenService).revokeAllForUser(user.getId(), RefreshTokenRevokeReason.PASSWORD_CHANGE);

        UUID lockedAdminId = UUID.randomUUID();
        User lockedAdmin = User.builder()
                .id(lockedAdminId)
                .email("admin@ctf.local")
                .username("admin")
                .passwordHash("locked-hash")
                .role(Role.ADMIN)
                .status(UserStatus.BLOCKED)
                .build();
        when(userRepository.findById(lockedAdminId)).thenReturn(Optional.of(lockedAdmin));
        when(passwordEncoder.encode("rotatedAdminPass99")).thenReturn("rotated-admin-hash");

        authService.adminResetPassword(lockedAdminId, "rotatedAdminPass99", user);

        assertThat(lockedAdmin.getPasswordHash()).isEqualTo("rotated-admin-hash");
        assertThat(lockedAdmin.getStatus()).isEqualTo(UserStatus.ACTIVE);
        assertThat(lockedAdmin.getPasswordChangedAt()).isNotNull();
        verify(userRepository).save(lockedAdmin);
        verify(refreshTokenService).revokeAllForUser(lockedAdminId, RefreshTokenRevokeReason.ADMIN_RESET);
    }

    @Test
    void loginShouldKeepTransactionOpenOnBadCredentialsForLockoutPersistence() throws Exception {
        Method loginMethod = AuthService.class.getMethod("login", LoginRequest.class);
        Transactional transactional = loginMethod.getAnnotation(Transactional.class);
        assertThat(transactional).isNotNull();
        assertThat(transactional.noRollbackFor()).contains(BadCredentialsException.class);
    }

    @Test
    void loginShouldTemporarilyLockAccountAfterRepeatedBadPasswordsAndAuditEvents() {
        AuditService auditService = mock(AuditService.class);
        AuthService auditedService = new AuthService(
                userRepository, studentRepository, passwordEncoder, jwtService,
                auditService, false, bindingRequestRepository, 3, 15L
        );
        User user = activeUser();
        LoginRequest request = new LoginRequest("student1@test.local", "wrong");

        when(userRepository.findByEmail("student1@test.local")).thenReturn(Optional.of(user));
        stubLockedUserReload(user);
        when(passwordEncoder.matches("wrong", user.getPasswordHash())).thenReturn(false);

        for (int i = 0; i < 3; i++) {
            assertThatThrownBy(() -> auditedService.login(request))
                    .isInstanceOf(BadCredentialsException.class);
        }

        assertThat(user.getFailedLoginAttempts()).isEqualTo(3);
        assertThat(user.getLoginLockedUntil()).isNotNull();

        assertThatThrownBy(() -> auditedService.login(request))
                .isInstanceOf(BadCredentialsException.class);
        verify(passwordEncoder, times(3)).matches("wrong", user.getPasswordHash());
        verify(auditService).logEvent(
                eq(user.getId()), eq(user.getUsername()), eq("STUDENT"),
                eq("LOGIN_LOCKOUT"), eq("USER:" + user.getId()), any(), anyString(), any()
        );
        verify(auditService).logEvent(
                eq(user.getId()), eq(user.getUsername()), eq("STUDENT"),
                eq("LOGIN_BLOCKED"), eq("USER:" + user.getId()), any(), anyString(), any()
        );
    }

    @Test
    void loginAfterLockoutExpiryShouldClearLockoutStateAndPersistUser() {
        User user = activeUser();
        user.setFailedLoginAttempts(5);
        user.setLoginLockedUntil(Instant.now().minusSeconds(60));
        LoginRequest request = new LoginRequest("student1@test.local", "password123");

        when(userRepository.findByEmail("student1@test.local")).thenReturn(Optional.of(user));
        stubLockedUserReload(user);
        when(passwordEncoder.matches("password123", user.getPasswordHash())).thenReturn(true);
        when(studentRepository.findByUserId(user.getId())).thenReturn(Optional.empty());
        when(jwtService.generateAccessToken(user)).thenReturn("unlocked-token");
        when(jwtService.getAccessTokenTtl()).thenReturn(3_600_000L);

        AuthResponse response = authService.login(request);

        assertThat(response.accessToken()).isEqualTo("unlocked-token");
        assertThat(user.getFailedLoginAttempts()).isZero();
        assertThat(user.getLoginLockedUntil()).isNull();
        verify(userRepository).save(user);
    }

    @Test
    void changePasswordAndAdminResetShouldAdvancePasswordChangedAtAndClearLockout() {
        User user = activeUser();
        Instant futureish = Instant.now().plusSeconds(10);
        user.setPasswordChangedAt(futureish);
        user.setFailedLoginAttempts(4);
        user.setLoginLockedUntil(Instant.now().plusSeconds(300));

        when(userRepository.findById(user.getId())).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("oldPass123", "encoded-password")).thenReturn(true);
        when(passwordEncoder.matches("newSecurePass123", "encoded-password")).thenReturn(false);
        when(passwordEncoder.encode("newSecurePass123")).thenReturn("new-encoded-hash");
        when(userRepository.save(user)).thenReturn(user);

        User updated = authService.changePassword(user, new ChangePasswordRequest("oldPass123", "newSecurePass123"));

        assertThat(updated.getPasswordChangedAt()).isAfter(futureish);
        assertThat(updated.getFailedLoginAttempts()).isZero();
        assertThat(updated.getLoginLockedUntil()).isNull();
    }

    private void stubLockedUserReload(User user) {
        when(userRepository.findByIdForUpdate(user.getId())).thenReturn(Optional.of(user));
    }

    private User activeUser() {
        return User.builder()
                .id(UUID.fromString("11111111-1111-1111-1111-111111111111"))
                .email("student1@test.local")
                .username("student1")
                .passwordHash("encoded-password")
                .passwordChangedAt(Instant.parse("2026-01-01T00:00:00Z"))
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .build();
    }
}
