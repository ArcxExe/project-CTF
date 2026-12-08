package com.arcx.ctfplatform.materials.controller;

import com.arcx.ctfplatform.materials.dto.CourseMaterialResponse;
import com.arcx.ctfplatform.materials.dto.MaterialFileDownload;
import com.arcx.ctfplatform.materials.entity.MaterialCategory;
import com.arcx.ctfplatform.materials.entity.MaterialVisibilityScope;
import com.arcx.ctfplatform.materials.service.CourseMaterialService;
import com.arcx.ctfplatform.users.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/materials")
@RequiredArgsConstructor
public class CourseMaterialController {

    private final CourseMaterialService materialService;

    @GetMapping
    public ResponseEntity<List<CourseMaterialResponse>> listMaterials(
            @AuthenticationPrincipal User currentUser,
            @RequestParam(required = false) MaterialCategory category,
            @RequestParam(required = false) MaterialVisibilityScope scope,
            @RequestParam(required = false) UUID streamId,
            @RequestParam(required = false) UUID groupId,
            @RequestParam(required = false) Boolean published,
            @RequestParam(required = false) String search
    ) {
        return ResponseEntity.ok(
                materialService.listMaterials(currentUser, category, scope, streamId, groupId, published, search)
        );
    }

    @GetMapping("/{id}/download")
    public ResponseEntity<Resource> downloadMaterial(
            @AuthenticationPrincipal User currentUser,
            @PathVariable UUID id
    ) {
        MaterialFileDownload download = materialService.loadMaterialFileForUser(currentUser, id);
        return buildFileResponse(download, false);
    }

    @GetMapping("/{id}/view")
    public ResponseEntity<Resource> viewMaterial(
            @AuthenticationPrincipal User currentUser,
            @PathVariable UUID id
    ) {
        MaterialFileDownload download = materialService.loadMaterialFileForUser(currentUser, id);
        return buildFileResponse(download, download.viewable());
    }

    private ResponseEntity<Resource> buildFileResponse(MaterialFileDownload download, boolean inline) {
        Resource resource = new FileSystemResource(download.filePath());
        ContentDisposition disposition = (inline
                ? ContentDisposition.inline()
                : ContentDisposition.attachment())
                .filename(download.originalFilename(), StandardCharsets.UTF_8)
                .build();

        MediaType mediaType = inline
                ? MediaType.parseMediaType(download.contentType())
                : MediaType.APPLICATION_OCTET_STREAM;

        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .header("X-Content-Type-Options", "nosniff")
                .contentType(mediaType)
                .contentLength(download.fileSize())
                .body(resource);
    }
}
