package com.arcx.ctfplatform.common.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

class FlagHashServiceTest {

    private static final String JWT_SECRET =
            "Y3RmLWRldi1zZWNyZXQta2V5LWNoYW5nZS1tZS1iZWZvcmUtcHJvZA==";

    private final FlagHashService service = new FlagHashService(
            "test-pepper",
            JWT_SECRET,
            new MockEnvironment()
    );

    @Test
    void hashesAndMatchesNormalizedFlags() {
        String hash = service.hash("  CTF{demo}  ");
        assertThat(hash).startsWith(FlagHashService.HASH_PREFIX);
        assertThat(service.matches("CTF{demo}", hash)).isTrue();
        assertThat(service.matches("CTF{other}", hash)).isFalse();
    }

    @Test
    void stillMatchesLegacyPlaintextThenRecognizesHash() {
        assertThat(service.matches("plain-flag", "plain-flag")).isTrue();
        assertThat(service.isHashed(service.hashIfNeeded("plain-flag"))).isTrue();
    }

    @Test
    void requiresDistinctPepperInProdProfile() {
        MockEnvironment prod = new MockEnvironment();
        prod.setActiveProfiles("prod");
        assertThatThrownBy(() -> new FlagHashService("", JWT_SECRET, prod))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("FLAG_PEPPER");
    }
}
