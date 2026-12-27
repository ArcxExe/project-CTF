package com.arcx.ctfplatform.messaging;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import org.springframework.stereotype.Component;

@Component
class BridgeConfig {
    @Value("${CHAT_BRIDGE_SECRET:}")
    private String secret;
    @Value("${CHAT_BOT_USERNAME:}")
    private String username;

    String username() { return username; }

    boolean configured() {
        return secret != null && secret.strip().length() >= 32 && username.matches("(?i)[a-z0-9_]{2,29}bot");
    }

    void authenticate(String key) {
        if (!configured() || key == null || !MessageDigest.isEqual(
                secret.getBytes(StandardCharsets.UTF_8), key.getBytes(StandardCharsets.UTF_8))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Доступ запрещён");
        }
    }
}
