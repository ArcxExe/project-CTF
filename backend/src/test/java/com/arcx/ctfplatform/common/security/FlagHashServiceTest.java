package com.arcx.ctfplatform.common.security;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class FlagHashServiceTest {

    private final FlagHashService service = new FlagHashService(
            "test-pepper",
            "Y3RmLWRldi1zZWNyZXQta2V5LWNoYW5nZS1tZS1iZWZvcmUtcHJvZA=="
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
}
