# JWT Refresh Session Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace single 1-hour JWT sessions with short-lived access JWTs (30 min) plus rotating `HttpOnly` refresh tokens stored hashed in PostgreSQL (30 days rolling) and transparent single-flight renewal on the frontend so long poker sessions never unexpectedly log users out.

**Architecture:** A new `refresh_tokens` table (Flyway `V48`) stores SHA-256 hashes of opaque 256-bit refresh tokens grouped by `family_id`, with rotation, 30-second concurrent-tab grace window, reuse detection, explicit revocation on logout/password-change/admin-reset, and scheduled cleanup. `AuthCookieService` manages four cookies (`ctf_access_token` `Path=/`, `ctf_refresh_token` `Path=/api/auth`, `ctf_csrf` `Path=/`, `ctf_session` `Path=/`), keeping `ctf_csrf` stable during `/api/auth/refresh` to prevent multi-tab CSRF races. The frontend wraps `fetch` in a single-flight `fetchWithAuthRefresh` helper used by `apiRequest`, `downloadApiFile`, and `materials.fetchViewBlob`.

**Tech Stack:** Java 21, Spring Boot 3, Spring Security, JPA/Hibernate, PostgreSQL, Flyway, JUnit 5/Mockito; TypeScript, React, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-19-jwt-refresh-session-design.md`

## Global Constraints

- Access token TTL default: `1800000` ms (30 min) via `JWT_ACCESS_TOKEN_TTL` (`app.security.jwt.access-token-ttl`).
- Refresh token TTL default: `2592000000` ms (30 days, rolling) via `JWT_REFRESH_TOKEN_TTL` (`app.security.jwt.refresh-token-ttl`).
- Grace window for concurrent rotation: `30` seconds via `app.security.jwt.refresh-reuse-grace-seconds`.
- Refresh tokens are stored **only** as lowercase hex SHA-256 hashes (`VARCHAR(64) UNIQUE NOT NULL`); raw tokens are never persisted or logged.
- `ctf_refresh_token` cookie: `HttpOnly=true`, `SameSite=Lax`, `Secure=${app.security.cookie.secure}`, `Path=/api/auth`, `maxAge = refreshTokenTtl / 1000`.
- `ctf_access_token` cookie: `HttpOnly=true`, `SameSite=Lax`, `Secure=${app.security.cookie.secure}`, `Path=/`, `maxAge = accessTokenTtl / 1000`.
- `ctf_csrf` and `ctf_session` cookies: `HttpOnly=false`, `SameSite=Lax`, `Secure=${app.security.cookie.secure}`, `Path=/`, `maxAge = refreshTokenTtl / 1000`.
- `ctf_csrf` value is **not** rotated on `POST /api/auth/refresh` (only `maxAge` is extended; generated only on login, register, password change, or if cookie is missing).
- `clearSessionCookies` expires all 4 cookies with `Max-Age=0` and their matching `Path` (`/api/auth` for `ctf_refresh_token`, `/` for the other three).
- `CsrfProtectingFilter` protects `POST /api/auth/refresh` when either `ctf_access_token` or `ctf_refresh_token` is present (and no `Authorization: Bearer`).
- `AuthRateLimitFilter` limits `POST /api/auth/refresh` to `60` requests/minute/IP.
- Frontend never retries refresh on `/api/auth/login`, `/api/auth/register`, `/api/auth/refresh`, `/api/auth/logout`, `/api/users/me/password`, or on a second attempt; `5xx`, `403`, and network errors during refresh **never** call `notifyUnauthorized()`.
- Git commits follow Conventional Commits (`AGENTS.md`); do not `git push`.

## Review Focus

1. **Stale `ctf_refresh_token` with `revoked_reason = 'ROTATED'` inside 30s grace window when user was blocked or changed password in the meantime:** user validity (`ACTIVE`, enabled, non-locked, `passwordChangedAt <= token.createdAt`) must be checked **before** granting the grace-window access cookie, otherwise a blocked/password-changed user gets 30 seconds of extra access. → Tested in Task 2.
2. **Stale `ctf_refresh_token` presented when `ctf_csrf` cookie is absent during `POST /api/auth/refresh`:** `CsrfProtectingFilter` rejects with `403` when cookie auth is present and CSRF header doesn't match; if CSRF passes on a test/client with empty cookie, `AuthController` generates a fallback CSRF token rather than emitting an empty `ctf_csrf=` cookie. → Tested in Task 3.
3. **Old `ctf_access_token` still valid + `logout` called:** `POST /api/auth/logout` must revoke the `family_id` of `ctf_refresh_token` AND clear all 4 cookies with matching paths, even if `ctf_refresh_token` is missing or already revoked (idempotent `204`). → Tested in Task 3.
4. **Mutating request (`POST`/`PUT`/`DELETE`) fails with `401`, refresh runs, and request is retried:** retry must re-read `X-CSRF-TOKEN` from cookie and preserve `FormData`/JSON bodies without throwing or corrupting headers. → Tested in Task 4.
5. **Existing production `.env` without `JWT_REFRESH_TOKEN_TTL`:** `docker-compose.prod.yml` and `application.yml` must supply default `2592000000` so CD deploys never fail with an unset variable error. → Tested in Task 1.

---

### File Structure

**Create:**
- `backend/src/main/resources/db/migration/V48__create_refresh_tokens.sql`
- `backend/src/main/java/com/arcx/ctfplatform/auth/entity/RefreshToken.java`
- `backend/src/main/java/com/arcx/ctfplatform/auth/entity/RefreshTokenRevokeReason.java`
- `backend/src/main/java/com/arcx/ctfplatform/auth/repository/RefreshTokenRepository.java`
- `backend/src/main/java/com/arcx/ctfplatform/auth/service/RefreshTokenService.java`
- `backend/src/test/java/com/arcx/ctfplatform/auth/service/RefreshTokenServiceTest.java`
- `backend/src/test/java/com/arcx/ctfplatform/auth/controller/AuthControllerRefreshTest.java`
- `frontend/src/shared/api/client.test.ts`

**Modify:**
- `backend/src/main/resources/application.yml`
- `docker-compose.prod.yml`
- `backend/src/main/java/com/arcx/ctfplatform/common/security/AuthCookieService.java`
- `backend/src/main/java/com/arcx/ctfplatform/common/security/CsrfProtectingFilter.java`
- `backend/src/main/java/com/arcx/ctfplatform/common/security/AuthRateLimitFilter.java`
- `backend/src/main/java/com/arcx/ctfplatform/auth/controller/AuthController.java`
- `backend/src/main/java/com/arcx/ctfplatform/auth/service/AuthService.java`
- `backend/src/main/java/com/arcx/ctfplatform/users/controller/UserController.java`
- `backend/src/test/java/com/arcx/ctfplatform/common/security/AuthCookieAndCsrfTest.java`
- `frontend/src/shared/api/client.ts`
- `frontend/src/shared/api/services/materials.ts`

---

### Task 1: Schema, Entity, Repository, and Config Defaults

**Files:**
- Create: `backend/src/main/resources/db/migration/V48__create_refresh_tokens.sql`
- Create: `backend/src/main/java/com/arcx/ctfplatform/auth/entity/RefreshTokenRevokeReason.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/auth/entity/RefreshToken.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/auth/repository/RefreshTokenRepository.java`
- Modify: `backend/src/main/resources/application.yml:50-55`
- Modify: `docker-compose.prod.yml:50-55`

**Interfaces:**
- Produces:
  - `enum RefreshTokenRevokeReason { ROTATED, LOGOUT, PASSWORD_CHANGE, ADMIN_RESET, REUSE_DETECTED, USER_BLOCKED }`
  - `entity RefreshToken` (`id`, `userId`, `familyId`, `tokenHash`, `createdAt`, `expiresAt`, `revokedAt`, `revokedReason`)
  - `interface RefreshTokenRepository extends JpaRepository<RefreshToken, UUID>`:
    - `@Lock(LockModeType.PESSIMISTIC_WRITE) @Query("SELECT r FROM RefreshToken r WHERE r.tokenHash = :tokenHash") Optional<RefreshToken> findByTokenHashForUpdate(String tokenHash)`
    - `Optional<RefreshToken> findByTokenHash(String tokenHash)`
    - `@Modifying @Query("UPDATE RefreshToken r SET r.revokedAt = :now, r.revokedReason = :reason WHERE r.familyId = :familyId AND r.revokedAt IS NULL") int revokeActiveByFamilyId(UUID familyId, Instant now, RefreshTokenRevokeReason reason)`
    - `@Modifying @Query("UPDATE RefreshToken r SET r.revokedAt = :now, r.revokedReason = :reason WHERE r.userId = :userId AND r.revokedAt IS NULL") int revokeActiveByUserId(UUID userId, Instant now, RefreshTokenRevokeReason reason)`
    - `@Modifying @Query("DELETE FROM RefreshToken r WHERE r.expiresAt < :expiredBefore OR (r.revokedAt IS NOT NULL AND r.revokedAt < :revokedBefore)") int deleteExpiredOrOldRevoked(Instant expiredBefore, Instant revokedBefore)`

- [ ] **Step 1: Create `V48__create_refresh_tokens.sql`**

Create `refresh_tokens` table with columns `id UUID PRIMARY KEY`, `user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE`, `family_id UUID NOT NULL`, `token_hash VARCHAR(64) NOT NULL UNIQUE`, `created_at TIMESTAMPTZ NOT NULL`, `expires_at TIMESTAMPTZ NOT NULL`, `revoked_at TIMESTAMPTZ`, `revoked_reason VARCHAR(32)` and indexes `idx_refresh_tokens_user_id`, `idx_refresh_tokens_family_id`, `idx_refresh_tokens_expires_at`.

- [ ] **Step 2: Create `RefreshTokenRevokeReason`, `RefreshToken`, and `RefreshTokenRepository`**

Use Lombok annotations matching `User.java` (`@Getter`, `@Setter`, `@Builder`, `@NoArgsConstructor`, `@AllArgsConstructor`, `@EqualsAndHashCode(of = "id")`), `@Enumerated(EnumType.STRING)` for `revokedReason`, `@Id @GeneratedValue` for `id`, and exact repository methods from Interfaces block.

- [ ] **Step 3: Update `application.yml` and `docker-compose.prod.yml` defaults**

In `application.yml` under `app.security.jwt`:
- `access-token-ttl: ${JWT_ACCESS_TOKEN_TTL:1800000}`
- `refresh-token-ttl: ${JWT_REFRESH_TOKEN_TTL:2592000000}`
- `refresh-reuse-grace-seconds: ${JWT_REFRESH_REUSE_GRACE_SECONDS:30}`

In `docker-compose.prod.yml` under `services.backend.environment`:
- `JWT_ACCESS_TOKEN_TTL: ${JWT_ACCESS_TOKEN_TTL:-1800000}`
- `JWT_REFRESH_TOKEN_TTL: ${JWT_REFRESH_TOKEN_TTL:-2592000000}`

- [ ] **Step 4: Verify compilation and compose config**

Run: `cd backend && ./gradlew compileJava --no-daemon`
Expected: `BUILD SUCCESSFUL`

Run: `JWT_SECRET=Y2ktZHVtbXktc2VjcmV0LWtleS1hdC1sZWFzdC0zMi1ieXRlcw== DB_PASSWORD=ci-dummy-db-password FLAG_PEPPER=ci-dummy-flag-pepper docker compose -f docker-compose.prod.yml config --quiet` (if `docker` is installed; otherwise verify YAML parse with `python3 -c "import yaml; ..."`)
Expected: exit code `0` with no errors even when `JWT_REFRESH_TOKEN_TTL` is unset.

- [ ] **Step 5: Commit**

```bash
git add backend/src/main/resources/db/migration/V48__create_refresh_tokens.sql \
  backend/src/main/java/com/arcx/ctfplatform/auth/entity/RefreshToken.java \
  backend/src/main/java/com/arcx/ctfplatform/auth/entity/RefreshTokenRevokeReason.java \
  backend/src/main/java/com/arcx/ctfplatform/auth/repository/RefreshTokenRepository.java \
  backend/src/main/resources/application.yml \
  docker-compose.prod.yml
git commit -m "feat(auth): add refresh_tokens schema, entity, repository, and TTL defaults"
```

---

### Task 2: `RefreshTokenService` (Issue, Rotate, Grace Window, Reuse Detection, Revocation, Cleanup)

**Files:**
- Create: `backend/src/main/java/com/arcx/ctfplatform/auth/service/RefreshTokenService.java`
- Test: `backend/src/test/java/com/arcx/ctfplatform/auth/service/RefreshTokenServiceTest.java`

**Interfaces:**
- Consumes: `RefreshTokenRepository`, `UserRepository`, `JwtService`, `AuditService` (optional `@Autowired(required = false)`), `TimeProvider` (or `Clock`).
- Produces:
  - `record RotationResult(RotationStatus status, String accessToken, String refreshToken, User user)` where `enum RotationStatus { ROTATED, GRACE_HIT, INVALID }`
  - `String issueRefreshToken(User user)` — creates new `familyId`, persists SHA-256 hash, returns raw Base64URL token (32 random bytes, no padding).
  - `RotationResult rotate(String rawRefreshToken)` — runs inside `@Transactional(noRollbackFor = ...)` (actually returns `RotationResult.INVALID` instead of throwing so revocation commits cleanly!), uses `findByTokenHashForUpdate`:
    - Missing/blank/not found/expired -> `INVALID` (no family revoke if not found).
    - Loads `User` by `token.getUserId()`. If missing, `status != ACTIVE`, `!isEnabled()`, `!isAccountNonLocked()` -> `revokeActiveByFamilyId(familyId, now, USER_BLOCKED)`, return `INVALID`.
    - If `user.getPasswordChangedAt() != null && token.getCreatedAt().isBefore(user.getPasswordChangedAt())` -> `revokeActiveByFamilyId(familyId, now, PASSWORD_CHANGE)`, return `INVALID`.
    - If `token.getRevokedAt() != null`:
      - If `revokedReason == ROTATED && !now.isAfter(token.getRevokedAt().plusSeconds(graceSeconds))` -> return `GRACE_HIT(accessToken, null, user)` (**no** family revoke, **no** new refresh token).
      - Else if `revokedReason == ROTATED` -> `revokeActiveByFamilyId(familyId, now, REUSE_DETECTED)`, log audit `REFRESH_TOKEN_REUSE_DETECTED` (never include raw token or hash), return `INVALID`.
      - Else (`LOGOUT`, `PASSWORD_CHANGE`, `ADMIN_RESET`, `REUSE_DETECTED`, `USER_BLOCKED`) -> return `INVALID`.
    - Active token -> set `revokedAt = now`, `revokedReason = ROTATED`, save; insert new `RefreshToken` with same `familyId`, `createdAt = now`, `expiresAt = now.plusMillis(refreshTokenTtlMillis)`; return `ROTATED(accessToken, newRawRefreshToken, user)`.
  - `void revokeByRawToken(String rawRefreshToken, RefreshTokenRevokeReason reason)` — looks up by hash; if present, revokes active tokens in that `familyId` (idempotent).
  - `int revokeAllForUser(UUID userId, RefreshTokenRevokeReason reason)` — calls `revokeActiveByUserId`.
  - `long getRefreshTokenTtlMillis()`
  - `@Scheduled(fixedDelayString = "PT6H") int cleanupExpiredTokens()` — deletes `expiresAt < now - 1d` or `revokedAt < now - 7d`.
  - `static String hashToken(String rawToken)` — lowercase hex SHA-256 of UTF-8 bytes.

- [ ] **Step 1: Write failing tests in `RefreshTokenServiceTest.java`**

Cover:
1. `issueRefreshToken_storesOnlySha256HashAndReturnsOpaqueToken` — persisted `tokenHash` equals SHA-256 hex of returned raw token, length 64, never equals raw token, `expiresAt == now + refreshTokenTtl`.
2. `rotate_activeTokenMarksRotatedAndCreatesSuccessorInSameFamilyWithRollingExpiry` — old token gets `ROTATED`, new row shares `familyId`, `expiresAt == now + refreshTokenTtl`, returns `ROTATED` with non-blank `accessToken` and new `refreshToken`.
3. `rotate_withinGraceWindowReturnsGraceHitWithoutRevokingFamilyOrMintingRefresh` — `revokedAt = now - 10s`, `revokedReason = ROTATED` -> returns `GRACE_HIT` with `accessToken`, `refreshToken == null`, `revokeActiveByFamilyId` never called.
4. `rotate_afterGraceWindowRevokesFamilyAndLogsAudit` — `revokedAt = now - 31s`, `revokedReason = ROTATED` -> calls `revokeActiveByFamilyId(..., REUSE_DETECTED)`, logs `REFRESH_TOKEN_REUSE_DETECTED` without raw token or hash, returns `INVALID`.
5. `rotate_blockedOrPasswordChangedUserEvenWithinGraceWindowRevokesFamilyAndReturnsInvalid` — covers Review Focus #1 (both `UserStatus.BLOCKED` and `passwordChangedAt > token.createdAt`).
6. `rotate_revokedByLogoutOrExpiredReturnsInvalidWithoutGraceWindow` — `LOGOUT` 1s ago -> `INVALID`; `expiresAt = now - 1s` -> `INVALID`.
7. `revokeByRawToken_revokesEntireFamilyIdempotently` — known token revokes family; unknown/blank token is a no-op.
8. `revokeAllForUser_delegatesToRepository` — revokes active tokens for userId with given reason.
9. `cleanupExpiredTokens_deletesExpired1DayAndRevoked7Days` — verifies exact cutoff timestamps passed to `deleteExpiredOrOldRevoked`.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && ./gradlew test --tests com.arcx.ctfplatform.auth.service.RefreshTokenServiceTest --no-daemon`
Expected: FAIL (class not found)

- [ ] **Step 3: Implement `RefreshTokenService`**

Implement exact contract above using `SecureRandom` (32 bytes, Base64URL without padding), `MessageDigest.getInstance("SHA-256")`, `HexFormat.of().formatHex(...)`, and `@Transactional` so `REUSE_DETECTED` / `USER_BLOCKED` / `PASSWORD_CHANGE` revocations actually commit when returning `INVALID`! Provide a package-friendly/testable constructor accepting `Clock` (default `Clock.systemUTC()` in `@Autowired` constructor). Truncate `createdAt` / `expiresAt` / `revokedAt` to `ChronoUnit.MILLIS` to match `User.passwordChangedAt` precision (`nextPasswordChangedAt` uses `MILLIS`).

- [ ] **Step 4: Run test to verify it passes**

Run: `cd backend && ./gradlew test --tests com.arcx.ctfplatform.auth.service.RefreshTokenServiceTest --no-daemon`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/src/main/java/com/arcx/ctfplatform/auth/service/RefreshTokenService.java \
  backend/src/test/java/com/arcx/ctfplatform/auth/service/RefreshTokenServiceTest.java
git commit -m "feat(auth): implement RefreshTokenService with rotation, grace window, and reuse detection"
```

---

### Task 3: Cookie Policy, CSRF/Rate-Limit Filters, and Auth Endpoints

**Files:**
- Modify: `backend/src/main/java/com/arcx/ctfplatform/common/security/AuthCookieService.java`
- Modify: `backend/src/main/java/com/arcx/ctfplatform/common/security/CsrfProtectingFilter.java`
- Modify: `backend/src/main/java/com/arcx/ctfplatform/common/security/AuthRateLimitFilter.java`
- Modify: `backend/src/main/java/com/arcx/ctfplatform/auth/controller/AuthController.java`
- Modify: `backend/src/main/java/com/arcx/ctfplatform/auth/service/AuthService.java`
- Modify: `backend/src/main/java/com/arcx/ctfplatform/users/controller/UserController.java`
- Modify: `backend/src/test/java/com/arcx/ctfplatform/common/security/AuthCookieAndCsrfTest.java`
- Create: `backend/src/test/java/com/arcx/ctfplatform/auth/controller/AuthControllerRefreshTest.java`

**Interfaces:**
- Consumes: `RefreshTokenService`, `RefreshTokenRevokeReason`.
- Produces on `AuthCookieService`:
  - `public static final String REFRESH_COOKIE = "ctf_refresh_token";`
  - `public static final String REFRESH_COOKIE_PATH = "/api/auth";`
  - Keep existing 2-arg constructor delegating with default `refreshTokenTtlMillis = 2_592_000_000L` (backward compat) plus `@Autowired` 3-arg constructor taking `secureCookies`, `accessTokenTtlMillis`, `refreshTokenTtlMillis`.
  - `void writeSessionCookies(HttpServletResponse response, String jwt, String refreshToken, String csrfToken)` — writes `ctf_access_token` (`HttpOnly`, `Path=/`, `accessMaxAge`), `ctf_refresh_token` (`HttpOnly`, `Path=/api/auth`, `refreshMaxAge` — only if `refreshToken != null && !refreshToken.isBlank()`), `ctf_csrf` (`Path=/`, `refreshMaxAge`), `ctf_session=1` (`Path=/`, `refreshMaxAge`).
  - Keep 3-arg `writeSessionCookies(response, jwt, csrfToken)` delegating to 4-arg with `null` refreshToken? (Or update callers directly — delegating avoids breaking any caller.)
  - `void clearSessionCookies(HttpServletResponse response)` — expires all 4 cookies with `Max-Age=0` and exact matching paths (`Path=/api/auth` for `ctf_refresh_token`, `Path=/` for others).
- Produces on `AuthController`:
  - `POST /api/auth/login` & `/register`: issue access + refresh + new CSRF, set all 4 cookies, return `AuthResponse` without `accessToken`.
  - `POST /api/auth/refresh`: read `ctf_refresh_token`, call `refreshTokenService.rotate(raw)`:
    - `INVALID` -> clear all 4 cookies, return `401 Unauthorized` with `ApiErrorResponse`.
    - `ROTATED` -> keep existing `ctf_csrf` cookie value (or issue a new one only if missing), write all 4 cookies (including new `refreshToken`), return `200 OK` with `AuthResponse` (empty `accessToken`, kept `csrfToken`).
    - `GRACE_HIT` -> keep existing `ctf_csrf` cookie value (or issue a new one only if missing), write `ctf_access_token`, `ctf_csrf`, `ctf_session` (leaving `ctf_refresh_token` untouched!), return `200 OK` with `AuthResponse` (empty `accessToken`, kept `csrfToken`).
  - `POST /api/auth/logout`: read `ctf_refresh_token` (if present), call `refreshTokenService.revokeByRawToken(raw, LOGOUT)`, clear all 4 cookies, return `204 No Content`.
- Updates on `AuthService`:
  - Optional `@Autowired` / setter `setRefreshTokenService(RefreshTokenService)` (keeps existing test constructors compiling untouched).
  - In `changePassword(...)`: revoke all existing refresh tokens via `refreshTokenService.revokeAllForUser(saved.getId(), PASSWORD_CHANGE)`.
  - In `adminResetPassword(...)`: revoke all existing refresh tokens via `refreshTokenService.revokeAllForUser(targetUser.getId(), ADMIN_RESET)`.
- Updates on `UserController.changeMyPassword(...)`:
  - After `authService.changePassword`, issue a fresh `accessToken`, fresh `refreshToken` (if `refreshTokenService != null`), and fresh `csrf`, and write session cookies so the user stays signed in on their current device.

- [ ] **Step 1: Write failing tests in `AuthCookieAndCsrfTest.java` and `AuthControllerRefreshTest.java`**

In `AuthCookieAndCsrfTest.java`:
- Update `writeAndClearSessionCookies` to assert all 4 cookies, `ctf_refresh_token` has `HttpOnly` + `Path=/api/auth` + 30d `Max-Age`, `ctf_access_token` has `HttpOnly` + `Path=/` + 30m `Max-Age`, `ctf_csrf` and `ctf_session` have `Path=/` + 30d `Max-Age`, and `clearSessionCookies` sends `Max-Age=0` with `Path=/api/auth` for `ctf_refresh_token`.
- Add `csrfFilterProtectsRefreshWhenOnlyRefreshCookieIsPresent`: `POST /api/auth/refresh` with only `ctf_refresh_token` + `ctf_csrf` (no `ctf_access_token`) returns `403` without/wrong `X-CSRF-TOKEN` and `200` with matching `X-CSRF-TOKEN`.
- Add `rateLimitAllows60RefreshRequestsPerMinuteAndBlocks61st`.
- Update `changeMyPasswordRotatesSessionCookiesAndInvalidatesPreviousJwt` to verify `ctf_refresh_token` is also issued on password change.

In `AuthControllerRefreshTest.java`:
- `refresh_rotatedKeepsExistingCsrfCookieAndSetsNewRefreshCookie`
- `refresh_rotatedWithoutExistingCsrfCookieIssuesFallbackCsrf` (covers Review Focus #2)
- `refresh_graceHitDoesNotOverwriteRefreshCookieAndKeepsCsrf`
- `refresh_invalidOrMissingCookieReturns401AndClearsAllFourCookies`
- `logout_revokesFamilyAndClearsAllFourCookiesEvenWhenCookieMissing` (covers Review Focus #3)

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && ./gradlew test --tests com.arcx.ctfplatform.common.security.AuthCookieAndCsrfTest --tests com.arcx.ctfplatform.auth.controller.AuthControllerRefreshTest --no-daemon`
Expected: FAIL

- [ ] **Step 3: Implement updates in `AuthCookieService`, `CsrfProtectingFilter`, `AuthRateLimitFilter`, `AuthController`, `AuthService`, and `UserController`**

Follow exact Interfaces block above. In `CsrfProtectingFilter`, check:
```java
boolean hasRefreshCookie = "/api/auth/refresh".equals(path)
        && authCookieService.readCookie(request, AuthCookieService.REFRESH_COOKIE).isPresent();
if ((hasAccessCookie || hasRefreshCookie) && !hasBearer && !authCookieService.isValidCsrf(request)) { ... }
```
In `AuthRateLimitFilter`, add `static final int MAX_REFRESH_REQUESTS_PER_MINUTE = 60;` for `"/api/auth/refresh"` with bucket prefix `"refresh:"`.
In `AuthController.refresh`, read `jwtService.getAccessTokenTtl()` (via injected `JwtService`) to build `AuthResponse` with `""` accessToken, `"Bearer"`, `jwtService.getAccessTokenTtl()`, user fields, and `csrf`. For `INVALID`, return `401` JSON `ApiErrorResponse` (using `TimeProvider`).

- [ ] **Step 4: Run backend test suite**

Run: `cd backend && ./gradlew test --no-daemon`
Expected: `BUILD SUCCESSFUL` (all existing + new tests pass).

- [ ] **Step 5: Commit**

```bash
git add backend/src/main/java/com/arcx/ctfplatform/common/security/AuthCookieService.java \
  backend/src/main/java/com/arcx/ctfplatform/common/security/CsrfProtectingFilter.java \
  backend/src/main/java/com/arcx/ctfplatform/common/security/AuthRateLimitFilter.java \
  backend/src/main/java/com/arcx/ctfplatform/auth/controller/AuthController.java \
  backend/src/main/java/com/arcx/ctfplatform/auth/service/AuthService.java \
  backend/src/main/java/com/arcx/ctfplatform/users/controller/UserController.java \
  backend/src/test/java/com/arcx/ctfplatform/common/security/AuthCookieAndCsrfTest.java \
  backend/src/test/java/com/arcx/ctfplatform/auth/controller/AuthControllerRefreshTest.java
git commit -m "feat(auth): wire refresh token cookies, CSRF/rate limits, and auth endpoints"
```

---

### Task 4: Frontend Single-Flight Transparent Refresh (`client.ts` & `materials.ts`)

**Files:**
- Modify: `frontend/src/shared/api/client.ts`
- Modify: `frontend/src/shared/api/services/materials.ts:90-103`
- Create: `frontend/src/shared/api/client.test.ts`

**Interfaces:**
- Produces from `frontend/src/shared/api/client.ts`:
  - `export async function fetchWithAuthRefresh(input: string, init?: RequestInit, options?: { skipRefresh?: boolean }): Promise<Response>`
    - Module-level `let inFlightRefresh: Promise<boolean> | null = null`.
    - `refreshSession()`: sends `POST /api/auth/refresh` with `credentials: "include"` and `X-CSRF-TOKEN` (if `ctf_csrf` cookie present).
      - `res.ok` -> resolves `true`.
      - `res.status === 401` -> resolves `false`.
      - `res.status === 403` or `res.status >= 500` or fetch rejection -> throws `ApiError` / network error (does **not** call `notifyUnauthorized()`).
      - Resets `inFlightRefresh = null` in `finally`.
    - `shouldSkipRefresh(path)`: returns `true` for `/api/auth/login`, `/api/auth/register`, `/api/auth/refresh`, `/api/auth/logout`, `/api/users/me/password` (match path prefix safely regardless of `API_BASE_URL`).
    - On `401` (when `!options?.skipRefresh && !shouldSkipRefresh(input)`): awaits `refreshSession()`. If `true`, rebuilds `Headers` with fresh `X-CSRF-TOKEN` for mutating methods, retries `fetch` **once**. If `false`, returns the `401` response so the caller triggers `notifyUnauthorized()`.
  - `apiRequest` and `downloadApiFile` both delegate their `fetch` call to `fetchWithAuthRefresh`.
  - `materials.ts` `fetchViewBlob` uses `fetchWithAuthRefresh(`${API_BASE_URL}/api/materials/${material.id}/view`)` instead of raw `fetch`.

- [ ] **Step 1: Write failing tests in `frontend/src/shared/api/client.test.ts`**

Use `vi.stubGlobal("fetch", ...)` and `document.cookie` setup/teardown. Cover:
1. `singleFlightRefresh`: 4 concurrent `apiRequest("/api/poker")` calls returning `401` trigger **exactly 1** `POST /api/auth/refresh`, then all 4 retry and resolve with `200` data.
2. `retriesMutatingRequestWithUpdatedCsrfAndPreservesBody`: `POST /api/poker` returns `401`, refresh updates `document.cookie = "ctf_csrf=new-csrf"`, retry sends `X-CSRF-TOKEN: new-csrf` and preserves the original JSON body (covers Review Focus #4).
3. `refreshReturning401CallsNotifyUnauthorizedOnceAndDoesNotLoop`: `GET /api/poker` returns `401`, `POST /api/auth/refresh` returns `401` -> `onUnauthorized` fires, `ctf_session` cleared, no second refresh call.
4. `refreshReturning500Or403OrNetworkErrorDoesNotCallNotifyUnauthorized`: `onUnauthorized` is **not** called, `ctf_session` cookie stays set, error rejects.
5. `skipsRefreshForAuthEndpointsAndPasswordChange`: `401` on `/api/users/me/password`, `/api/auth/login`, `/api/auth/refresh`, `/api/auth/logout` never calls `/api/auth/refresh`.
6. `secondConsecutive401AfterSuccessfulRefreshDoesNotLoop`: `GET /api/poker` `401` -> refresh `200` -> retry `401` -> calls `onUnauthorized`, does not call refresh a second time.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd frontend && npx vitest run src/shared/api/client.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement `fetchWithAuthRefresh` in `client.ts` and update `materials.ts`**

Ensure `notifyUnauthorized()` is called only once on unrecoverable `401` (not on `403` / `5xx` / network error thrown out of `refreshSession()`). Note: in `apiRequest`, when `fetchWithAuthRefresh` returns a `401` after `refreshSession()` returned `false`, `apiRequest` calls `notifyUnauthorized()` and throws `ApiError`; when `refreshSession()` throws (`5xx`/`403`/network), it propagates directly without hitting `notifyUnauthorized()`. Same in `downloadApiFile` and `fetchViewBlob`.

- [ ] **Step 4: Run frontend tests and build**

Run: `cd frontend && npx vitest run && npm run build`
Expected: all tests PASS and Vite/TS build succeeds.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/shared/api/client.ts \
  frontend/src/shared/api/services/materials.ts \
  frontend/src/shared/api/client.test.ts
git commit -m "feat(frontend): add single-flight transparent token refresh on 401"
```

---

### Task 5: End-to-End Verification & Final Check

- [ ] **Step 1: Inspect `git diff master~4..HEAD` or `git log -n 5 --stat` for cleanliness**

Confirm only scoped files are changed, no stray logs or raw tokens logged, no leftover TODOs.

- [ ] **Step 2: Run full backend test suite + bootJar if not already run after last backend edit**

Run: `cd backend && ./gradlew test bootJar --no-daemon`
Expected: `BUILD SUCCESSFUL`

- [ ] **Step 3: Commit spec + plan docs (if not yet committed)**

Wait — if executing in the same branch, commit `docs/superpowers/specs/2026-12-19-jwt-refresh-session-design.md` and `docs/superpowers/plans/2026-12-19-jwt-refresh-session.md` alongside or as a `docs(auth):` commit right before execution.

```bash
git add docs/superpowers/specs/2026-12-19-jwt-refresh-session-design.md \
  docs/superpowers/plans/2026-12-19-jwt-refresh-session.md
git commit -m "docs(auth): add design spec and plan for JWT refresh sessions"
```
