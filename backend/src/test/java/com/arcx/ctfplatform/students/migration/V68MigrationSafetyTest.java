package com.arcx.ctfplatform.students.migration;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class V68MigrationSafetyTest {

    private static final Path MIGRATION_PATH = Path.of(
            "src/main/resources/db/migration/V68__create_student_lab_history.sql"
    );

    private String readMigration() throws IOException {
        assertThat(MIGRATION_PATH)
                .as("Migration V68__create_student_lab_history.sql must exist")
                .exists();
        return Files.readString(MIGRATION_PATH, StandardCharsets.UTF_8);
    }

    @Test
    @DisplayName("V68 creates student_lab_history table and required indexes")
    void createsTableAndIndexes() throws IOException {
        String sql = readMigration();
        assertThat(sql).contains("CREATE TABLE IF NOT EXISTS student_lab_history");
        assertThat(sql).contains("idx_student_lab_history_student_lab");
        assertThat(sql).contains("idx_student_lab_history_student_created");
        assertThat(sql).contains("student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE");
        assertThat(sql).contains("CHECK (lab_number BETWEEN 1 AND 8)");
    }

    @Test
    @DisplayName("V68 isolates all 7 game backfill blocks in separate EXCEPTION WHEN OTHERS savepoints")
    void isolatesAllSevenBackfillBlocks() throws IOException {
        String sql = readMigration();

        Matcher matcher = Pattern.compile("EXCEPTION\\s+WHEN\\s+OTHERS\\s+THEN", Pattern.CASE_INSENSITIVE).matcher(sql);
        int count = 0;
        while (matcher.find()) {
            count++;
        }
        assertThat(count).isEqualTo(7);

        List<String> tables = List.of(
                "lottery_spins",
                "blackjack_rounds",
                "roulette_spins",
                "slot_rounds",
                "crash_rounds",
                "ctf_drop_openings",
                "poker_ledger"
        );
        for (String table : tables) {
            assertThat(sql).contains("to_regclass('public." + table + "') IS NOT NULL");
            assertThat(sql).contains("INNER JOIN students s ON s.id = ");
        }
        assertThat(sql).contains("jsonb_typeof(");
        assertThat(sql).contains("jsonb_array_elements(");
    }

    @Test
    @DisplayName("V68 validates regex before casts and subtracts transfers sum for DistributableRound tables")
    void validatesRegexAndSubtractsTransfers() throws IOException {
        String sql = readMigration();

        assertThat(sql).contains("^[1-8]$");
        assertThat(sql).contains("^-?[0-9]+(\\.[0-9]+)?$");
        assertThat(sql).contains("total_delta");

        // All 4 distributable round tables must subtract transfers sum from main slot delta
        assertThat(sql).contains("r.delta - COALESCE(");
        assertThat(sql).contains("r.total_delta - COALESCE(");
        assertThat(sql).contains("COALESCE(sum(");
        assertThat(sql).contains("actor_name");
        assertThat(sql).contains("'Система'");
    }
}
