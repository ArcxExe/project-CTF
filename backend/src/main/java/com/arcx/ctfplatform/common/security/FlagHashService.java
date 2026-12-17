package com.arcx.ctfplatform.common.security;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.Locale;

@Service
public class FlagHashService {

    public static final String HASH_PREFIX = "v1:";

    private final byte[] pepper;

    public FlagHashService(
            @Value("${app.security.flag-pepper:}") String flagPepper,
            @Value("${app.security.jwt.secret}") String jwtSecret,
            Environment environment
    ) {
        String trimmedPepper = flagPepper != null ? flagPepper.trim() : "";
        boolean prodProfile = environment != null && environment.acceptsProfiles(Profiles.of("prod"));
        if (prodProfile && trimmedPepper.isBlank()) {
            throw new IllegalStateException(
                    "FLAG_PEPPER must be set for the prod profile (separate from JWT_SECRET)");
        }
        String material = !trimmedPepper.isBlank() ? trimmedPepper : jwtSecret;
        if (material == null || material.isBlank()) {
            throw new IllegalStateException("FLAG_PEPPER or JWT_SECRET must be configured for flag hashing");
        }
        this.pepper = material.getBytes(StandardCharsets.UTF_8);
    }

    public String normalize(String rawFlag) {
        if (rawFlag == null) {
            return "";
        }
        return rawFlag.trim();
    }

    public boolean isHashed(String stored) {
        return stored != null && stored.startsWith(HASH_PREFIX);
    }

    public String hash(String rawFlag) {
        String normalized = normalize(rawFlag);
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(pepper, "HmacSHA256"));
            byte[] digest = mac.doFinal(normalized.getBytes(StandardCharsets.UTF_8));
            return HASH_PREFIX + Base64.getUrlEncoder().withoutPadding().encodeToString(digest);
        } catch (Exception ex) {
            throw new IllegalStateException("Unable to hash CTF flag", ex);
        }
    }

    /**
     * Constant-time compare of a submitted flag against a stored hash or legacy plaintext.
     */
    public boolean matches(String submittedFlag, String stored) {
        if (stored == null || stored.isBlank()) {
            return false;
        }
        String normalized = normalize(submittedFlag);
        if (isHashed(stored)) {
            String computed = hash(normalized);
            return MessageDigest.isEqual(
                    computed.getBytes(StandardCharsets.UTF_8),
                    stored.getBytes(StandardCharsets.UTF_8)
            );
        }
        // Legacy plaintext row — still constant-time on UTF-8 bytes after length pad via MessageDigest
        byte[] left = normalized.getBytes(StandardCharsets.UTF_8);
        byte[] right = stored.getBytes(StandardCharsets.UTF_8);
        if (left.length != right.length) {
            // still run a dummy compare to reduce trivial timing signal on length
            MessageDigest.isEqual(hash(normalized).getBytes(StandardCharsets.UTF_8), hash(stored).getBytes(StandardCharsets.UTF_8));
            return false;
        }
        return MessageDigest.isEqual(left, right);
    }

    public String hashIfNeeded(String rawOrHashed) {
        if (rawOrHashed == null || rawOrHashed.isBlank()) {
            return "";
        }
        if (isHashed(rawOrHashed)) {
            return rawOrHashed;
        }
        return hash(rawOrHashed);
    }

    public String redactForAdminResponse(String stored) {
        if (stored == null || stored.isBlank()) {
            return "";
        }
        if (isHashed(stored)) {
            return "";
        }
        // Legacy plaintext still visible until rewritten; prefer not to leak via API once hashed path is default
        return stored;
    }
}
