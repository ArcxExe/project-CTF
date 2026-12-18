# Security baseline (web app) — design

Date: 2026-12-17  
Repo: ArcxExe/project-CTF  
Delivery: new PR from `fix/security-baseline-web` (not reusing conflicting #149)

## Approved scope

High: upload validation (CTF + materials), Nginx API/upload/SSE limits (+ HTTPS parity), JWT session via httpOnly cookie + CSRF, springdoc off in prod.  
Medium: hashed CTF flags + constant-time compare, trusted proxy for client IP, backend security headers.  
Out of scope: ADMIN vs INSTRUCTOR role split.

## Decisions

1. **Uploads:** Shared validation helper: size caps (CTF submit 10 MB; materials 50 MB), extension allow-lists, magic-byte checks where practical, zip entry path/exec denial + uncompressed budget. Rejected temps deleted.
2. **Nginx:** `limit_req` on `/api/` and uploads; `limit_conn` for SSE; short header/body timeouts; mirror in `40-enable-tls.sh`. Materials admin upload keeps 50 MB; CTF `submit-file` 10 MB.
3. **Session (A):** Access JWT only in `HttpOnly; Secure; SameSite=Lax` cookie. Non-HttpOnly CSRF cookie + `X-CSRF-TOKEN` on mutating requests. SPA uses `credentials: "include"`; stop persisting JWT in `localStorage`. Soft “session” marker cookie optional for UX routing. Logout clears cookies.
4. **Swagger:** `springdoc.*.enabled=false` when `prod` profile (or explicit property).
5. **Flags:** Persist `v1:` + Base64url(HMAC-SHA256(pepper, normalized flag)). Pepper from `FLAG_PEPPER` (or derived from JWT secret). Submit uses constant-time compare. Admin GET flag returns presence only (no plaintext after store). Legacy plaintext rows accepted for verify then rewritten to hash on successful match or admin update.
6. **Proxy IP:** Forwarded headers only from trusted proxy (Docker/nginx). Rate limit uses resolved remote addr after valve/filter.
7. **Headers:** Spring filter adds `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` on API responses.

## Non-goals

Role matrix changes, full WAF, server OS hardening (separate track).
