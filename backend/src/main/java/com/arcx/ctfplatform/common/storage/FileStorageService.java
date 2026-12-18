package com.arcx.ctfplatform.common.storage;

import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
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

    private static final int MAX_ZIP_ENTRIES = 100;
    private static final long MAX_ZIP_UNCOMPRESSED_BYTES = 100L * 1024L * 1024L;

    private static final Set<String> BLOCKED_ZIP_ENTRY_EXTENSIONS = Set.of(
            ".exe", ".dll", ".bat", ".cmd", ".com", ".scr", ".msi", ".ps1", ".vbs", ".hta"
    );

    private static final byte[] PDF_MAGIC = "%PDF-".getBytes(java.nio.charset.StandardCharsets.US_ASCII);
    private static final byte[] ZIP_MAGIC_PK34 = new byte[]{'P', 'K', 0x03, 0x04};
    private static final byte[] ZIP_MAGIC_PK56 = new byte[]{'P', 'K', 0x05, 0x06};
    private static final byte[] ZIP_MAGIC_PK78 = new byte[]{'P', 'K', 0x07, 0x08};
    private static final byte[] GZIP_MAGIC = new byte[]{(byte) 0x1f, (byte) 0x8b};
    private static final byte[] PNG_MAGIC = new byte[]{(byte) 0x89, 0x50, 0x4e, 0x47};
    private static final byte[] JPEG_MAGIC = new byte[]{(byte) 0xff, (byte) 0xd8, (byte) 0xff};
    private static final byte[] GIF_MAGIC = "GIF8".getBytes(java.nio.charset.StandardCharsets.US_ASCII);
    private static final byte[] WEBP_RIFF = "RIFF".getBytes(java.nio.charset.StandardCharsets.US_ASCII);
    private static final byte[] WEBP_MARKER = "WEBP".getBytes(java.nio.charset.StandardCharsets.US_ASCII);
    private static final byte[] OLE_MAGIC = new byte[]{(byte) 0xd0, (byte) 0xcf, 0x11, (byte) 0xe0};
    private static final byte[] SEVEN_Z_MAGIC = new byte[]{0x37, 0x7a, (byte) 0xbc, (byte) 0xaf, 0x27, 0x1c};
    private static final byte[] RAR_MAGIC = "Rar!".getBytes(java.nio.charset.StandardCharsets.US_ASCII);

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

            Path tempFile = Files.createTempFile(dir, "ctf-upload-", ".tmp");
            try {
                Files.copy(file.getInputStream(), tempFile, StandardCopyOption.REPLACE_EXISTING);
                long writtenSize = Files.size(tempFile);
                if (writtenSize > MAX_CTF_FILE_BYTES) {
                    throw new IllegalArgumentException("Uploaded file exceeds maximum size of 10 MB");
                }
                validateCtfFileContent(tempFile, lowerName);
                Files.move(tempFile, targetLocation, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (IllegalArgumentException ex) {
                Files.deleteIfExists(tempFile);
                throw ex;
            } catch (IOException ex) {
                Files.deleteIfExists(tempFile);
                throw ex;
            }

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

            Path tempFile = Files.createTempFile(materialsDir, "material-upload-", ".tmp");
            try {
                Files.copy(file.getInputStream(), tempFile, StandardCopyOption.REPLACE_EXISTING);
                long writtenSize = Files.size(tempFile);
                if (writtenSize > MAX_MATERIAL_FILE_SIZE_BYTES) {
                    throw new IllegalArgumentException("Material file exceeds maximum size of 50 MB");
                }
                validateMaterialFileContent(tempFile, matchedExt);
                Files.move(tempFile, targetLocation, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (IllegalArgumentException ex) {
                Files.deleteIfExists(tempFile);
                throw ex;
            } catch (IOException ex) {
                Files.deleteIfExists(tempFile);
                throw ex;
            }

            return new StoredMaterialFile(
                    MATERIALS_SUBDIR + "/" + diskName,
                    cleanOriginalFilename,
                    spec.contentType(),
                    file.getSize(),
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

    private static void validateCtfFileContent(Path file, String lowerName) throws IOException {
        if (lowerName.endsWith(".pdf")) {
            requireMagic(file, PDF_MAGIC, "Invalid PDF file content");
        } else if (lowerName.endsWith(".zip")) {
            requireZipMagic(file);
            validateZipArchiveSafety(file);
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
                validateZipArchiveSafety(file);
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
        byte[] data = Files.readAllBytes(file);
        for (byte b : data) {
            if (b == 0) {
                throw new IllegalArgumentException(message);
            }
        }
        if (hasBinarySignature(data)) {
            throw new IllegalArgumentException(message);
        }
    }

    private static boolean hasBinarySignature(byte[] data) {
        if (data.length == 0) {
            return false;
        }
        return startsWith(data, PDF_MAGIC)
                || startsWith(data, ZIP_MAGIC_PK34)
                || startsWith(data, ZIP_MAGIC_PK56)
                || startsWith(data, ZIP_MAGIC_PK78)
                || startsWith(data, GZIP_MAGIC)
                || startsWith(data, PNG_MAGIC)
                || startsWith(data, JPEG_MAGIC)
                || startsWith(data, GIF_MAGIC)
                || startsWith(data, OLE_MAGIC)
                || startsWith(data, SEVEN_Z_MAGIC)
                || startsWith(data, RAR_MAGIC)
                || startsWith(data, new byte[]{'M', 'Z'})
                || startsWith(data, new byte[]{'#', '!', '/'});
    }

    private static void validateZipArchiveSafety(Path zipFile) throws IOException {
        int entryCount = 0;
        long totalUncompressed = 0L;
        try (InputStream in = Files.newInputStream(zipFile);
             ZipInputStream zis = new ZipInputStream(in)) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                entryCount++;
                if (entryCount > MAX_ZIP_ENTRIES) {
                    throw new IllegalArgumentException("ZIP archive exceeds maximum entry count of " + MAX_ZIP_ENTRIES);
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
                long size = entry.getSize();
                if (size >= 0) {
                    totalUncompressed += size;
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