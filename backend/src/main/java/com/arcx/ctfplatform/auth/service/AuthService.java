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
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;

@Service
public class AuthService {

    public static final String INVALID_REGISTRATION_CODE_MESSAGE =
            "Invalid or unavailable student registration code";

    private static final String DUMMY_BCRYPT_HASH =
            "$2a$10$7EqJtq98hPqEX7fNZaFWoOHiH8nJ0G0g7z6qK2Q9t7v8w1x2y3z4a";
    private static final Pattern USERNAME_PATTERN = Pattern.compile("^[a-zA-Z0-9_.-]{3,50}$");
    public static final int MAX_FAILED_LOGIN_ATTEMPTS = 5;
    public static final long LOGIN_LOCKOUT_MINUTES = 15L;

    private final UserRepository userRepository;
    private final StudentRepository studentRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final AuditService auditService;
    private final boolean demoAccountsEnabled;
    private final int maxFailedLoginAttempts;
    private final long loginLockoutMinutes;
    private StudentBindingRequestRepository bindingRequestRepository;
    private RefreshTokenService refreshTokenService;

    public AuthService(
            UserRepository userRepository,
            StudentRepository studentRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService
    ) {
        this(userRepository, studentRepository, passwordEncoder, jwtService, null, false, null);
    }

    public AuthService(
            UserRepository userRepository,
            StudentRepository studentRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            AuditService auditService
    ) {
        this(userRepository, studentRepository, passwordEncoder, jwtService, auditService, false, null);
    }

    public AuthService(
            UserRepository userRepository,
            StudentRepository studentRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            AuditService auditService,
            boolean demoAccountsEnabled
    ) {
        this(userRepository, studentRepository, passwordEncoder, jwtService, auditService, demoAccountsEnabled, null);
    }

    public AuthService(
            UserRepository userRepository,
            StudentRepository studentRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            AuditService auditService,
            boolean demoAccountsEnabled,
            StudentBindingRequestRepository bindingRequestRepository
    ) {
        this(
                userRepository,
                studentRepository,
                passwordEncoder,
                jwtService,
                auditService,
                demoAccountsEnabled,
                bindingRequestRepository,
                MAX_FAILED_LOGIN_ATTEMPTS,
                LOGIN_LOCKOUT_MINUTES
        );
    }

    @Autowired
    public AuthService(
            UserRepository userRepository,
            StudentRepository studentRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            @Autowired(required = false) AuditService auditService,
            @Value("${app.demo-accounts.enabled:false}") boolean demoAccountsEnabled,
            @Autowired(required = false) StudentBindingRequestRepository bindingRequestRepository,
            @Value("${app.security.login-lockout.max-failed-attempts:5}") int maxFailedLoginAttempts,
            @Value("${app.security.login-lockout.lockout-minutes:15}") long loginLockoutMinutes
    ) {
        this.userRepository = userRepository;
        this.studentRepository = studentRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.auditService = auditService;
        this.demoAccountsEnabled = demoAccountsEnabled;
        this.bindingRequestRepository = bindingRequestRepository;
        this.maxFailedLoginAttempts = Math.max(1, maxFailedLoginAttempts);
        this.loginLockoutMinutes = Math.max(1L, loginLockoutMinutes);
    }

    public void setBindingRequestRepository(StudentBindingRequestRepository bindingRequestRepository) {
        this.bindingRequestRepository = bindingRequestRepository;
    }

    @Autowired(required = false)
    public void setRefreshTokenService(RefreshTokenService refreshTokenService) {
        this.refreshTokenService = refreshTokenService;
    }

    @Transactional
    public AuthResponse register(RegisterRequest request) {
        if (request.email() == null || request.email().isBlank() || request.email().trim().length() > 150) {
            throw new IllegalArgumentException("Email is invalid");
        }
        if (request.password() == null || request.password().length() < 8 || request.password().length() > 72) {
            throw new IllegalArgumentException("Password must be between 8 and 72 characters");
        }

        String email = normalizeCredential(request.email());

        if (userRepository.existsByEmail(email)) {
            throw new IllegalArgumentException("User with this email already exists");
        }

        String username;
        if (request.username() != null && !request.username().isBlank()) {
            String rawUsername = request.username().trim();
            if (!USERNAME_PATTERN.matcher(rawUsername).matches()) {
                throw new IllegalArgumentException(
                        "Username may only contain letters, digits, '.', '_' or '-' (3-50 chars)");
            }
            username = normalizeCredential(rawUsername);
            if (userRepository.existsByUsername(username)) {
                throw new IllegalArgumentException("User with this username already exists");
            }
        } else {
            String baseUsername = extractUsername(email);
            String candidate = baseUsername;
            int counter = 1;
            while (userRepository.existsByUsername(candidate)) {
                candidate = baseUsername + counter;
                counter++;
            }
            username = candidate;
        }

        String rawCode = request.studentCode() != null ? request.studentCode().trim() : "";
        if (rawCode.isEmpty() || rawCode.length() > 64) {
            throw new IllegalArgumentException(INVALID_REGISTRATION_CODE_MESSAGE);
        }

        Student candidateStudent = resolveStudentByCodeOrToken(rawCode);
        Student student = candidateStudent.getId() != null
                ? studentRepository.findByIdWithLock(candidateStudent.getId()).orElse(candidateStudent)
                : candidateStudent;

        if (student.getUserId() != null
                || student.getStatus() == StudentStatus.BLOCKED
                || student.getStatus() == StudentStatus.DISQUALIFIED
                || student.getStatus() == StudentStatus.PENDING_BINDING_VERIFICATION
                || hasPendingBinding(student.getId())) {
            throw new IllegalArgumentException(INVALID_REGISTRATION_CODE_MESSAGE);
        }

        User user = User.builder()
                .email(email)
                .username(username)
                .passwordHash(passwordEncoder.encode(request.password()))
                .passwordChangedAt(Instant.now().truncatedTo(ChronoUnit.MILLIS))
                .role(Role.STUDENT)
                .status(UserStatus.ACTIVE)
                .build();

        User savedUser = userRepository.save(user);

        if (bindingRequestRepository != null) {
            StudentBindingRequest bindingRequest = StudentBindingRequest.builder()
                    .studentId(student.getId())
                    .userId(savedUser.getId())
                    .status(StudentBindingRequestStatus.PENDING)
                    .build();
            try {
                bindingRequestRepository.save(bindingRequest);
            } catch (org.springframework.dao.DataIntegrityViolationException ex) {
                throw new IllegalArgumentException(INVALID_REGISTRATION_CODE_MESSAGE);
            }
        } else {
            student.setUserId(savedUser.getId());
            student.setStatus(StudentStatus.PENDING_BINDING_VERIFICATION);
            studentRepository.save(student);
        }

        if (auditService != null) {
            auditService.logEvent(
                    savedUser.getId(),
                    savedUser.getUsername(),
                    savedUser.getRole().name(),
                    "USER_REGISTER",
                    "STUDENT:" + student.getId(),
                    null,
                    "studentCode=" + student.getStudentCode(),
                    null
            );
        }

        String token = jwtService.generateAccessToken(savedUser);

        return new AuthResponse(
                token,
                "Bearer",
                jwtService.getAccessTokenTtl(),
                savedUser.getId(),
                savedUser.getEmail(),
                savedUser.getRole()
        );
    }

    @Transactional(noRollbackFor = BadCredentialsException.class)
    public AuthResponse login(LoginRequest request) {
        if (request.login() == null || request.login().isBlank() || request.login().trim().length() > 150
                || request.password() == null || request.password().isEmpty() || request.password().length() > 72) {
            throw new BadCredentialsException("Invalid credentials");
        }

        String login = normalizeCredential(request.login());

        User resolved = findUserForLogin(login, request.password())
                .orElseThrow(() -> {
                    passwordEncoder.matches(request.password(), DUMMY_BCRYPT_HASH);
                    if (auditService != null) {
                        String loginFingerprint = hashIdentifierForAudit(login);
                        auditService.logEvent(
                                null,
                                "ANONYMOUS",
                                "ANONYMOUS",
                                "LOGIN_FAILED",
                                "LOGIN_HASH:" + loginFingerprint,
                                null,
                                "User not found",
                                null
                        );
                    }
                    return new BadCredentialsException("Invalid credentials");
                });

        User user = resolved.getId() != null
                ? userRepository.findByIdForUpdate(resolved.getId()).orElse(resolved)
                : resolved;

        Instant now = Instant.now();
        if (user.getLoginLockedUntil() != null && now.isBefore(user.getLoginLockedUntil())) {
            if (auditService != null) {
                auditService.logEvent(
                        user.getId(),
                        user.getUsername(),
                        user.getRole().name(),
                        "LOGIN_BLOCKED",
                        "USER:" + user.getId(),
                        null,
                        "Temporary lock until " + user.getLoginLockedUntil(),
                        null
                );
            }
            throw new BadCredentialsException("Invalid credentials");
        }

        boolean lockoutStateCleared = false;
        if (user.getLoginLockedUntil() != null && !now.isBefore(user.getLoginLockedUntil())) {
            user.setLoginLockedUntil(null);
            user.setFailedLoginAttempts(0);
            lockoutStateCleared = true;
        }

        if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            registerFailedLogin(user, now);
            if (auditService != null) {
                auditService.logEvent(
                        user.getId(),
                        user.getUsername(),
                        user.getRole().name(),
                        "LOGIN_FAILED",
                        "USER:" + user.getId(),
                        null,
                        "Invalid password",
                        null
                );
            }
            throw new BadCredentialsException("Invalid credentials");
        }

        if (lockoutStateCleared || user.getFailedLoginAttempts() > 0 || user.getLoginLockedUntil() != null) {
            user.setFailedLoginAttempts(0);
            user.setLoginLockedUntil(null);
            userRepository.save(user);
        }

        if (user.getStatus() == UserStatus.BLOCKED || user.getStatus() != UserStatus.ACTIVE) {
            if (auditService != null) {
                auditService.logEvent(
                        user.getId(),
                        user.getUsername(),
                        user.getRole().name(),
                        "LOGIN_BLOCKED",
                        "USER:" + user.getId(),
                        null,
                        "UserStatus=" + user.getStatus(),
                        null
                );
            }
            throw new BadCredentialsException("User is blocked");
        }

        if (user.getRole() == Role.STUDENT) {
            Optional<Student> studentOpt = studentRepository.findByUserId(user.getId());
            if (demoAccountsEnabled && studentOpt.isEmpty() && isDemoStudent(user)) {
                studentOpt = ensureDemoStudentProfile(user);
            }
            studentOpt.ifPresent(student -> {
                if (student.getStatus() == StudentStatus.BLOCKED) {
                    if (auditService != null) {
                        auditService.logEvent(
                                user.getId(),
                                user.getUsername(),
                                user.getRole().name(),
                                "LOGIN_BLOCKED",
                                "STUDENT:" + student.getId(),
                                null,
                                "StudentStatus=BLOCKED",
                                null
                        );
                    }
                    throw new BadCredentialsException("User is blocked");
                }
            });
        }

        if (auditService != null) {
            auditService.logEvent(
                    user.getId(),
                    user.getUsername(),
                    user.getRole().name(),
                    "USER_LOGIN",
                    "USER:" + user.getId(),
                    null,
                    "SUCCESS",
                    null
            );
        }

        String token = jwtService.generateAccessToken(user);

        return new AuthResponse(
                token,
                "Bearer",
                jwtService.getAccessTokenTtl(),
                user.getId(),
                user.getEmail(),
                user.getRole()
        );
    }

    @Transactional
    public User changePassword(User principal, ChangePasswordRequest request) {
        if (principal == null || principal.getId() == null) {
            throw new BadCredentialsException("Authentication is required");
        }
        if (request.newPassword() == null || request.newPassword().length() < 8 || request.newPassword().length() > 72) {
            throw new IllegalArgumentException("Password must be between 8 and 72 characters");
        }
        User user = userRepository.findById(principal.getId())
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        if (!passwordEncoder.matches(request.currentPassword(), user.getPasswordHash())) {
            throw new BadCredentialsException("Current password is incorrect");
        }
        if (passwordEncoder.matches(request.newPassword(), user.getPasswordHash())) {
            throw new IllegalArgumentException("New password must differ from current password");
        }

        user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        user.setPasswordChangedAt(nextPasswordChangedAt(user.getPasswordChangedAt()));
        user.setFailedLoginAttempts(0);
        user.setLoginLockedUntil(null);
        User saved = userRepository.save(user);
        User effectiveUser = saved != null ? saved : user;

        if (refreshTokenService != null && effectiveUser.getId() != null) {
            refreshTokenService.revokeAllForUser(effectiveUser.getId(), RefreshTokenRevokeReason.PASSWORD_CHANGE);
        }

        if (auditService != null) {
            auditService.logEvent(
                    user.getId(),
                    user.getUsername(),
                    user.getRole().name(),
                    "USER_PASSWORD_CHANGED",
                    "USER:" + user.getId(),
                    null,
                    "Self-service password change",
                    null
            );
        }
        return effectiveUser;
    }

    @Transactional
    public void adminResetPassword(UUID targetUserId, String newPassword, User currentAdmin) {
        if (newPassword == null || newPassword.length() < 8 || newPassword.length() > 72) {
            throw new IllegalArgumentException("Password must be between 8 and 72 characters");
        }
        User targetUser = userRepository.findById(targetUserId)
                .orElseThrow(() -> new IllegalArgumentException("User not found"));

        targetUser.setPasswordHash(passwordEncoder.encode(newPassword));
        targetUser.setPasswordChangedAt(nextPasswordChangedAt(targetUser.getPasswordChangedAt()));
        targetUser.setFailedLoginAttempts(0);
        targetUser.setLoginLockedUntil(null);
        if (targetUser.getStatus() == UserStatus.BLOCKED && targetUser.getRole() != Role.STUDENT) {
            targetUser.setStatus(UserStatus.ACTIVE);
        }
        userRepository.save(targetUser);

        if (refreshTokenService != null && targetUser.getId() != null) {
            refreshTokenService.revokeAllForUser(targetUser.getId(), RefreshTokenRevokeReason.ADMIN_RESET);
        }

        if (auditService != null && currentAdmin != null) {
            auditService.logEvent(
                    currentAdmin.getId(),
                    currentAdmin.getUsername(),
                    currentAdmin.getRole() != null ? currentAdmin.getRole().name() : "ADMIN",
                    "ADMIN_PASSWORD_RESET",
                    "USER:" + targetUser.getId(),
                    null,
                    "Reset password for user " + targetUser.getUsername(),
                    null
            );
        }
    }

    private void registerFailedLogin(User user, Instant now) {
        int attempts = user.getFailedLoginAttempts() + 1;
        user.setFailedLoginAttempts(attempts);
        if (attempts >= maxFailedLoginAttempts) {
            Instant lockedUntil = now.plus(loginLockoutMinutes, ChronoUnit.MINUTES);
            user.setLoginLockedUntil(lockedUntil);
            if (auditService != null) {
                auditService.logEvent(
                        user.getId(),
                        user.getUsername(),
                        user.getRole().name(),
                        "LOGIN_LOCKOUT",
                        "USER:" + user.getId(),
                        null,
                        "Locked until " + lockedUntil,
                        null
                );
            }
        }
        userRepository.save(user);
    }

    private static Instant nextPasswordChangedAt(Instant previous) {
        Instant now = Instant.now().truncatedTo(ChronoUnit.MILLIS);
        if (previous != null) {
            Instant prevMillis = previous.truncatedTo(ChronoUnit.MILLIS);
            if (!now.isAfter(prevMillis)) {
                return prevMillis.plusMillis(1);
            }
        }
        return now;
    }

    private boolean hasPendingBinding(UUID studentId) {
        return studentId != null
                && bindingRequestRepository != null
                && bindingRequestRepository.existsByStudentIdAndStatus(
                        studentId, StudentBindingRequestStatus.PENDING);
    }

    private Student resolveStudentByCodeOrToken(String rawCode) {
        Optional<Student> exact = studentRepository.findByStudentCode(rawCode);
        if (exact.isPresent()) {
            return exact.get();
        }
        Optional<Student> ignoreCase = studentRepository.findByStudentCodeIgnoreCase(rawCode);
        if (ignoreCase.isPresent()) {
            return ignoreCase.get();
        }
        List<Student> byToken = studentRepository.findUnlinkedByTokenInfoIgnoreCase(rawCode);
        if (byToken != null && byToken.size() == 1) {
            return byToken.get(0);
        }
        throw new IllegalArgumentException(INVALID_REGISTRATION_CODE_MESSAGE);
    }

    private Optional<User> findUserForLogin(String login, String rawPassword) {
        Optional<User> found = userRepository.findByEmail(login)
                .or(() -> userRepository.findByUsername(login));
        if (found.isPresent()) {
            return found;
        }
        if (demoAccountsEnabled && isDemoStudentCredential(login) && "password".equals(rawPassword)) {
            Optional<User> existingDemo = userRepository.findByEmail("student@ctf.local")
                    .or(() -> userRepository.findByUsername("student"));
            if (existingDemo.isPresent()) {
                return existingDemo;
            }
            User demoUser = User.builder()
                    .email("student@ctf.local")
                    .username("student")
                    .passwordHash(passwordEncoder.encode("password"))
                    .passwordChangedAt(Instant.now().truncatedTo(ChronoUnit.MILLIS))
                    .role(Role.STUDENT)
                    .status(UserStatus.ACTIVE)
                    .build();
            return Optional.of(userRepository.save(demoUser));
        }
        return Optional.empty();
    }

    private Optional<Student> ensureDemoStudentProfile(User user) {
        Optional<Student> byCode = studentRepository.findByStudentCode("STU-0001");
        if (byCode.isPresent()) {
            Student existing = byCode.get();
            if (existing.getUserId() == null
                    || existing.getUserId().equals(user.getId())
                    || !userRepository.existsById(existing.getUserId())) {
                existing.setUserId(user.getId());
                if (existing.getStatus() == null || existing.getStatus() == StudentStatus.PENDING_BINDING_VERIFICATION) {
                    existing.setStatus(StudentStatus.ACTIVE);
                }
                return Optional.ofNullable(studentRepository.save(existing));
            }
            String fallbackCode = "STU-DEMO-" + user.getId().toString().substring(0, 8).toUpperCase(Locale.ROOT);
            Optional<Student> byFallback = studentRepository.findByStudentCode(fallbackCode);
            if (byFallback.isPresent()) {
                Student existingFallback = byFallback.get();
                if (existingFallback.getUserId() == null || existingFallback.getUserId().equals(user.getId())) {
                    existingFallback.setUserId(user.getId());
                    if (existingFallback.getStatus() == null || existingFallback.getStatus() == StudentStatus.PENDING_BINDING_VERIFICATION) {
                        existingFallback.setStatus(StudentStatus.ACTIVE);
                    }
                    return Optional.ofNullable(studentRepository.save(existingFallback));
                }
            }
            return Optional.ofNullable(studentRepository.save(Student.builder()
                    .firstName("Иван")
                    .lastName("Иванов")
                    .middleName("Иванович")
                    .studentCode(fallbackCode)
                    .userId(user.getId())
                    .status(StudentStatus.ACTIVE)
                    .build()));
        }
        return Optional.ofNullable(studentRepository.save(Student.builder()
                .firstName("Иван")
                .lastName("Иванов")
                .middleName("Иванович")
                .studentCode("STU-0001")
                .userId(user.getId())
                .status(StudentStatus.ACTIVE)
                .build()));
    }

    private boolean isDemoStudentCredential(String login) {
        return "student@ctf.local".equals(login) || "student".equals(login);
    }

    private boolean isDemoStudent(User user) {
        return "student@ctf.local".equalsIgnoreCase(user.getEmail())
                || "student".equalsIgnoreCase(user.getUsername());
    }

    private String normalizeCredential(String value) {
        return value.trim().toLowerCase(Locale.ROOT);
    }

    private String extractUsername(String email) {
        int delimiter = email.indexOf('@');
        if (delimiter <= 0) {
            throw new IllegalArgumentException("Email is invalid");
        }
        String sanitized = email.substring(0, delimiter)
                .toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9_.-]", "_");
        if (sanitized.length() < 3) {
            sanitized = "user_" + sanitized;
        }
        if (sanitized.length() > 42) {
            sanitized = sanitized.substring(0, 42);
        }
        return sanitized;
    }

    private String hashIdentifierForAudit(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash, 0, 8);
        } catch (NoSuchAlgorithmException e) {
            return "redacted";
        }
    }
}
