package com.arcx.ctfplatform.common.storage;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.util.ReflectionTestUtils;

class FileStorageServiceTest {

    @TempDir
    Path uploadDir;

    private FileStorageService storageService;

    @BeforeEach
    void setUp() {
        storageService = new FileStorageService();
        ReflectionTestUtils.setField(storageService, "uploadDir", uploadDir.toString());
    }

    @Test
    void storesPdfWhoseContentMatchesTheExtension() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", "report.pdf", "application/pdf", "%PDF-1.4\n".getBytes(StandardCharsets.US_ASCII));

        String stored = storageService.storeFile(file);

        assertThat(Files.readString(Path.of(stored))).startsWith("%PDF-1.4");
    }

    @Test
    void storesPlainText() {
        MockMultipartFile file = new MockMultipartFile(
                "file", "notes.txt", "text/plain", "Отчёт готов\n".getBytes(StandardCharsets.UTF_8));

        assertThat(storageService.storeFile(file)).endsWith(".txt");
    }

    @Test
    void rejectsExecutableRenamedToPdf() {
        MockMultipartFile file = new MockMultipartFile(
                "file", "report.pdf", "application/pdf", new byte[] {'M', 'Z', 0, 0, 1});

        assertThatThrownBy(() -> storageService.storeFile(file))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("File content does not match its extension");
    }

    @Test
    void rejectsTextThatContainsBinaryData() {
        MockMultipartFile file = new MockMultipartFile(
                "file", "notes.txt", "text/plain", new byte[] {'o', 'k', 0, 'x'});

        assertThatThrownBy(() -> storageService.storeFile(file))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("File content does not match its extension");
    }

    @Test
    void rejectsArchiveThatContainsAnExecutable() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", "work.zip", "application/zip", zipWithEntry("run.exe", new byte[] {'M', 'Z'}));

        assertThatThrownBy(() -> storageService.storeFile(file))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Archive contains a forbidden entry");
        try (var leftover = Files.list(uploadDir)) {
            assertThat(leftover.toList()).isEmpty();
        }
    }

    @Test
    void rejectsArchiveEntryThatEscapesTheDirectory() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", "work.zip", "application/zip", zipWithEntry("../secret.txt", "x".getBytes(StandardCharsets.UTF_8)));

        assertThatThrownBy(() -> storageService.storeFile(file))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Archive contains a forbidden entry");
    }

    @Test
    void rejectsOversizedUpload() {
        byte[] body = new byte[(int) FileStorageService.MAX_FILE_BYTES + 1];
        body[0] = '%';
        body[1] = 'P';
        body[2] = 'D';
        body[3] = 'F';
        body[4] = '-';
        MockMultipartFile file = new MockMultipartFile("file", "big.pdf", "application/pdf", body);

        assertThatThrownBy(() -> storageService.storeFile(file))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Uploaded file is too large");
    }

    private static byte[] zipWithEntry(String name, byte[] content) throws Exception {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(output)) {
            zip.putNextEntry(new ZipEntry(name));
            zip.write(content);
            zip.closeEntry();
        }
        return output.toByteArray();
    }
}
