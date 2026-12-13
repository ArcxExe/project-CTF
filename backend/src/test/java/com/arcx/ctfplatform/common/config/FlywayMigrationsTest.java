package com.arcx.ctfplatform.common.config;

import org.flywaydb.core.api.MigrationVersion;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;

import java.io.IOException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class FlywayMigrationsTest {

    private static final Pattern VERSIONED_MIGRATION_PATTERN =
            Pattern.compile("^V([0-9]+(?:[._][0-9]+)*)__(.+)\\.sql$");

    @Test
    void allVersionedMigrationsHaveValidNamesAndUniqueVersions() throws IOException {
        PathMatchingResourcePatternResolver resolver = new PathMatchingResourcePatternResolver();
        Resource[] resources = resolver.getResources("classpath*:db/migration/*.sql");

        Set<String> filenames = new TreeSet<>();
        for (Resource resource : resources) {
            String filename = resource.getFilename();
            if (filename != null) {
                filenames.add(filename);
            }
        }

        assertFalse(filenames.isEmpty(), "Expected Flyway SQL migrations under classpath:db/migration");

        Map<MigrationVersion, List<String>> versions = new LinkedHashMap<>();
        List<String> invalidNames = new ArrayList<>();

        for (String filename : filenames) {
            Matcher matcher = VERSIONED_MIGRATION_PATTERN.matcher(filename);
            if (!matcher.matches()) {
                invalidNames.add(filename);
                continue;
            }
            MigrationVersion version = MigrationVersion.fromVersion(matcher.group(1));
            versions.computeIfAbsent(version, ignored -> new ArrayList<>()).add(filename);
        }

        assertTrue(invalidNames.isEmpty(), "Invalid Flyway migration filenames: " + invalidNames);

        List<String> duplicates = new ArrayList<>();
        for (Map.Entry<MigrationVersion, List<String>> entry : versions.entrySet()) {
            if (entry.getValue().size() > 1) {
                duplicates.add("version " + entry.getKey() + ": " + entry.getValue());
            }
        }

        assertTrue(duplicates.isEmpty(), "Duplicate Flyway migration versions found: " + duplicates);
    }
}
