package com.arcx.ctfplatform.messaging;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

@Component
public class BridgeConfig {
    static final String SECRET_PATTERN = "^[A-Za-z0-9_+=/.-]{32,128}$";
    static final String USERNAME_PATTERN = "(?i)[a-z0-9_]{2,29}bot";

    @Value("${CHAT_BRIDGE_SECRET:}")
    private String secret;
    @Value("${CHAT_BOT_USERNAME:}")
    private String username;
    @Value("${CHAT_SERVER_BOT:false}")
    private boolean managed;

    String username() {
        return username;
    }

    public boolean hasSecret() {
        return secret != null && secret.matches(SECRET_PATTERN);
    }

    public boolean hasPinnedUsername() {
        return username != null && !username.isBlank() && username.matches(USERNAME_PATTERN);
    }

    public boolean configured() {
        if (!hasSecret()) {
            return false;
        }
        if (managed) {
            return username == null || username.isBlank() || hasPinnedUsername();
        }
        return hasPinnedUsername();
    }

    public boolean isAuthenticated(String key) {
        return configured()
                && key != null
                && MessageDigest.isEqual(
                        secret.getBytes(StandardCharsets.UTF_8),
                        key.getBytes(StandardCharsets.UTF_8)
                );
    }

    void authenticate(String key) {
        if (!isAuthenticated(key)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Доступ запрещён");
        }
    }
}
