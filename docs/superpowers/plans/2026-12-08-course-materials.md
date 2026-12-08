# Course Materials ("Учебные материалы") Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a dedicated **«Материалы»** page for instructors/admins (`/admin/materials`) and students (`/participant/materials`) with file upload, labeling, categorization, optional Stream/Group scoping, published toggle, browser preview (PDF/images/TXT/Markdown), download, persistent Docker uploads volume, and 50 MB upload limits.

**Architecture:** Extend `FileStorageService` with a `materials/` subdirectory and strict extension-to-MIME mapping; add `course_materials` Flyway migration, `materials` Spring Boot module, and `afterCommit` disk cleanup hooks on stream/group deletion and semester reset; add React pages, preview modal, and API client using authenticated `fetch` + `Blob` URLs.

**Tech Stack:** Spring Boot 3.5 (Java 21), PostgreSQL + Flyway, React 18 + TypeScript + Tailwind CSS + Radix Dialog + Vitest.

**Spec:** `docs/superpowers/specs/2026-12-08-course-materials-design.md`

---

### Task 1: Infrastructure, Persistent Volume & 50 MB Upload Limits
- [ ] Update `docker-compose.yml`, `docker-compose.prod.yml`, and `backend/docker-compose.yml` to mount `uploads_data:/app/uploads` on `backend`.
- [ ] Update `backend/src/main/resources/application.yml` multipart limits to `50MB`.
- [ ] Update `frontend/nginx.conf` and `frontend/40-enable-tls.sh` `client_max_body_size` to `50M`.

### Task 2: Flyway Migration & `FileStorageService` Extension
- [ ] Create `backend/src/main/resources/db/migration/V31__create_course_materials.sql`.
- [ ] Extend `FileStorageService` with `storeMaterialFile`, `resolveMaterialFile`, `deleteMaterialQuietly`, `isViewableFile`, `resolvePreviewType`.
- [ ] Add `FileStorageServiceTest.java` and verify.

### Task 3: Backend `materials` Module & Error Localization
- [ ] Create `MaterialCategory`, `MaterialVisibilityScope`, `CourseMaterial`, `CourseMaterialRepository`.
- [ ] Create `CourseMaterialResponse`, `MaterialFileDownload`, `CourseMaterialService`.
- [ ] Create `CourseMaterialController` (`/api/materials`) and `AdminCourseMaterialController` (`/api/admin/materials`).
- [ ] Update `GlobalExceptionHandler` with Russian translations.

### Task 4: Disk Cleanup Hooks & Backend Tests
- [ ] Integrate `afterCommit` material file cleanup into `AcademicFlowService`, `AcademicGroupService`, and `AcademicResetService` (preserving `ALL` materials).
- [ ] Add `CourseMaterialServiceTest.java`, `CourseMaterialControllerTest.java`, and update `AcademicResetServiceTest.java`.

### Task 5: Frontend Types, API, Components, Pages & Navigation
- [ ] Create `frontend/src/shared/types/material.ts` and `frontend/src/shared/api/services/materials.ts`.
- [ ] Create `MaterialPreviewModal.tsx`, `MaterialCard.tsx`, `MaterialFormModal.tsx`.
- [ ] Create `ParticipantMaterialsPage.tsx` and `AdminMaterialsPage.tsx`.
- [ ] Register routes in `router.tsx` and nav items in `AppLayout.tsx`.

### Task 6: Frontend Tests, Full Verification & Commit
- [ ] Update `AppLayout.test.tsx`; add `ParticipantMaterialsPage.test.tsx` and `AdminMaterialsPage.test.tsx`.
- [ ] Run backend tests (`./gradlew test --no-daemon`), frontend tests (`npm test`), and frontend build (`npm run build`).
- [ ] Create local Conventional Commit (`feat(materials): add course materials upload, preview, and scoped access`).
