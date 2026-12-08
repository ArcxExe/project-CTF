package com.arcx.ctfplatform.common.storage;

import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class FileStorageService {

    private static final Set<String> ALLOWED_EXTENSIONS = Set.of(".pdf", ".zip", ".txt");

    public static final long MAX_MATERIAL_FILE_SIZE_BYTES = 50L * 1024L * 1024L;
    public static final String MATERIALS_SUBDIR = "materials";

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

            Files.copy(file.getInputStream(), targetLocation, StandardCopyOption.REPLACE_EXISTING);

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

            Files.copy(file.getInputStream(), targetLocation, StandardCopyOption.REPLACE_EXISTING);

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
