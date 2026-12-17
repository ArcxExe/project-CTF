package com.arcx.ctfplatform.common.storage;

import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

@Service
public class FileStorageService {

    private static final Set<String> ALLOWED_EXTENSIONS = Set.of(".pdf", ".zip", ".txt");

    public static final long MAX_CTF_FILE_BYTES = 10L * 1024L * 1024L;
    public static final long MAX_MATERIAL_FILE_SIZE_BYTES = 50L * 1024L * 1024L;
    public static final String MATERIALS_SUBDIR = "materials";

    private static final int MAX_CTF_ZIP_ENTRIES = 100;
    private static final int MAX_MATERIAL_ZIP_ENTRIES = 2000;
    private static final long MAX_ZIP_UNCOMPRESSED_BYTES = 100L * 1024L * 1024L;
    private static final int IO_BUFFER_SIZE = 8192;

    private static final Set<String> BLOCKED_ZIP_ENTRY_EXTENSIONS = Set.of(
            ".exe", ".dll", ".bat", ".cmd", ".com", ".scr", ".msi", ".ps1", ".vbs", ".hta"
    );

    private static final byte[] PDF_MAGIC = "%PDF-".getBytes(StandardCharsets.US_ASCII);
    private static final byte[] ZIP_MAGIC_PK34 = new byte[]{'P', 'K', 0x03, 0x04};
    private static final byte[] ZIP_MAGIC_PK56 = new byte[]{'P', 'K', 0x05, 0x06};
    private static final byte[] ZIP_MAGIC_PK78 = new byte[]{'P', 'K', 0x07, 0x08};
    private static final byte[] GZIP_MAGIC = new byte[]{(byte) 0x1f, (byte) 0x8b};
    private static final byte[] PNG_MAGIC = new byte[]{(byte) 0x89, 0x50, 0x4e, 0x47};
    private static final byte[] JPEG_MAGIC = new byte[]{(byte) 0xff, (byte) 0xd8, (byte) 0xff};
    private static final byte[] GIF_MAGIC = "GIF8".getBytes(StandardCharsets.US_ASCII);
    private static final byte[] WEBP_RIFF = "RIFF".getBytes(StandardCharsets.US_ASCII);
    private static final byte[] WEBP_MARKER = "WEBP".getBytes(StandardCharsets.US_ASCII);
    private static final byte[] OLE_MAGIC = new byte[]{(byte) 0xd0, (byte) 0xcf, 0x11, (byte) 0xe0};
    private static final byte[] SEVEN_Z_MAGIC = new byte[]{0x37, 0x7a, (byte) 0xbc, (byte) 0xaf, 0x27, 0x1c};
    private static final byte[] RAR_MAGIC = "Rar!".getBytes(StandardCharsets.US_ASCII);
    private static final byte[] PE_MAGIC = new byte[]{'M', 'Z'};
    private static final byte[] ELF_MAGIC = new byte[]{0x7f, 'E', 'L', 'F'};

    public record StoredMaterialFile(
            String storedPath,
            String originalFilename,
            String contentType,
            long fileSize,
            boolean viewable,
            String previewType
    ) {}

    private record MaterialExtensionSpec(String contentType, boolean viewable, String previewType) {}

    private static final Map<String, MaterialExtensionSpec> MATERIAL_EXTENSION_SPECS = buildMaterialSpecs();

    private static Map<String, MaterialExtensionSpec> buildMaterialSpecs() {
        Map<String, MaterialExtensionSpec> specs = new LinkedHashMap<>();
        // Multi-part extension must be checked before single extensions
        specs.put(".tar.gz", new MaterialExtensionSpec("application/gzip", false, "NONE"));

        // Viewable formats
        specs.put(".pdf", new MaterialExtensionSpec("application/pdf", true, "PDF"));
        specs.put(".png", new MaterialExtensionSpec("image/png", true, "IMAGE"));
        specs.put(".jpg", new MaterialExtensionSpec("image/jpeg", true, "IMAGE"));
        specs.put(".jpeg", new MaterialExtensionSpec("image/jpeg", true, "IMAGE"));
        specs.put(".webp", new MaterialExtensionSpec("image/webp", true, "IMAGE"));
        specs.put(".gif", new MaterialExtensionSpec("image/gif", true, "IMAGE"));
        specs.put(".txt", new MaterialExtensionSpec("text/plain; charset=utf-8", true, "TEXT"));
        specs.put(".md", new MaterialExtensionSpec("text/markdown; charset=utf-8", true, "MARKDOWN"));

        // Download-only formats
        specs.put(".docx", new MaterialExtensionSpec(
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document", false, "NONE"));
        specs.put(".doc", new MaterialExtensionSpec("application/msword", false, "NONE"));
        specs.put(".pptx", new MaterialExtensionSpec(
                "application/vnd.openxmlformats-officedocument.presentationml.presentation", false, "NONE"));
        specs.put(".ppt", new MaterialExtensionSpec("application/vnd.ms-powerpoint", false, "NONE"));
        specs.put(".xlsx", new MaterialExtensionSpec(
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", false, "NONE"));
        specs.put(".xls", new MaterialExtensionSpec("application/vnd.ms-excel", false, "NONE"));
        specs.put(".odt", new MaterialExtensionSpec("application/vnd.oasis.opendocument.text", false, "NONE"));
        specs.put(".odp", new MaterialExtensionSpec("application/vnd.oasis.opendocument.presentation", false, "NONE"));
        specs.put(".ods", new MaterialExtensionSpec("application/vnd.oasis.opendocument.spreadsheet", false, "NONE"));
        specs.put(".csv", new MaterialExtensionSpec("text/csv; charset=utf-8", false, "NONE"));
        specs.put(".zip", new MaterialExtensionSpec("application/zip", false, "NONE"));
        specs.put(".7z", new MaterialExtensionSpec("application/x-7z-compressed", false, "NONE"));
        specs.put(".rar", new MaterialExtensionSpec("application/vnd.rar", false, "NONE"));
        specs.put(".gz", new MaterialExtensionSpec("application/gzip", false, "NONE"));
        return Map.copyOf(specs);
    }

    @Value("${app.storage.upload-dir:/app/uploads}")
    private String uploadDir;

    public String storeFile(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Uploaded file cannot be empty");
        }
        if (file.getSize() > MAX_CTF_FILE_BYTES) {
            throw new IllegalArgumentException("Uploaded file exceeds maximum size of 10 MB");
        }
        String originalFilename = file.getOriginalFilename();
        if (originalFilename == null || originalFilename.isBlank()) {
            throw new IllegalArgumentException("Invalid file name");
        }

        String sanitizedBaseName = Paths.get(originalFilename).getFileName().toString()
                .replaceAll("[^a-zA-Z0-9._-]", "_");

        String lowerName = sanitizedBaseName.toLowerCase(Locale.ROOT);
        boolean validExt = ALLOWED_EXTENSIONS.stream().anyMatch(lowerName::endsWith);
        if (!validExt) {
            throw new IllegalArgumentException("Unsupported file extension. Allowed extensions: .pdf, .zip, .txt");
        }

        try {
            Path dir = Paths.get(uploadDir).toAbsolutePath().normalize();
            if (!Files.exists(dir)) {
                Files.createDirectories(dir);
            }

            String filename = UUID.randomUUID().toString() + "_" + sanitizedBaseName;
            Path targetLocation = dir.resolve(filename).normalize();
            if (!targetLocation.startsWith(dir)) {
                throw new IllegalArgumentException("Invalid file path");
            }

            stageValidateAndMove(
                    file,
                    dir,
                    "ctf-upload-",
                    MAX_CTF_FILE_BYTES,
                    "Uploaded file exceeds maximum size of 10 MB",
                    targetLocation,
                    tempFile -> validateCtfFileContent(tempFile, lowerName)
            );

            return targetLocation.toString();
        } catch (IOException ex) {
            throw new RuntimeException("Could not store file", ex);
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
            LoggerFactory.getLogger(FileStorageService.class)
                    .warn("Could not delete stored file {}: {}", storedFileName, ex.getMessage());
        }
    }

    /**
     * Stores an uploaded course material under {@code <uploadDir>/materials}.
     * Preserves a sanitized display filename (including Cyrillic) while writing
     * an ASCII-safe UUID-prefixed name to disk.
     */
    public StoredMaterialFile storeMaterialFile(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Uploaded file cannot be empty");
        }
        if (file.getSize() > MAX_MATERIAL_FILE_SIZE_BYTES) {
            throw new IllegalArgumentException("Material file exceeds maximum size of 50 MB");
        }

        String cleanOriginalFilename = sanitizeDisplayFilename(file.getOriginalFilename());
        String matchedExt = matchMaterialExtension(cleanOriginalFilename);
        if (matchedExt == null) {
            throw new IllegalArgumentException("Unsupported material file extension");
        }

        MaterialExtensionSpec spec = MATERIAL_EXTENSION_SPECS.get(matchedExt);
        cleanOriginalFilename = boundFilenameLength(cleanOriginalFilename, matchedExt, 255);

        String asciiSafe = cleanOriginalFilename.replaceAll("[^a-zA-Z0-9._-]", "_");
        if (!asciiSafe.toLowerCase(Locale.ROOT).endsWith(matchedExt)) {
            asciiSafe = "file" + matchedExt;
        }
        asciiSafe = boundFilenameLength(asciiSafe, matchedExt, 180);

        String diskName = UUID.randomUUID() + "_" + asciiSafe;

        try {
            Path materialsDir = getMaterialsDir();
            if (!Files.exists(materialsDir)) {
                Files.createDirectories(materialsDir);
            }

            Path targetLocation = materialsDir.resolve(diskName).normalize();
            if (!targetLocation.startsWith(materialsDir)) {
                throw new IllegalArgumentException("Invalid file path");
            }

            long writtenSize = stageValidateAndMove(
                    file,
                    materialsDir,
                    "material-upload-",
                    MAX_MATERIAL_FILE_SIZE_BYTES,
                    "Material file exceeds maximum size of 50 MB",
                    targetLocation,
                    tempFile -> validateMaterialFileContent(tempFile, matchedExt)
            );

            return new StoredMaterialFile(
                    MATERIALS_SUBDIR + "/" + diskName,
                    cleanOriginalFilename,
                    spec.contentType(),
                    writtenSize,
                    spec.viewable(),
                    spec.previewType()
            );
        } catch (IOException ex) {
            throw new RuntimeException("Could not store file", ex);
        }
    }

    public Path resolveMaterialFile(String storedPath) {
        if (storedPath == null || storedPath.isBlank()
                || storedPath.contains("..")
                || storedPath.contains("\\")
                || storedPath.startsWith("/")) {
            throw new IllegalArgumentException("Invalid file path");
        }
        String prefix = MATERIALS_SUBDIR + "/";
        if (!storedPath.startsWith(prefix)) {
            throw new IllegalArgumentException("Invalid file path");
        }
        String filePart = storedPath.substring(prefix.length());
        if (filePart.isBlank() || filePart.contains("/")) {
            throw new IllegalArgumentException("Invalid file path");
        }

        Path materialsDir = getMaterialsDir();
        Path resolved = materialsDir.resolve(filePart).normalize();
        if (!resolved.startsWith(materialsDir)) {
            throw new IllegalArgumentException("Invalid file path");
        }
        return resolved;
    }

    /**
     * Best-effort removal of a stored course material file; never throws.
     */
    public void deleteMaterialQuietly(String storedPath) {
        try {
            Files.deleteIfExists(resolveMaterialFile(storedPath));
        } catch (Exception ex) {
            LoggerFactory.getLogger(FileStorageService.class)
                    .warn("Could not delete material file {}: {}", storedPath, ex.getMessage());
        }
    }

    public static boolean isViewableFile(String filename) {
        String ext = matchMaterialExtension(filename);
        if (ext == null) {
            return false;
        }
        MaterialExtensionSpec spec = MATERIAL_EXTENSION_SPECS.get(ext);
        return spec != null && spec.viewable();
    }

    public static String resolvePreviewType(String filename) {
        String ext = matchMaterialExtension(filename);
        if (ext == null) {
            return "NONE";
        }
        MaterialExtensionSpec spec = MATERIAL_EXTENSION_SPECS.get(ext);
        return spec != null ? spec.previewType() : "NONE";
    }

    private Path getMaterialsDir() {
        return Paths.get(uploadDir).toAbsolutePath().normalize().resolve(MATERIALS_SUBDIR).normalize();
    }

    @FunctionalInterface
    private interface FileContentValidator {
        void validate(Path tempFile) throws IOException;
    }

    private static long stageValidateAndMove(
            MultipartFile file,
            Path dir,
            String tempPrefix,
            long maxBytes,
            String sizeErrorMessage,
            Path targetLocation,
            FileContentValidator validator
    ) throws IOException {
        Path tempFile = Files.createTempFile(dir, tempPrefix, ".tmp");
        boolean moved = false;
        try {
            try (InputStream in = file.getInputStream()) {
                Files.copy(in, tempFile, StandardCopyOption.REPLACE_EXISTING);
            }
            long writtenSize = Files.size(tempFile);
            if (writtenSize > maxBytes) {
                throw new IllegalArgumentException(sizeErrorMessage);
            }
            validator.validate(tempFile);
            moveReplacing(tempFile, targetLocation);
            moved = true;
            return writtenSize;
        } finally {
            if (!moved) {
                Files.deleteIfExists(tempFile);
            }
        }
    }

    private static void moveReplacing(Path source, Path target) throws IOException {
        try {
            Files.move(source, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        } catch (AtomicMoveNotSupportedException ex) {
            Files.move(source, target, StandardCopyOption.REPLACE_EXISTING);
        }
    }

    private static void validateCtfFileContent(Path file, String lowerName) throws IOException {
        if (lowerName.endsWith(".pdf")) {
            requireMagic(file, PDF_MAGIC, "Invalid PDF file content");
        } else if (lowerName.endsWith(".zip")) {
            requireZipMagic(file);
            validateZipArchiveSafety(file, MAX_CTF_ZIP_ENTRIES);
        } else if (lowerName.endsWith(".txt")) {
            validateTextFileContent(file, "Invalid text file content");
        } else {
            throw new IllegalArgumentException("Unsupported file extension. Allowed extensions: .pdf, .zip, .txt");
        }
    }

    private static void validateMaterialFileContent(Path file, String matchedExt) throws IOException {
        switch (matchedExt) {
            case ".pdf" -> requireMagic(file, PDF_MAGIC, "Invalid PDF file content");
            case ".png" -> requireMagic(file, PNG_MAGIC, "Invalid PNG image content");
            case ".jpg", ".jpeg" -> requireMagic(file, JPEG_MAGIC, "Invalid JPEG image content");
            case ".gif" -> requireMagic(file, GIF_MAGIC, "Invalid GIF image content");
            case ".webp" -> requireWebpMagic(file);
            case ".txt", ".md", ".csv" -> validateTextFileContent(file, "Invalid text file content");
            case ".gz", ".tar.gz" -> requireGzipMagic(file);
            case ".zip", ".docx", ".pptx", ".xlsx", ".odt", ".odp", ".ods" -> {
                requireZipMagic(file);
                validateZipArchiveSafety(file, MAX_MATERIAL_ZIP_ENTRIES);
            }
            case ".doc", ".ppt", ".xls" -> requireMagic(file, OLE_MAGIC, "Invalid Office document content");
            case ".7z" -> requireMagic(file, SEVEN_Z_MAGIC, "Invalid 7z archive content");
            case ".rar" -> requireMagic(file, RAR_MAGIC, "Invalid RAR archive content");
            default -> { }
        }
    }

    private static void requireMagic(Path file, byte[] magic, String message) throws IOException {
        byte[] header = readHeader(file, magic.length);
        if (!startsWith(header, magic)) {
            throw new IllegalArgumentException(message);
        }
    }

    private static void requireZipMagic(Path file) throws IOException {
        byte[] header = readHeader(file, 4);
        if (!startsWith(header, ZIP_MAGIC_PK34)
                && !startsWith(header, ZIP_MAGIC_PK56)
                && !startsWith(header, ZIP_MAGIC_PK78)) {
            throw new IllegalArgumentException("Invalid ZIP archive content");
        }
    }

    private static void requireGzipMagic(Path file) throws IOException {
        byte[] header = readHeader(file, 2);
        if (!startsWith(header, GZIP_MAGIC)) {
            throw new IllegalArgumentException("Invalid gzip archive content");
        }
    }

    private static void requireWebpMagic(Path file) throws IOException {
        byte[] header = readHeader(file, 12);
        if (header.length < 12
                || !startsWith(header, WEBP_RIFF)
                || !startsWithAt(header, WEBP_MARKER, 8)) {
            throw new IllegalArgumentException("Invalid WebP image content");
        }
    }

    private static void validateTextFileContent(Path file, String message) throws IOException {
        byte[] buffer = new byte[IO_BUFFER_SIZE];
        boolean firstChunk = true;
        try (InputStream in = Files.newInputStream(file)) {
            int read;
            while ((read = in.read(buffer)) != -1) {
                if (firstChunk) {
                    firstChunk = false;
                    if (hasBinarySignature(buffer, read)) {
                        throw new IllegalArgumentException(message);
                    }
                }
                for (int i = 0; i < read; i++) {
                    if (buffer[i] == 0) {
                        throw new IllegalArgumentException(message);
                    }
                }
            }
        }
    }

    private static boolean hasBinarySignature(byte[] data, int length) {
        if (length <= 0) {
            return false;
        }
        return startsWith(data, length, PDF_MAGIC)
                || startsWith(data, length, ZIP_MAGIC_PK34)
                || startsWith(data, length, ZIP_MAGIC_PK56)
                || startsWith(data, length, ZIP_MAGIC_PK78)
                || startsWith(data, length, GZIP_MAGIC)
                || startsWith(data, length, PNG_MAGIC)
                || startsWith(data, length, JPEG_MAGIC)
                || startsWith(data, length, GIF_MAGIC)
                || startsWith(data, length, OLE_MAGIC)
                || startsWith(data, length, SEVEN_Z_MAGIC)
                || startsWith(data, length, RAR_MAGIC)
                || startsWith(data, length, PE_MAGIC)
                || startsWith(data, length, ELF_MAGIC);
    }

    private static void validateZipArchiveSafety(Path zipFile, int maxEntries) throws IOException {
        int entryCount = 0;
        long totalUncompressed = 0L;
        byte[] buffer = new byte[IO_BUFFER_SIZE];
        try (InputStream in = Files.newInputStream(zipFile);
             ZipInputStream zis = new ZipInputStream(in)) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                entryCount++;
                if (entryCount > maxEntries) {
                    throw new IllegalArgumentException("ZIP archive exceeds maximum entry count of " + maxEntries);
                }
                String name = entry.getName();
                if (isUnsafeZipEntryPath(name)) {
                    throw new IllegalArgumentException("ZIP archive contains an unsafe entry path");
                }
                String entryLower = name.toLowerCase(Locale.ROOT);
                for (String blocked : BLOCKED_ZIP_ENTRY_EXTENSIONS) {
                    if (entryLower.endsWith(blocked)) {
                        throw new IllegalArgumentException("ZIP archive contains a disallowed file type: " + blocked);
                    }
                }
                long declaredSize = entry.getSize();
                if (declaredSize > MAX_ZIP_UNCOMPRESSED_BYTES) {
                    throw new IllegalArgumentException(
                            "ZIP archive exceeds maximum uncompressed size of 100 MB");
                }
                int read;
                while ((read = zis.read(buffer)) != -1) {
                    totalUncompressed += read;
                    if (totalUncompressed > MAX_ZIP_UNCOMPRESSED_BYTES) {
                        throw new IllegalArgumentException(
                                "ZIP archive exceeds maximum uncompressed size of 100 MB");
                    }
                }
                zis.closeEntry();
            }
        }
    }

    private static boolean isUnsafeZipEntryPath(String entryName) {
        if (entryName == null || entryName.isBlank()) {
            return true;
        }
        String normalized = entryName.replace('\\', '/');
        if (normalized.startsWith("/") || normalized.contains(":/")) {
            return true;
        }
        for (String segment : normalized.split("/")) {
            if ("..".equals(segment)) {
                return true;
            }
        }
        return false;
    }

    private static byte[] readHeader(Path file, int length) throws IOException {
        byte[] buffer = new byte[length];
        try (InputStream in = Files.newInputStream(file)) {
            int read = in.read(buffer);
            if (read < 0) {
                return new byte[0];
            }
            if (read < length) {
                byte[] truncated = new byte[read];
                System.arraycopy(buffer, 0, truncated, 0, read);
                return truncated;
            }
        }
        return buffer;
    }

    private static boolean startsWith(byte[] data, byte[] prefix) {
        return startsWith(data, data.length, prefix);
    }

    private static boolean startsWith(byte[] data, int dataLength, byte[] prefix) {
        if (dataLength < prefix.length) {
            return false;
        }
        return startsWithAt(data, prefix, 0);
    }

    private static boolean startsWithAt(byte[] data, byte[] prefix, int offset) {
        if (data.length < offset + prefix.length) {
            return false;
        }
        for (int i = 0; i < prefix.length; i++) {
            if (data[offset + i] != prefix[i]) {
                return false;
            }
        }
        return true;
    }

    private static String sanitizeDisplayFilename(String rawFilename) {
        if (rawFilename == null) {
            throw new IllegalArgumentException("Invalid file name");
        }
        // Strip both Unix and Windows path prefixes safely
        int lastSlash = Math.max(rawFilename.lastIndexOf('/'), rawFilename.lastIndexOf('\\'));
        String base = lastSlash >= 0 ? rawFilename.substring(lastSlash + 1) : rawFilename;
        String cleaned = base.replaceAll("[\\r\\n\\t\\x00-\\x1f]", "").trim();
        if (cleaned.isBlank() || ".".equals(cleaned) || "..".equals(cleaned)) {
            throw new IllegalArgumentException("Invalid file name");
        }
        return cleaned;
    }

    private static String matchMaterialExtension(String filename) {
        if (filename == null || filename.isBlank()) {
            return null;
        }
        String lower = filename.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".tar.gz") && lower.length() > ".tar.gz".length()) {
            return ".tar.gz";
        }
        for (String ext : MATERIAL_EXTENSION_SPECS.keySet()) {
            if (!".tar.gz".equals(ext) && lower.endsWith(ext) && lower.length() > ext.length()) {
                return ext;
            }
        }
        return null;
    }

    private static String boundFilenameLength(String filename, String ext, int maxLen) {
        if (filename.length() <= maxLen) {
            return filename;
        }
        int baseMax = Math.max(1, maxLen - ext.length());
        String base = filename.substring(0, filename.length() - ext.length());
        if (base.length() > baseMax) {
            base = base.substring(0, baseMax);
        }
        return base + ext;
    }
}
