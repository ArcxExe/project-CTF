# Course Materials ("Учебные материалы") — Design Specification

## 1. Intent & Goals
Provide a dedicated **«Материалы»** page where instructors/admins can upload, label, categorize, and optionally scope course files (lectures, labs, course overview, other materials), and students can preview supported formats directly in the browser or download any allowed file.

### Non-Goals
- Server-side Office-to-PDF conversion (e.g. LibreOffice).
- Comments/discussions on files or file version history.
- Bulk ZIP export of all materials.

## 2. Approaches Considered
- **Approach A (Selected): Disk storage (`FileStorageService` + Docker volume) + native browser preview**
  - Store files in `/app/uploads/materials` backed by a persistent Docker volume `uploads_data:/app/uploads`, and metadata in PostgreSQL.
  - Preview PDFs in a new browser tab via authenticated `fetch` + `Blob` URL; preview images, `.txt`, and `.md` in an in-app modal. Download-only for Office documents, CSV, and archives.
  - Trade-off: Office files are downloaded rather than rendered inline, but zero extra heavyweight containers or RAM overhead.
- **Approach B (Rejected): Server-side LibreOffice conversion to PDF** — adds ~600–800 MB to the image and significant RAM pressure under the 3 GB backend limit.
- **Approach C (Rejected): Storing file bytes in PostgreSQL `BYTEA`** — bloats DB backups and memory under the 1.5 GB Postgres limit.

## 3. Data Model (`V31__create_course_materials.sql`)
Table `course_materials`:
- `id UUID PRIMARY KEY`
- `title VARCHAR(200) NOT NULL`
- `description TEXT` (up to 2000 chars)
- `category VARCHAR(30) NOT NULL DEFAULT 'OTHER'` (`COURSE_OVERVIEW`, `LECTURE`, `LAB`, `OTHER`)
- `visibility_scope VARCHAR(20) NOT NULL DEFAULT 'ALL'` (`ALL`, `STREAM`, `GROUP`)
- `flow_id UUID REFERENCES academic_flows(id) ON DELETE CASCADE`
- `group_id UUID REFERENCES academic_groups(id) ON DELETE CASCADE`
- `is_published BOOLEAN NOT NULL DEFAULT TRUE`
- `original_filename VARCHAR(255) NOT NULL`
- `stored_path VARCHAR(512) NOT NULL` (`materials/<uuid>_<safe_ascii_name>`)
- `content_type VARCHAR(150) NOT NULL` (server-determined from extension)
- `file_size BIGINT NOT NULL`
- `created_by UUID REFERENCES users(id) ON DELETE SET NULL`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
- `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

`CHECK` constraints enforce valid categories, positive file size, and consistency between `visibility_scope`, `flow_id`, and `group_id`.

## 4. Storage, Formats & Security
- **Persistent storage**: Named Docker volume `uploads_data:/app/uploads` in `docker-compose.yml`, `docker-compose.prod.yml`, and `backend/docker-compose.yml`.
- **Upload limit**: 50 MB in `application.yml`, `frontend/nginx.conf`, and `frontend/40-enable-tls.sh`.
- **Allowed extensions**:
  - Viewable + downloadable: `.pdf` (`PDF`), `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif` (`IMAGE`), `.txt` (`TEXT`), `.md` (`MARKDOWN`).
  - Download-only: `.docx`, `.doc`, `.pptx`, `.ppt`, `.xlsx`, `.xls`, `.odt`, `.odp`, `.ods`, `.csv`, `.zip`, `.7z`, `.rar`, `.tar.gz`, `.gz`.
  - Disallowed: `.html`, `.htm`, `.svg`, `.js`, executables, etc.
- **Headers & CSP**: `X-Content-Type-Options: nosniff`, UTF-8 `Content-Disposition`, server-assigned `Content-Type`. Nginx CSP (`object-src 'none'`, `frame-ancestors 'none'`) remains unchanged; PDFs open in a new tab via `Blob` URL.

## 5. API & Access Control
- `GET /api/materials` — admins/instructors see all materials with optional filters (`category`, `scope`, `streamId`, `groupId`, `published`, `search`). Students see only `is_published = true` matching `ALL`, their `STREAM`, or their `GROUP` (`PENDING_BINDING_VERIFICATION` sees only `ALL`; `BLOCKED` is denied).
- `GET /api/materials/{id}/view` & `GET /api/materials/{id}/download` — enforce the same access rules. `/view` serves `inline` only for viewable formats, falling back to `attachment` otherwise.
- `POST /api/admin/materials`, `PUT /api/admin/materials/{id}`, `DELETE /api/admin/materials/{id}` — restricted to `ADMIN` / `INSTRUCTOR`, with audit logging and `afterCommit` disk cleanup.

## 6. Semester Reset & Academic Deletion
- Global materials (`ALL`) are preserved across semester resets.
- Scoped materials (`STREAM` / `GROUP`) are deleted via `ON DELETE CASCADE` when their stream/group is deleted or wiped during `FULL_SEMESTER_WIPE`, and their disk files are removed `afterCommit`.

## 7. Frontend UX
- Routes & navigation: `/admin/materials` (under «Соревнования и контент») and `/participant/materials` (under «Участник»).
- Category tabs with counts, search, admin scope/status filters, create/edit modal with 50 MB client-side check and drag-and-drop, and in-app preview modal for images/Markdown/text + new-tab preview for PDF.
