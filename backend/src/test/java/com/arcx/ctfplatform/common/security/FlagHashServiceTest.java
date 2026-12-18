package com.arcx.ctfplatform.common.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

class FlagHashServiceTest {

    private static final String TEST_JWT_SECRET = "Y3RmLWRldi1zZWNyZXQta2V5LWNoYW5nZS1tZS1iZWZvcmUtcHJvZA==";

    private final FlagHashService service = new FlagHashService("test-pepper", TEST_JWT_SECRET);

    @Test
    void hashesAndMatchesNormalizedFlags() {
        String hash = service.hash("  CTF{demo}  ");
        assertThat(hash).startsWith(FlagHashService.HASH_PREFIX);
        assertThat(service.isHashed(hash)).isTrue();
        assertThat(service.matches("CTF{demo}", hash)).isTrue();
        assertThat(service.matches("CTF{other}", hash)).isFalse();
        assertThat(service.matches(null, hash)).isFalse();
    }

    @Test
    void stillMatchesLegacyPlaintextThenRecognizesHash() {
        assertThat(service.matches("plain-flag", "plain-flag")).isTrue();
        assertThat(service.matches("  plain-flag  ", "plain-flag")).isTrue();
        assertThat(service.matches("wrong-flag", "plain-flag")).isFalse();
        String hashed = service.hashIfNeeded("plain-flag");
        assertThat(service.isHashed(hashed)).isTrue();
        assertThat(service.hashIfNeeded(hashed)).isEqualTo(hashed);
    }

    @Test
    void derivesDomainSeparatedPepperWhenFlagPepperIsBlank() {
        FlagHashService derived = new FlagHashService("", TEST_JWT_SECRET);
        String derivedHash = derived.hash("CTF{demo}");
        String explicitHash = service.hash("CTF{demo}");

        assertThat(derivedHash).startsWith(FlagHashService.HASH_PREFIX);
        assertThat(derivedHash).isNotEqualTo(explicitHash);
        assertThat(derived.matches("CTF{demo}", derivedHash)).isTrue();
    }

    @Test
    void requiresDistinctPepperInProdProfile() {
        MockEnvironment prod = new MockEnvironment();
        prod.setActiveProfiles("prod");

        assertThatThrownBy(() -> new FlagHashService("", TEST_JWT_SECRET, prod))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("FLAG_PEPPER");

        assertThatThrownBy(() -> new FlagHashService(TEST_JWT_SECRET, TEST_JWT_SECRET, prod))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("different from JWT_SECRET");

        FlagHashService validProd = new FlagHashService("distinct-prod-flag-pepper", "another-prod-jwt-secret", prod);
        assertThat(validProd.matches("CTF{prod}", validProd.hash("CTF{prod}"))).isTrue();
    }
}
