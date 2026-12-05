package com.arcx.ctfplatform.common.storage;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

@Service
public class FileStorageService {

    static final long MAX_FILE_BYTES = 10L * 1024 * 1024;
    private static final int MAX_STORED_NAME_LENGTH = 80;
    private static final int ZIP_MAX_ENTRIES = 100;
    private static final long ZIP_MAX_UNCOMPRESSED_BYTES = 100L * 1024 * 1024;

    private static final Set<String> ALLOWED_EXTENSIONS = Set.of(".pdf", ".zip", ".txt");
    private static final Set<String> BLOCKED_ARCHIVE_EXTENSIONS = Set.of(
            ".exe", ".dll", ".bat", ".cmd", ".com", ".scr", ".msi", ".ps1", ".vbs", ".hta"
    );

    @Value("${app.storage.upload-dir:/app/uploads}")
    private String uploadDir;

    public String storeFile(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Uploaded file cannot be empty");
        }
        if (file.getSize() > MAX_FILE_BYTES) {
            throw new IllegalArgumentException("Uploaded file is too large");
        }

        String sanitizedBaseName = sanitizeFileName(file.getOriginalFilename());
        String extension = allowedExtension(sanitizedBaseName);
        if (extension == null) {
            throw new IllegalArgumentException("Unsupported file extension. Allowed extensions: .pdf, .zip, .txt");
        }
        sanitizedBaseName = truncateFileName(sanitizedBaseName, extension);

        Path temp = null;
        boolean stored = false;
        try {
            Path dir = Paths.get(uploadDir).toAbsolutePath().normalize();
            Files.createDirectories(dir);

            temp = Files.createTempFile(dir, "upload-", ".part");
            long written = copyWithLimit(file.getInputStream(), temp, MAX_FILE_BYTES);
            if (written == 0) {
                throw new IllegalArgumentException("Uploaded file cannot be empty");
            }

            validateContent(temp, extension);

            String filename = UUID.randomUUID() + "_" + sanitizedBaseName;
            Path targetLocation = dir.resolve(filename).normalize();
            if (!targetLocation.startsWith(dir)) {
                throw new IllegalArgumentException("Invalid file path");
            }

            Files.move(temp, targetLocation, StandardCopyOption.REPLACE_EXISTING);
            stored = true;
            return targetLocation.toString();
        } catch (IllegalArgumentException ex) {
            throw ex;
        } catch (IOException ex) {
            throw new RuntimeException("Could not store file", ex);
        } finally {
            if (temp != null && !stored) {
                try {
                    Files.deleteIfExists(temp);
                } catch (IOException ignored) {
                    // The rejected upload must not stay on disk.
                }
            }
        }
    }

    public Path resolveFile(String storedFileName) {
        if (storedFileName == null || storedFileName.isBlank() || storedFileName.contains("..")) {
            throw new IllegalArgumentException("Invalid file path");
        }
        Path dir = Paths.get(uploadDir).toAbsolutePath().normalize();
        String baseName = Paths.get(storedFileName).getFileName().toString();
        Path resolved = dir.resolve(baseName).normalize();
        if (!resolved.startsWith(dir)) {
            throw new IllegalArgumentException("Invalid file path");
        }
        return resolved;
    }

    /**
     * Best-effort removal of a stored file; never throws.
     */
    public void deleteQuietly(String storedFileName) {
        try {
            Files.deleteIfExists(resolveFile(storedFileName));
        } catch (Exception ex) {
            org.slf4j.LoggerFactory.getLogger(FileStorageService.class)
                    .warn("Could not delete stored file {}: {}", storedFileName, ex.getMessage());
        }
    }

    private static String sanitizeFileName(String originalFilename) {
        if (originalFilename == null || originalFilename.isBlank()) {
            throw new IllegalArgumentException("Invalid file name");
        }
        return Paths.get(originalFilename).getFileName().toString()
                .replaceAll("[^a-zA-Z0-9._-]", "_");
    }

    private static String allowedExtension(String fileName) {
        String lowerName = fileName.toLowerCase(Locale.ROOT);
        for (String extension : ALLOWED_EXTENSIONS) {
            if (lowerName.endsWith(extension) && lowerName.length() > extension.length()) {
                return extension;
            }
        }
        return null;
    }

    private static String truncateFileName(String fileName, String extension) {
        if (fileName.length() <= MAX_STORED_NAME_LENGTH) {
            return fileName;
        }
        int baseLength = MAX_STORED_NAME_LENGTH - extension.length();
        return fileName.substring(0, baseLength) + extension;
    }

    private static long copyWithLimit(InputStream input, Path target, long maxBytes) throws IOException {
        try (InputStream in = input; OutputStream out = Files.newOutputStream(target)) {
            byte[] buffer = new byte[8192];
            long total = 0;
            int read;
            while ((read = in.read(buffer)) != -1) {
                total += read;
                if (total > maxBytes) {
                    throw new IllegalArgumentException("Uploaded file is too large");
                }
                out.write(buffer, 0, read);
            }
            return total;
        }
    }

    private static void validateContent(Path stored, String extension) throws IOException {
        byte[] prefix = readPrefix(stored, 8);
        switch (extension) {
            case ".pdf" -> {
                if (!startsWith(prefix, new byte[] {'%', 'P', 'D', 'F', '-'})) {
                    throw new IllegalArgumentException("File content does not match its extension");
                }
            }
            case ".zip" -> {
                if (!isZipMagic(prefix)) {
                    throw new IllegalArgumentException("File content does not match its extension");
                }
                validateZip(stored);
            }
            case ".txt" -> validateText(stored, prefix);
            default -> throw new IllegalArgumentException("Unsupported file extension. Allowed extensions: .pdf, .zip, .txt");
        }
    }

    private static void validateText(Path stored, byte[] prefix) throws IOException {
        if (startsWith(prefix, new byte[] {'%', 'P', 'D', 'F', '-'})
                || isZipMagic(prefix)
                || startsWith(prefix, new byte[] {'M', 'Z'})
                || startsWith(prefix, new byte[] {0x7f, 'E', 'L', 'F'})) {
            throw new IllegalArgumentException("File content does not match its extension");
        }
        try (InputStream in = Files.newInputStream(stored)) {
            byte[] buffer = new byte[8192];
            int read;
            while ((read = in.read(buffer)) != -1) {
                for (int i = 0; i < read; i++) {
                    if (buffer[i] == 0) {
                        throw new IllegalArgumentException("File content does not match its extension");
                    }
                }
            }
        }
    }

    private static void validateZip(Path stored) {
        try (ZipFile zipFile = new ZipFile(stored.toFile())) {
            int entries = 0;
            long uncompressed = 0;
            var enumeration = zipFile.entries();
            while (enumeration.hasMoreElements()) {
                ZipEntry entry = enumeration.nextElement();
                entries++;
                if (entries > ZIP_MAX_ENTRIES) {
                    throw new IllegalArgumentException("Archive is too large when unpacked");
                }
                if (isUnsafeZipName(entry.getName()) || hasBlockedArchiveExtension(entry.getName())) {
                    throw new IllegalArgumentException("Archive contains a forbidden entry");
                }
                long size = entry.getSize();
                if (size < 0) {
                    throw new IllegalArgumentException("Archive contains a forbidden entry");
                }
                uncompressed += size;
                if (uncompressed > ZIP_MAX_UNCOMPRESSED_BYTES) {
                    throw new IllegalArgumentException("Archive is too large when unpacked");
                }
            }
        } catch (IllegalArgumentException ex) {
            throw ex;
        } catch (IOException ex) {
            throw new IllegalArgumentException("File content does not match its extension");
        }
    }

    private static boolean isUnsafeZipName(String name) {
        if (name == null || name.isBlank()) {
            return true;
        }
        String normalized = name.replace('\\', '/');
        return normalized.startsWith("/")
                || normalized.startsWith("../")
                || normalized.contains("/../")
                || normalized.contains(":")
                || normalized.equals("..")
                || normalized.endsWith("/..");
    }

    private static boolean hasBlockedArchiveExtension(String name) {
        String normalized = name.replace('\\', '/');
        if (normalized.endsWith("/")) {
            return false;
        }
        int slash = normalized.lastIndexOf('/');
        String baseName = slash >= 0 ? normalized.substring(slash + 1) : normalized;
        String lowerName = baseName.toLowerCase(Locale.ROOT);
        return BLOCKED_ARCHIVE_EXTENSIONS.stream().anyMatch(lowerName::endsWith);
    }

    private static boolean isZipMagic(byte[] prefix) {
        return startsWith(prefix, new byte[] {'P', 'K', 3, 4})
                || startsWith(prefix, new byte[] {'P', 'K', 5, 6})
                || startsWith(prefix, new byte[] {'P', 'K', 7, 8});
    }

    private static boolean startsWith(byte[] value, byte[] expected) {
        if (value.length < expected.length) {
            return false;
        }
        for (int i = 0; i < expected.length; i++) {
            if (value[i] != expected[i]) {
                return false;
            }
        }
        return true;
    }

    private static byte[] readPrefix(Path file, int length) throws IOException {
        byte[] buffer = new byte[length];
        try (InputStream in = Files.newInputStream(file)) {
            int read = in.read(buffer);
            if (read <= 0) {
                return new byte[0];
            }
            if (read == buffer.length) {
                return buffer;
            }
            byte[] actual = new byte[read];
            System.arraycopy(buffer, 0, actual, 0, read);
            return actual;
        }
    }
}
