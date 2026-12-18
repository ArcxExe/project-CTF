package com.arcx.ctfplatform.common.security;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Base64;

@Service
public class FlagHashService {

    public static final String HASH_PREFIX = "v1:";
    private static final byte[] DERIVED_PEPPER_CONTEXT = "ctf-flag-pepper-v1".getBytes(StandardCharsets.UTF_8);

    private final byte[] pepper;

    public FlagHashService(String flagPepper, String jwtSecret) {
        this(flagPepper, jwtSecret, null);
    }

    @Autowired
    public FlagHashService(
            @Value("${app.security.flag-pepper:}") String flagPepper,
            @Value("${app.security.jwt.secret}") String jwtSecret,
            Environment environment
    ) {
        String trimmedPepper = flagPepper != null ? flagPepper.trim() : "";
        String trimmedJwtSecret = jwtSecret != null ? jwtSecret.trim() : "";
        boolean prodProfile = environment != null && environment.acceptsProfiles(Profiles.of("prod"));
        if (prodProfile) {
            if (trimmedPepper.isBlank()) {
                throw new IllegalStateException(
                        "FLAG_PEPPER must be set for the prod profile (separate from JWT_SECRET)");
            }
            if (trimmedPepper.equals(trimmedJwtSecret)) {
                throw new IllegalStateException(
                        "FLAG_PEPPER must be different from JWT_SECRET for the prod profile");
            }
            if (JwtService.KNOWN_DEV_SECRET.equals(trimmedPepper)) {
                throw new IllegalStateException(
                        "FLAG_PEPPER must not equal the known dev default secret in the prod profile");
            }
        }
        if (!trimmedPepper.isBlank()) {
            this.pepper = trimmedPepper.getBytes(StandardCharsets.UTF_8);
        } else {
            if (trimmedJwtSecret.isBlank()) {
                throw new IllegalStateException("FLAG_PEPPER or JWT_SECRET must be configured for flag hashing");
            }
            this.pepper = hmacSha256(jwtSecret.getBytes(StandardCharsets.UTF_8), DERIVED_PEPPER_CONTEXT);
        }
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
        byte[] digest = hmacSha256(pepper, normalized.getBytes(StandardCharsets.UTF_8));
        return HASH_PREFIX + Base64.getUrlEncoder().withoutPadding().encodeToString(digest);
    }

    /**
     * Constant-time compare of a submitted flag against a stored hash or legacy plaintext.
     */
    public boolean matches(String submittedFlag, String stored) {
        if (stored == null || stored.isBlank() || submittedFlag == null) {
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
        String normalizedStored = normalize(stored);
        byte[] submittedDigest = hmacSha256(pepper, normalized.getBytes(StandardCharsets.UTF_8));
        byte[] storedDigest = hmacSha256(pepper, normalizedStored.getBytes(StandardCharsets.UTF_8));
        return MessageDigest.isEqual(submittedDigest, storedDigest);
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

    private static byte[] hmacSha256(byte[] key, byte[] data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            return mac.doFinal(data);
        } catch (Exception ex) {
            throw new IllegalStateException("Unable to compute HMAC-SHA256", ex);
        }
    }
}
