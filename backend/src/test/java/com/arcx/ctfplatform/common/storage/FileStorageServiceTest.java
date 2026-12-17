package com.arcx.ctfplatform.common.storage;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.multipart.MultipartFile;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class FileStorageServiceTest {

    @TempDir
    Path tempDir;

    private FileStorageService fileStorageService;

    @BeforeEach
    void setUp() {
        fileStorageService = new FileStorageService();
        ReflectionTestUtils.setField(fileStorageService, "uploadDir", tempDir.toString());
    }

    @Test
    @DisplayName("storeMaterialFile stores PDF with Cyrillic display name in materials/ subdir")
    void storeMaterialPdfWithCyrillicName() {
        MockMultipartFile file = new MockMultipartFile(
                "file",
                "Лекция 1. Введение.pdf",
                "application/octet-stream",
                "%PDF-1.4 content".getBytes(StandardCharsets.UTF_8)
        );

        FileStorageService.StoredMaterialFile stored = fileStorageService.storeMaterialFile(file);

        assertThat(stored.storedPath()).startsWith("materials/");
        assertThat(stored.storedPath()).endsWith(".pdf");
        assertThat(stored.originalFilename()).isEqualTo("Лекция 1. Введение.pdf");
        assertThat(stored.contentType()).isEqualTo("application/pdf");
        assertThat(stored.viewable()).isTrue();
        assertThat(stored.previewType()).isEqualTo("PDF");
        assertThat(stored.fileSize()).isEqualTo("%PDF-1.4 content".length());

        Path resolved = fileStorageService.resolveMaterialFile(stored.storedPath());
        assertThat(Files.exists(resolved)).isTrue();
    }

    @Test
    @DisplayName("storeMaterialFile handles PPTX and .tar.gz as download-only")
    void storeMaterialPptxAndTarGz() {
        MockMultipartFile pptx = new MockMultipartFile(
                "file",
                "slides.pptx",
                "application/octet-stream",
                minimalZipBytes("slides/slide1.xml")
        );
        FileStorageService.StoredMaterialFile storedPptx = fileStorageService.storeMaterialFile(pptx);
        assertThat(storedPptx.viewable()).isFalse();
        assertThat(storedPptx.previewType()).isEqualTo("NONE");
        assertThat(storedPptx.contentType())
                .isEqualTo("application/vnd.openxmlformats-officedocument.presentationml.presentation");

        MockMultipartFile tarGz = new MockMultipartFile(
                "file",
                "lab-files.tar.gz",
                "application/octet-stream",
                new byte[]{(byte) 0x1f, (byte) 0x8b, 0x08, 0x00, 0x00}
        );
        FileStorageService.StoredMaterialFile storedTarGz = fileStorageService.storeMaterialFile(tarGz);
        assertThat(storedTarGz.storedPath()).endsWith(".tar.gz");
        assertThat(storedTarGz.contentType()).isEqualTo("application/gzip");
        assertThat(storedTarGz.viewable()).isFalse();
    }

    @Test
    @DisplayName("storeMaterialFile rejects dangerous extensions, empty files, and >50MB files")
    void rejectsDangerousOrInvalidFiles() {
        for (String badName : new String[]{"payload.html", "xss.svg", "script.js", "run.exe"}) {
            MockMultipartFile bad = new MockMultipartFile("file", badName, "text/plain", new byte[]{1, 2});
            assertThatThrownBy(() -> fileStorageService.storeMaterialFile(bad))
                    .isInstanceOf(IllegalArgumentException.class)
                    .hasMessage("Unsupported material file extension");
        }

        MockMultipartFile empty = new MockMultipartFile("file", "empty.pdf", "application/pdf", new byte[0]);
        assertThatThrownBy(() -> fileStorageService.storeMaterialFile(empty))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Uploaded file cannot be empty");

        MultipartFile oversized = mock(MultipartFile.class);
        when(oversized.isEmpty()).thenReturn(false);
        when(oversized.getSize()).thenReturn(FileStorageService.MAX_MATERIAL_FILE_SIZE_BYTES + 1);
        assertThatThrownBy(() -> fileStorageService.storeMaterialFile(oversized))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Material file exceeds maximum size of 50 MB");
    }

    @Test
    @DisplayName("resolveMaterialFile rejects path traversal and non-materials paths")
    void resolveMaterialFileRejectsTraversal() {
        assertThatThrownBy(() -> fileStorageService.resolveMaterialFile("../secret.pdf"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Invalid file path");
        assertThatThrownBy(() -> fileStorageService.resolveMaterialFile("/etc/passwd"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Invalid file path");
        assertThatThrownBy(() -> fileStorageService.resolveMaterialFile("materials/../../foo.pdf"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Invalid file path");
        assertThatThrownBy(() -> fileStorageService.resolveMaterialFile("other/foo.pdf"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Invalid file path");
    }

    @Test
    @DisplayName("deleteMaterialQuietly removes existing file and ignores missing/invalid paths")
    void deleteMaterialQuietlyBehavior() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", "notes.md", "text/markdown", "# Title".getBytes(StandardCharsets.UTF_8)
        );
        FileStorageService.StoredMaterialFile stored = fileStorageService.storeMaterialFile(file);
        Path resolved = fileStorageService.resolveMaterialFile(stored.storedPath());
        assertThat(Files.exists(resolved)).isTrue();

        fileStorageService.deleteMaterialQuietly(stored.storedPath());
        assertThat(Files.exists(resolved)).isFalse();

        // Should not throw on missing or invalid paths
        fileStorageService.deleteMaterialQuietly("materials/nonexistent.md");
        fileStorageService.deleteMaterialQuietly("../bad.md");
    }

    @Test
    @DisplayName("storeFile accepts valid PDF and rejects disguised, traversal, or oversized uploads")
    void storeFileCtfValidation() throws Exception {
        MockMultipartFile pdf = new MockMultipartFile(
                "file",
                "writeup.pdf",
                "application/pdf",
                "%PDF-1.4 flag{test}".getBytes(StandardCharsets.UTF_8)
        );
        String storedPath = fileStorageService.storeFile(pdf);
        assertThat(Files.exists(Path.of(storedPath))).isTrue();

        byte[] exePayload = new byte[]{'M', 'Z', (byte) 0x90, 0x00, 0x03};
        MockMultipartFile fakePdf = new MockMultipartFile(
                "file", "report.pdf", "application/pdf", exePayload
        );
        assertThatThrownBy(() -> fileStorageService.storeFile(fakePdf))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Invalid PDF file content");

        byte[] zipWithExe = zipWithEntry("run.exe", exePayload);
        MockMultipartFile badZip = new MockMultipartFile(
                "file", "bundle.zip", "application/zip", zipWithExe
        );
        assertThatThrownBy(() -> fileStorageService.storeFile(badZip))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("ZIP archive contains a disallowed file type: .exe");

        byte[] traversalZip = zipWithEntry("../evil.txt", "hi".getBytes(StandardCharsets.UTF_8));
        MockMultipartFile traversalFile = new MockMultipartFile(
                "file", "traversal.zip", "application/zip", traversalZip
        );
        assertThatThrownBy(() -> fileStorageService.storeFile(traversalFile))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("ZIP archive contains an unsafe entry path");

        byte[] oversized = new byte[(int) FileStorageService.MAX_CTF_FILE_BYTES + 1];
        Arrays.fill(oversized, (byte) 'a');
        MockMultipartFile tooLarge = new MockMultipartFile(
                "file", "big.txt", "text/plain", oversized
        );
        assertThatThrownBy(() -> fileStorageService.storeFile(tooLarge))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Uploaded file exceeds maximum size of 10 MB");
    }

    private static byte[] minimalZipBytes(String entryName) {
        return zipWithEntry(entryName, "hello".getBytes(StandardCharsets.UTF_8));
    }

    private static byte[] zipWithEntry(String entryName, byte[] content) {
        try {
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            try (ZipOutputStream zos = new ZipOutputStream(baos)) {
                ZipEntry entry = new ZipEntry(entryName);
                zos.putNextEntry(entry);
                zos.write(content);
                zos.closeEntry();
            }
            return baos.toByteArray();
        } catch (Exception ex) {
            throw new RuntimeException(ex);
        }
    }
}
