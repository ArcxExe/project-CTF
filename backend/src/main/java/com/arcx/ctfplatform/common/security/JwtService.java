package com.arcx.ctfplatform.common.security;

import com.arcx.ctfplatform.users.entity.User;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.time.Instant;
import java.util.Date;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;

@Service
public class JwtService {

    static final String KNOWN_DEV_SECRET = "Y3RmLWRldi1zZWNyZXQta2V5LWNoYW5nZS1tZS1iZWZvcmUtcHJvZA==";
    private static final int MIN_SECRET_KEY_BYTES = 32;

    private final SecretKey signingKey;
    private final long accessTokenTtl;

    public JwtService(
            @Value("${app.security.jwt.secret}") String jwtSecret,
            @Value("${app.security.jwt.access-token-ttl}") long accessTokenTtl,
            Environment environment
    ) {
        if (jwtSecret == null || jwtSecret.isBlank()) {
            throw new IllegalStateException("JWT_SECRET must not be blank");
        }
        String trimmedSecret = jwtSecret.trim();
        if (KNOWN_DEV_SECRET.equals(trimmedSecret) && environment != null && environment.acceptsProfiles(Profiles.of("prod"))) {
            throw new IllegalStateException(
                    "JWT_SECRET equals the publicly known dev default; set a unique secret (openssl rand -base64 48) for the prod profile");
        }
        final byte[] keyBytes;
        try {
            keyBytes = Decoders.BASE64.decode(trimmedSecret);
        } catch (RuntimeException ex) {
            throw new IllegalStateException(
                    "JWT_SECRET must be valid standard Base64 encoding at least 32 bytes (256 bits)", ex);
        }
        if (keyBytes.length < MIN_SECRET_KEY_BYTES) {
            throw new IllegalStateException(
                    "JWT_SECRET decoded key length is " + keyBytes.length + " bytes; at least "
                            + MIN_SECRET_KEY_BYTES + " bytes (256 bits) are required for HMAC-SHA256");
        }
        this.signingKey = Keys.hmacShaKeyFor(keyBytes);
        this.accessTokenTtl = accessTokenTtl;
    }

    public String generateAccessToken(User user) {
        Map<String, Object> claims = new HashMap<>();
        if (user.getRole() != null) {
            claims.put("role", user.getRole().name());
        }
        if (user.getId() != null) {
            claims.put("uid", user.getId().toString());
        }
        if (user.getUsername() != null) {
            claims.put("username", user.getUsername());
        }
        if (user.getPasswordChangedAt() != null) {
            claims.put("pwdv", user.getPasswordChangedAt().toEpochMilli());
        }
        String subject = user.getId() != null ? user.getId().toString() : user.getUsername();
        return generateToken(claims, subject, accessTokenTtl);
    }

    public Optional<UUID> extractUserId(String token) {
        Claims claims = extractAllClaims(token);
        Object uidClaim = claims.get("uid");
        if (uidClaim instanceof String uidStr && !uidStr.isBlank()) {
            UUID parsed = tryParseUuid(uidStr);
            if (parsed != null) {
                return Optional.of(parsed);
            }
        }
        String subject = claims.getSubject();
        return Optional.ofNullable(tryParseUuid(subject));
    }

    public String extractUsername(String token) {
        Claims claims = extractAllClaims(token);
        Object usernameClaim = claims.get("username");
        if (usernameClaim instanceof String username && !username.isBlank()) {
            return username;
        }
        return claims.getSubject();
    }

    public boolean isTokenValid(String token, UserDetails userDetails) {
        Claims claims = extractAllClaims(token);
        Date expiration = claims.getExpiration();
        if (expiration == null || expiration.before(new Date())) {
            return false;
        }
        if (userDetails instanceof User user && user.getId() != null) {
            UUID tokenUserId = null;
            Object uidClaim = claims.get("uid");
            if (uidClaim instanceof String uidStr) {
                tokenUserId = tryParseUuid(uidStr);
            }
            if (tokenUserId == null) {
                tokenUserId = tryParseUuid(claims.getSubject());
            }
            if (tokenUserId != null) {
                if (!user.getId().equals(tokenUserId)) {
                    return false;
                }
                return tokenMatchesPasswordVersion(claims, user);
            }
        }
        if (userDetails instanceof User user) {
            if (!tokenMatchesPasswordVersion(claims, user)) {
                return false;
            }
        }
        String username = extractUsernameFromClaims(claims);
        return username != null && username.equalsIgnoreCase(userDetails.getUsername());
    }

    private static boolean tokenMatchesPasswordVersion(Claims claims, User user) {
        Instant passwordChangedAt = user.getPasswordChangedAt();
        if (passwordChangedAt == null) {
            return true;
        }
        Object pwdvClaim = claims.get("pwdv");
        if (!(pwdvClaim instanceof Number pwdv)) {
            return false;
        }
        return pwdv.longValue() == passwordChangedAt.toEpochMilli();
    }

    public Optional<Instant> extractExpiration(String token) {
        Claims claims = extractAllClaims(token);
        Date expiration = claims.getExpiration();
        return expiration != null ? Optional.of(expiration.toInstant()) : Optional.empty();
    }

    public long getAccessTokenTtl() {
        return accessTokenTtl;
    }

    private String extractUsernameFromClaims(Claims claims) {
        Object usernameClaim = claims.get("username");
        if (usernameClaim instanceof String u && !u.isBlank()) {
            return u;
        }
        return claims.getSubject();
    }

    private static UUID tryParseUuid(String raw) {
        if (raw == null || raw.length() != 36) {
            return null;
        }
        try {
            return UUID.fromString(raw);
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }

    private String generateToken(Map<String, Object> extraClaims, String subject, long ttlMillis) {
        Instant now = Instant.now();
        return Jwts.builder()
                .claims(extraClaims)
                .subject(subject)
                .issuedAt(Date.from(now))
                .expiration(Date.from(now.plusMillis(ttlMillis)))
                .signWith(signingKey)
                .compact();
    }

    public <T> T extractClaim(String token, Function<Claims, T> resolver) {
        Claims claims = extractAllClaims(token);
        return resolver.apply(claims);
    }

    private Claims extractAllClaims(String token) {
        return Jwts.parser()
                .verifyWith(signingKey)
                .build()
                .parseSignedClaims(token)
                .getPayload();
    }
}
