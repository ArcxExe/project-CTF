package com.arcx.ctfplatform.materials.controller;

import com.arcx.ctfplatform.common.response.BulkActionResponse;
import com.arcx.ctfplatform.materials.dto.CourseMaterialResponse;
import com.arcx.ctfplatform.materials.dto.MaterialBulkActionRequest;
import com.arcx.ctfplatform.materials.entity.MaterialCategory;
import com.arcx.ctfplatform.materials.entity.MaterialVisibilityScope;
import com.arcx.ctfplatform.materials.service.CourseMaterialService;
import com.arcx.ctfplatform.users.entity.User;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.UUID;

@RestController
@RequestMapping("/api/admin/materials")
@PreAuthorize("hasAnyRole('ADMIN', 'INSTRUCTOR')")
@RequiredArgsConstructor
public class AdminCourseMaterialController {

    private final CourseMaterialService materialService;

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<CourseMaterialResponse> createMaterial(
            @AuthenticationPrincipal User currentUser,
            @RequestPart("file") MultipartFile file,
            @RequestParam("title") String title,
            @RequestParam(value = "description", required = false) String description,
            @RequestParam(value = "category", required = false) MaterialCategory category,
            @RequestParam(value = "visibilityScope", required = false) MaterialVisibilityScope visibilityScope,
            @RequestParam(value = "streamId", required = false) UUID streamId,
            @RequestParam(value = "groupId", required = false) UUID groupId,
            @RequestParam(value = "published", required = false) Boolean published
    ) {
        CourseMaterialResponse created = materialService.createMaterial(
                currentUser, file, title, description, category, visibilityScope, streamId, groupId, published
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PutMapping(value = "/{id}", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<CourseMaterialResponse> updateMaterial(
            @AuthenticationPrincipal User currentUser,
            @PathVariable UUID id,
            @RequestPart(value = "file", required = false) MultipartFile file,
            @RequestParam("title") String title,
            @RequestParam(value = "description", required = false) String description,
            @RequestParam(value = "category", required = false) MaterialCategory category,
            @RequestParam(value = "visibilityScope", required = false) MaterialVisibilityScope visibilityScope,
            @RequestParam(value = "streamId", required = false) UUID streamId,
            @RequestParam(value = "groupId", required = false) UUID groupId,
            @RequestParam(value = "published", required = false) Boolean published
    ) {
        return ResponseEntity.ok(
                materialService.updateMaterial(
                        currentUser, id, file, title, description, category, visibilityScope, streamId, groupId, published
                )
        );
    }

    @PostMapping("/bulk")
    public ResponseEntity<BulkActionResponse> bulkAction(
            @AuthenticationPrincipal User currentUser,
            @Valid @RequestBody MaterialBulkActionRequest request
    ) {
        return ResponseEntity.ok(materialService.bulkAction(currentUser, request));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteMaterial(
            @AuthenticationPrincipal User currentUser,
            @PathVariable UUID id
    ) {
        materialService.deleteMaterial(currentUser, id);
        return ResponseEntity.noContent().build();
    }
}
