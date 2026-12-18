package com.arcx.ctfplatform.common.security;

import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.audit.service.AuditService;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.entity.UserStatus;
import com.arcx.ctfplatform.users.repository.UserRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

@Slf4j
@Component
public class DemoAccountSecurityInitializer implements ApplicationRunner {

    static final UUID DEMO_ADMIN_ID = UUID.fromString("00000000-0000-0000-0000-000000000001");
    static final UUID DEMO_STUDENT_ID = UUID.fromString("00000000-0000-0000-0000-000000000002");
    static final UUID DEMO_INSTRUCTOR_ID = UUID.fromString("00000000-0000-0000-0000-000000000003");
    static final String KNOWN_DEMO_PASSWORD_HASH = "$2a$10$rbloaQUVm2fsPL7xcXzoJua0N9ugpi/hGInL51tU7pqsOftbhdXaC";

    private static final Set<UUID> DEMO_USER_IDS = Set.of(DEMO_ADMIN_ID, DEMO_STUDENT_ID, DEMO_INSTRUCTOR_ID);
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final UserRepository userRepository;
    private final StudentRepository studentRepository;
    private final PasswordEncoder passwordEncoder;
    private final AuditService auditService;
    private final boolean demoAccountsEnabled;
    private final String initialAdminEmail;
    private final String initialAdminUsername;
    private final String initialAdminPassword;

    @Autowired
    public DemoAccountSecurityInitializer(
            UserRepository userRepository,
            StudentRepository studentRepository,
            PasswordEncoder passwordEncoder,
            @Autowired(required = false) AuditService auditService,
            @Value("${app.demo-accounts.enabled:false}") boolean demoAccountsEnabled,
            @Value("${ADMIN_INITIAL_EMAIL:}") String initialAdminEmail,
            @Value("${ADMIN_INITIAL_USERNAME:admin}") String initialAdminUsername,
            @Value("${ADMIN_INITIAL_PASSWORD:}") String initialAdminPassword
    ) {
        this.userRepository = userRepository;
        this.studentRepository = studentRepository;
        this.passwordEncoder = passwordEncoder;
        this.auditService = auditService;
        this.demoAccountsEnabled = demoAccountsEnabled;
        this.initialAdminEmail = initialAdminEmail;
        this.initialAdminUsername = initialAdminUsername;
        this.initialAdminPassword = initialAdminPassword;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (!demoAccountsEnabled) {
            lockDefaultDemoAccounts();
            bootstrapInitialAdminIfNeeded();
        }
    }

    private void lockDefaultDemoAccounts() {
        List<User> demoUsers = userRepository.findAllById(DEMO_USER_IDS);
        for (User demoUser : demoUsers) {
            boolean hasDefaultPassword = KNOWN_DEMO_PASSWORD_HASH.equals(demoUser.getPasswordHash())
                    || passwordEncoder.matches("password", demoUser.getPasswordHash());
            if (!hasDefaultPassword) {
                continue;
            }
            byte[] randomBytes = new byte[32];
            SECURE_RANDOM.nextBytes(randomBytes);
            String unguessableSecret = Base64.getUrlEncoder().withoutPadding().encodeToString(randomBytes);
            demoUser.setPasswordHash(passwordEncoder.encode(unguessableSecret));
            demoUser.setPasswordChangedAt(nextPasswordChangedAt(demoUser.getPasswordChangedAt()));
            demoUser.setFailedLoginAttempts(0);
            demoUser.setLoginLockedUntil(null);
            demoUser.setStatus(UserStatus.BLOCKED);
            userRepository.save(demoUser);

            if (DEMO_STUDENT_ID.equals(demoUser.getId())) {
                studentRepository.findByUserId(DEMO_STUDENT_ID).ifPresent(demoStudent -> {
                    demoStudent.setUserId(null);
                    studentRepository.save(demoStudent);
                });
            }
            log.warn("Disabled seeded demo account '{}' because app.demo-accounts.enabled=false", demoUser.getEmail());
        }
    }

    private void bootstrapInitialAdminIfNeeded() {
        if (initialAdminPassword == null || initialAdminPassword.isBlank()) {
            return;
        }
        String trimmedPassword = initialAdminPassword.trim();
        if (trimmedPassword.length() < 8 || trimmedPassword.length() > 72) {
            log.warn("Skipping initial admin bootstrap: ADMIN_INITIAL_PASSWORD length must be between 8 and 72 characters");
            return;
        }

        boolean hasActiveAdmin = !userRepository.findAllByRoleAndStatus(Role.ADMIN, UserStatus.ACTIVE).isEmpty();
        if (hasActiveAdmin) {
            return;
        }

        String resolvedEmail = (initialAdminEmail != null && !initialAdminEmail.isBlank())
                ? initialAdminEmail.trim().toLowerCase(Locale.ROOT)
                : "admin@admin.local";
        String rawUsername = (initialAdminUsername != null && !initialAdminUsername.isBlank())
                ? initialAdminUsername.trim().toLowerCase(Locale.ROOT)
                : "admin";
        String sanitizedUsername = rawUsername.replaceAll("[^a-z0-9_.-]", "_");
        final String resolvedUsername = sanitizedUsername.length() < 3 ? "admin_user" : sanitizedUsername;

        User target = userRepository.findByEmail(resolvedEmail)
                .or(() -> userRepository.findByUsername(resolvedUsername))
                .orElse(null);

        if (target != null) {
            target.setEmail(resolvedEmail);
            target.setUsername(resolvedUsername);
            target.setPasswordHash(passwordEncoder.encode(trimmedPassword));
            target.setPasswordChangedAt(nextPasswordChangedAt(target.getPasswordChangedAt()));
            target.setFailedLoginAttempts(0);
            target.setLoginLockedUntil(null);
            target.setRole(Role.ADMIN);
            target.setStatus(UserStatus.ACTIVE);
            User saved = userRepository.save(target);
            if (auditService != null) {
                auditService.logEvent(
                        saved.getId(),
                        saved.getUsername(),
                        "SYSTEM",
                        "INITIAL_ADMIN_BOOTSTRAPPED",
                        "USER:" + saved.getId(),
                        null,
                        "email=" + saved.getEmail(),
                        null
                );
            }
            log.info("Activated initial admin account '{}' from environment variables", saved.getEmail());
            return;
        }

        User created = User.builder()
                .email(resolvedEmail)
                .username(resolvedUsername)
                .passwordHash(passwordEncoder.encode(trimmedPassword))
                .passwordChangedAt(Instant.now().truncatedTo(ChronoUnit.MILLIS))
                .role(Role.ADMIN)
                .status(UserStatus.ACTIVE)
                .build();
        User saved = userRepository.save(created);
        if (auditService != null) {
            auditService.logEvent(
                    saved.getId(),
                    saved.getUsername(),
                    "SYSTEM",
                    "INITIAL_ADMIN_BOOTSTRAPPED",
                    "USER:" + saved.getId(),
                    null,
                    "email=" + saved.getEmail(),
                    null
            );
        }
        log.info("Created initial admin account '{}' from environment variables", saved.getEmail());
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
}
