package com.arcx.ctfplatform.support.crypto;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class AiSecretCipherTest {

    @Test
    void encryptsAndDecryptsRoundTripWithUniqueIv() {
        AiSecretCipher cipher = new AiSecretCipher("", "test-jwt-secret-value-for-derivation");
        String first = cipher.encrypt("sk-or-v1-secret-123456");
        String second = cipher.encrypt("sk-or-v1-secret-123456");
        assertTrue(first.startsWith("v1:"));
        assertNotEquals(first, second);
        assertEquals("sk-or-v1-secret-123456", cipher.decrypt(first));
    }

    @Test
    void usesExplicitEncryptionKeyWhenProvided() {
        AiSecretCipher explicit = new AiSecretCipher("my-dedicated-ai-key", "jwt-secret");
        AiSecretCipher fallback = new AiSecretCipher("", "jwt-secret");
        String encrypted = explicit.encrypt("AIzaSySecretKey1234");
        assertEquals("AIzaSySecretKey1234", explicit.decrypt(encrypted));
        assertThrows(IllegalStateException.class, () -> fallback.decrypt(encrypted));
    }

    @Test
    void masksLongAndShortKeysSafely() {
        AiSecretCipher cipher = new AiSecretCipher("", "jwt");
        assertEquals("sk-o...5678", cipher.mask("sk-or-v1-12345678"));
        assertEquals("****", cipher.mask("shortkey"));
        assertNull(cipher.mask("   "));
    }
}
