# AI Support Chat Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a configurable AI support chat for students (`/participant/support`) with Markdown rendering and safe DB-only platform context, controlled from an admin settings page (`/admin/ai-support`) supporting OpenRouter, Google Gemini, and OpenAI-compatible providers.

**Architecture:** New `com.arcx.ctfplatform.support` backend module on Java 21 / Spring Boot 3.5 using Flyway `V44`, AES-256-GCM encrypted API key storage, native `java.net.http.HttpClient` adapters (no external AI SDKs), read-only reuse of existing domain services for student context, and transaction-free LLM HTTP calls. Frontend adds `AdminAiSupportPage` and `ParticipantSupportPage` reusing the existing `MarkdownContent` component.

**Tech Stack:** Java 21, Spring Boot 3.5.14, Spring Data JPA, Spring Security, PostgreSQL 16 + Flyway, JUnit 5 + Mockito + MockMvc; React 18, TypeScript, Vite, Tailwind CSS, Radix UI, existing `MarkdownContent`, Vitest + Testing Library.

**Spec:** [docs/superpowers/specs/2026-12-17-ai-support-chat-design.md](../specs/2026-12-17-ai-support-chat-design.md)

## Global Constraints

- Zero new Gradle or npm dependencies (use built-in `java.net.http.HttpClient`, JCA `AES/GCM/NoPadding`, and existing `MarkdownContent`).
- Never pass `CtfTask.flag`, `CtfTask.solutionInternal`, quiz questions/answers, `GradebookRowDto.studentCode`/`token`, or other students' data into LLM prompts.
- Never return plaintext API keys in REST responses, logs, or `AuditLog`.
- Never hold an open DB transaction (`@Transactional`) while executing external LLM HTTP requests.
- LLM HTTP client timeouts: `connectTimeout = 10s`, `requestTimeout = 45s` (below `nginx.conf` 60s `proxy_read_timeout`).
- Admin endpoints under `/api/admin/ai-support/**` require `hasAnyRole('ADMIN', 'INSTRUCTOR')`; student endpoints under `/api/support/**` require `isAuthenticated()`.
- Next Flyway migration is `V44__create_ai_support_tables.sql`.
- Follow `AGENTS.md`: create a local Conventional Commit after each verified task; never run `git push`.

## Review Focus

1. Soft-clearing chat (`DELETE /api/support/chat/messages`) must NOT reset the student's daily message quota -> pinned in Task 4 (`AiSupportChatServiceTest.clearChatDoesNotResetDailyLimit`).
2. Provider HTTP error bodies that echo the Bearer token / API key must have the secret redacted before surfacing to `last_error` or logs -> pinned in Task 2 (`AiLlmClientTest.sanitizesApiKeyFromProviderErrorBody`).
3. An authenticated user without a linked `Student` record (e.g., admin/instructor or unlinked account) must receive a graceful fallback note in context instead of throwing -> pinned in Task 3 (`AiContextBuilderTest.handlesUserWithoutLinkedStudentGracefully`).
4. Admin setting `clearApiKey = true` while keeping `enabled = true` and providing no new key must be rejected with `400 Bad Request` -> pinned in Task 4 (`AiSupportSettingsServiceTest.rejectsEnablingWhenClearingApiKeyWithoutReplacement`).
5. Concurrent message sends from the same user must reject the second in-flight request with `409 Conflict` and always release the lock in `finally`, even when the provider throws -> pinned in Task 4 (`AiSupportChatServiceTest.rejectsConcurrentRequestAndReleasesLockOnFailure`).

---

### Task 1: Database Migration, Entities, Repositories & API Key Cipher

**Files:**
- Create: `backend/src/main/resources/db/migration/V44__create_ai_support_tables.sql`
- Modify: `backend/src/main/resources/application.yml`
- Modify: `backend/.env.example`
- Create: `backend/src/main/java/com/arcx/ctfplatform/support/entity/AiProvider.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/support/entity/AiChatRole.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/support/entity/AiSupportSettings.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/support/entity/AiChatMessage.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/support/repository/AiSupportSettingsRepository.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/support/repository/AiChatMessageRepository.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/support/crypto/AiSecretCipher.java`
- Test: `backend/src/test/java/com/arcx/ctfplatform/support/crypto/AiSecretCipherTest.java`

**Interfaces:**
- Consumes: `app.security.jwt.secret` and optional `app.ai.encryption-key` from `application.yml`.
- Produces:
  - `AiProvider`: `OPENROUTER("deepseek/deepseek-chat", "https://openrouter.ai/api/v1")`, `GEMINI("gemini-2.5-flash-lite", "https://generativelanguage.googleapis.com/v1beta")`, `OPENAI_COMPATIBLE("gpt-4o-mini", null)` with `defaultModel()` and `officialBaseUrl()`.
  - `AiChatRole`: `USER`, `ASSISTANT`.
  - `AiSupportSettingsRepository`: `JpaRepository<AiSupportSettings, Short>`.
  - `AiChatMessageRepository`:
    - `List<AiChatMessage> findByUserIdAndClearedAtIsNullOrderByCreatedAtAsc(UUID userId)`
    - `List<AiChatMessage> findByUserIdAndClearedAtIsNullOrderByCreatedAtDesc(UUID userId, Pageable pageable)`
    - `long countByUserIdAndRoleAndCreatedAtGreaterThanEqual(UUID userId, AiChatRole role, Instant since)`
    - `long countByRoleAndCreatedAtGreaterThanEqual(AiChatRole role, Instant since)`
    - `long countByRole(AiChatRole role)`
    - `long countDistinctUsersByRoleAndCreatedAtGreaterThanEqual(AiChatRole role, Instant since)`
    - `int softClearActiveByUserId(UUID userId, Instant clearedAt)`
  - `AiSecretCipher`: `encrypt(String plaintext) -> String`, `decrypt(String encrypted) -> String`, `mask(String plaintext) -> String`.

- [ ] **Step 1: Write the failing test `AiSecretCipherTest`**

```java
class AiSecretCipherTest {
    @Test
    void encryptsAndDecryptsRoundTripWithUniqueIv() {
        AiSecretCipher cipher = new AiSecretCipher("", "test-jwt-secret-value-for-derivation");
        String first = cipher.encrypt("sk-or-v1-secret-123456");
        String second = cipher.encrypt("sk-or-v1-secret-123456");
        assertTrue(first.startsWith("v1:"));
        assertNotEquals(first, second);
        assertEquals("sk-or-v1-secret-123456", cipher.decrypt(first));
    }

    @Test
    void usesExplicitEncryptionKeyWhenProvided() {
        AiSecretCipher explicit = new AiSecretCipher("my-dedicated-ai-key", "jwt-secret");
        AiSecretCipher fallback = new AiSecretCipher("", "jwt-secret");
        String encrypted = explicit.encrypt("AIzaSySecretKey1234");
        assertEquals("AIzaSySecretKey1234", explicit.decrypt(encrypted));
        assertThrows(IllegalStateException.class, () -> fallback.decrypt(encrypted));
    }

    @Test
    void masksLongAndShortKeysSafely() {
        AiSecretCipher cipher = new AiSecretCipher("", "jwt");
        assertEquals("sk-o...5678", cipher.mask("sk-or-v1-12345678"));
        assertEquals("****", cipher.mask("shortkey"));
        assertNull(cipher.mask("   "));
    }
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/arcx/code/project-CTF/backend && ./gradlew test --tests "com.arcx.ctfplatform.support.crypto.AiSecretCipherTest"`
Expected: FAIL with compilation error (`AiSecretCipher` not found).

- [ ] **Step 3: Create Flyway migration `V44__create_ai_support_tables.sql` and update config**

Create `V44__create_ai_support_tables.sql` with singleton `ai_support_settings` (`id = 1`, all spec columns and `CHECK` constraints, plus initial `INSERT ... ON CONFLICT (id) DO NOTHING`) and `ai_chat_messages` (UUID PK, `user_id` FK `ON DELETE CASCADE`, `role` check, `cleared_at`, and both indexes `idx_ai_chat_messages_user_active` and `idx_ai_chat_messages_user_role_created`).
Add `app.ai.encryption-key: ${AI_SETTINGS_ENCRYPTION_KEY:}` to `backend/src/main/resources/application.yml` and `# AI_SETTINGS_ENCRYPTION_KEY=` to `backend/.env.example`.

- [ ] **Step 4: Implement `AiProvider`, `AiChatRole`, `AiSupportSettings`, `AiChatMessage`, repositories, and `AiSecretCipher`**

Implement `AiSecretCipher` as a `@Component` taking `@Value("${app.ai.encryption-key:}") String explicitKey` and `@Value("${app.security.jwt.secret}") String jwtSecret`, deriving a 256-bit `SecretKeySpec` via `SHA-256`, and encrypting with `AES/GCM/NoPadding` (`12`-byte `SecureRandom` IV, `128`-bit tag, `v1:<base64>`).

- [ ] **Step 5: Run `AiSecretCipherTest` to verify it passes**

Run: `cd /home/arcx/code/project-CTF/backend && ./gradlew test --tests "com.arcx.ctfplatform.support.crypto.AiSecretCipherTest"`
Expected: PASS (3 tests).

- [ ] **Step 6: Commit**

```bash
git add backend/src/main/resources/db/migration/V44__create_ai_support_tables.sql backend/src/main/resources/application.yml backend/.env.example backend/src/main/java/com/arcx/ctfplatform/support/ backend/src/test/java/com/arcx/ctfplatform/support/crypto/AiSecretCipherTest.java
git commit -m "feat(support): add AI support tables, entities, repositories and token cipher"
```

---

### Task 2: LLM Provider HTTP Adapters (`AiLlmClient`)

**Files:**
- Create: `backend/src/main/java/com/arcx/ctfplatform/support/llm/AiLlmMessage.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/support/llm/AiLlmRequest.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/support/llm/AiLlmException.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/support/llm/AiHttpTransport.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/support/llm/AiLlmClient.java`
- Test: `backend/src/test/java/com/arcx/ctfplatform/support/llm/AiLlmClientTest.java`

**Interfaces:**
- Consumes: `AiProvider`, `ObjectMapper`.
- Produces:
  - `record AiLlmMessage(String role, String content)`
  - `record AiLlmRequest(AiProvider provider, String apiBaseUrl, String apiKey, String model, List<AiLlmMessage> messages)`
  - `AiLlmException(String message, int httpStatus)`
  - `interface AiHttpTransport { HttpResult postJson(String url, Map<String, String> headers, String jsonBody, Duration requestTimeout); record HttpResult(int statusCode, String body) {} }`
  - `AiLlmClient.complete(AiLlmRequest request) -> String`
  - `AiLlmClient.validateCustomBaseUrl(String rawUrl) -> String`

- [ ] **Step 1: Write the failing test `AiLlmClientTest`**

```java
class AiLlmClientTest {
    @Test
    void sendsOpenRouterRequestAndParsesArrayContent() { /* mock AiHttpTransport, assert URL https://openrouter.ai/api/v1/chat/completions, Bearer header, choices[0].message.content */ }

    @Test
    void sendsGeminiRequestMergingConsecutiveRolesAndSystemInstruction() { /* assert URL https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent, x-goog-api-key header, merged user turns, system_instruction */ }

    @Test
    void validatesOpenAiCompatibleBaseUrlAndRejectsInvalidSchemes() {
        assertEquals("http://localhost:11434/v1", AiLlmClient.validateCustomBaseUrl("http://localhost:11434/v1///"));
        assertThrows(IllegalArgumentException.class, () -> AiLlmClient.validateCustomBaseUrl("ftp://example.com"));
        assertThrows(IllegalArgumentException.class, () -> AiLlmClient.validateCustomBaseUrl("   "));
    }

    @Test
    void sanitizesApiKeyFromProviderErrorBody() {
        String secret = "sk-or-secret-token-999";
        AiHttpTransport transport = (url, headers, body, timeout) ->
                new AiHttpTransport.HttpResult(401, "Invalid key: Bearer " + secret + " rejected");
        AiLlmClient client = new AiLlmClient(transport, new ObjectMapper());
        AiLlmException ex = assertThrows(AiLlmException.class, () ->
                client.complete(new AiLlmRequest(AiProvider.OPENROUTER, null, secret, "deepseek/deepseek-chat", List.of(new AiLlmMessage("user", "hi")))));
        assertFalse(ex.getMessage().contains(secret));
        assertTrue(ex.getMessage().contains("401"));
    }

    @Test
    void throwsOnBlankProviderReply() { /* assert AiLlmException when choices[0].message.content is whitespace */ }
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/arcx/code/project-CTF/backend && ./gradlew test --tests "com.arcx.ctfplatform.support.llm.AiLlmClientTest"`
Expected: FAIL with compilation error.

- [ ] **Step 3: Implement `AiLlmMessage`, `AiLlmRequest`, `AiLlmException`, `AiHttpTransport`, and `AiLlmClient`**

Default `AiHttpTransport` implementation (`@Component`) uses `java.net.http.HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build()` and `HttpRequest.newBuilder().timeout(Duration.ofSeconds(45))`. `AiLlmClient` builds OpenAI-compatible payloads for `OPENROUTER` / `OPENAI_COMPATIBLE` and Gemini `generateContent` payloads (merging consecutive same-role messages, `system` -> `system_instruction`) for `GEMINI`. `sanitizeError` strips `apiKey` occurrences and truncates error detail to 300 chars.

- [ ] **Step 4: Run `AiLlmClientTest` to verify it passes**

Run: `cd /home/arcx/code/project-CTF/backend && ./gradlew test --tests "com.arcx.ctfplatform.support.llm.AiLlmClientTest"`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add backend/src/main/java/com/arcx/ctfplatform/support/llm/ backend/src/test/java/com/arcx/ctfplatform/support/llm/AiLlmClientTest.java
git commit -m "feat(support): add OpenRouter, Gemini and OpenAI-compatible LLM adapters"
```

---

### Task 3: Platform Context Builder (`AiContextBuilder`)

**Files:**
- Create: `backend/src/main/java/com/arcx/ctfplatform/support/service/AiSupportDefaults.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/support/service/AiContextBuilder.java`
- Test: `backend/src/test/java/com/arcx/ctfplatform/support/service/AiContextBuilderTest.java`

**Interfaces:**
- Consumes: `GradebookService.getMyGradebookRow(String)`, `AttendanceService.getStudentAttendanceByUserId(UUID)`, `GradingService.loadAllValidScales()`, `CourseMaterialService.listMaterials(User, null, null, null, null, true, null)`, `CompetitionService.getCompetitionsForUser(User, true)`, `StudentRepository.findByUserId(UUID)`, `AttemptRepository.findAllByStudentId(UUID)`.
- Produces:
  - `AiSupportDefaults`: `DEFAULT_SYSTEM_PROMPT`, `SAFETY_GUARD_INSTRUCTIONS`, `Map<AiProvider, String> providerDefaults()`.
  - `AiContextBuilder`:
    - `String buildPlatformContext(User currentUser, AiSupportSettings settings)`
    - `String buildFullSystemPrompt(User currentUser, AiSupportSettings settings)`

- [ ] **Step 1: Write the failing test `AiContextBuilderTest`**

```java
class AiContextBuilderTest {
    @Test
    void buildsAllEnabledSectionsWithoutSensitiveIdentifiersOrFlags() {
        // Mock gradebook row (with studentCode="SECRET-CODE", token="SECRET-TOK"), attendance, grading scale,
        // published material, and competition with CtfTaskResponse + solved Attempt.
        // Assert context includes group, labs/KT/CTF scores, scale thresholds, material title, task title + [РЕШЕНО],
        // and strictly excludes "SECRET-CODE" and "SECRET-TOK".
    }

    @Test
    void handlesUserWithoutLinkedStudentGracefully() {
        // GradebookService.getMyGradebookRow -> Optional.empty(), StudentRepository.findByUserId -> Optional.empty()
        // Assert no exception and output contains "Профиль студента к аккаунту не привязан".
    }

    @Test
    void respectsSectionTogglesAndMaxContextCharsBudget() {
        // Toggle off materials & CTF tasks -> omitted; set maxContextChars = 1000 -> result.length() <= 1000.
    }

    @Test
    void fullSystemPromptAlwaysIncludesSafetyGuard() {
        // Assert buildFullSystemPrompt contains user systemPrompt + AiSupportDefaults.SAFETY_GUARD_INSTRUCTIONS.
    }
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/arcx/code/project-CTF/backend && ./gradlew test --tests "com.arcx.ctfplatform.support.service.AiContextBuilderTest"`
Expected: FAIL with compilation error.

- [ ] **Step 3: Implement `AiSupportDefaults` and `AiContextBuilder`**

`AiContextBuilder` collects enabled sections in priority order (student progress -> grading scale -> materials -> CTF tasks), calling `GradebookRowDto.withoutSensitiveIdentifiers()` and never reading `CtfTask` entities directly (only `CtfTaskResponse` via `CompetitionService.getCompetitionsForUser(currentUser, true)`). Truncates cleanly to `settings.getMaxContextChars()`.

- [ ] **Step 4: Run `AiContextBuilderTest` to verify it passes**

Run: `cd /home/arcx/code/project-CTF/backend && ./gradlew test --tests "com.arcx.ctfplatform.support.service.AiContextBuilderTest"`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add backend/src/main/java/com/arcx/ctfplatform/support/service/AiSupportDefaults.java backend/src/main/java/com/arcx/ctfplatform/support/service/AiContextBuilder.java backend/src/test/java/com/arcx/ctfplatform/support/service/AiContextBuilderTest.java
git commit -m "feat(support): add safe platform context builder for AI chat"
```

---

### Task 4: Settings Service, Persistence Helper & Chat Service

**Files:**
- Create: `backend/src/main/java/com/arcx/ctfplatform/support/dto/AdminAiSupportStatsDto.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/support/dto/AdminAiSupportSettingsResponse.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/support/dto/AdminAiSupportSettingsUpdateRequest.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/support/dto/AdminAiSupportTestRequest.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/support/dto/AdminAiSupportTestResponse.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/support/dto/SupportChatMessageDto.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/support/dto/SupportChatStateResponse.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/support/dto/SupportSendMessageRequest.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/support/dto/SupportSendMessageResponse.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/support/service/AiSupportSettingsService.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/support/service/AiSupportChatPersistence.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/support/service/AiSupportChatService.java`
- Test: `backend/src/test/java/com/arcx/ctfplatform/support/service/AiSupportSettingsServiceTest.java`
- Test: `backend/src/test/java/com/arcx/ctfplatform/support/service/AiSupportChatServiceTest.java`

**Interfaces:**
- Consumes: `AiSupportSettingsRepository`, `AiChatMessageRepository`, `AiSecretCipher`, `AiLlmClient`, `AiContextBuilder`, `AuditService`, `TimeProvider`.
- Produces:
  - `AiSupportSettingsService`:
    - `AdminAiSupportSettingsResponse getAdminSettings()`
    - `AdminAiSupportSettingsResponse updateSettings(AdminAiSupportSettingsUpdateRequest req, User actor)`
    - `AdminAiSupportTestResponse testConnection(AdminAiSupportTestRequest req)`
    - `void recordProviderError(String message)` / `void clearProviderError()`
  - `AiSupportChatService`:
    - `SupportChatStateResponse getChatState(User currentUser)`
    - `SupportSendMessageResponse sendMessage(User currentUser, String rawContent)`
    - `void clearChat(User currentUser)`

- [ ] **Step 1: Write failing tests `AiSupportSettingsServiceTest` and `AiSupportChatServiceTest`**

In `AiSupportSettingsServiceTest`:
- `keepsExistingApiKeyWhenUpdateLeavesApiKeyBlank`
- `rejectsEnablingWhenClearingApiKeyWithoutReplacement` (expects `ResponseStatusException` 400)
- `rejectsOpenAiCompatibleWithoutValidBaseUrl` (expects `ResponseStatusException` 400)
- `masksKeyAndLogsAuditWithoutPlaintextSecret`
- `testConnectionUsesStoredKeyWhenRequestKeyOmittedAndClearsLastErrorOnSuccess`

In `AiSupportChatServiceTest`:
- `returnsDisabledStateWhenNotEnabledOrMissingKey`
- `sendsMessageSavesExchangeAndDecrementsRemainingToday`
- `clearChatDoesNotResetDailyLimit` (soft-cleared user messages still count toward `dailyMessageLimit`; 429 thrown when limit reached)
- `rejectsConcurrentRequestAndReleasesLockOnFailure` (using a `CountDownLatch` in mock `AiLlmClient`: second concurrent call gets `409 Conflict`; when first call throws `AiLlmException`, lock is released so a third call proceeds)
- `doesNotSaveMessagesOrConsumeQuotaWhenProviderFails`

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd /home/arcx/code/project-CTF/backend && ./gradlew test --tests "com.arcx.ctfplatform.support.service.*"`
Expected: FAIL with compilation error.

- [ ] **Step 3: Create the 9 DTO records and implement `AiSupportSettingsService`, `AiSupportChatPersistence`, `AiSupportChatService`**

Key rules:
- `AiSupportChatService.sendMessage` MUST NOT be `@Transactional`. It acquires a per-user lock in `ConcurrentHashMap.newKeySet()`, calls `AiSupportChatPersistence.loadSendSnapshot(currentUser)` (`@Transactional(readOnly = true)`), calls `aiLlmClient.complete(...)` outside any DB transaction, then calls `AiSupportChatPersistence.saveExchange(...)` (`@Transactional`). On `AiLlmException`, calls `settingsService.recordProviderError(...)` and throws `ResponseStatusException(HttpStatus.BAD_GATEWAY, "ИИ-помощник временно недоступен, попробуйте позже")`.

- [ ] **Step 4: Run service tests to verify they pass**

Run: `cd /home/arcx/code/project-CTF/backend && ./gradlew test --tests "com.arcx.ctfplatform.support.service.*"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/src/main/java/com/arcx/ctfplatform/support/dto/ backend/src/main/java/com/arcx/ctfplatform/support/service/ backend/src/test/java/com/arcx/ctfplatform/support/service/
git commit -m "feat(support): add AI support settings and chat services with quota and concurrency guards"
```

---

### Task 5: REST Controllers & Full Backend Test Suite

**Files:**
- Create: `backend/src/main/java/com/arcx/ctfplatform/support/controller/AdminAiSupportController.java`
- Create: `backend/src/main/java/com/arcx/ctfplatform/support/controller/SupportChatController.java`
- Test: `backend/src/test/java/com/arcx/ctfplatform/support/controller/AdminAiSupportControllerTest.java`
- Test: `backend/src/test/java/com/arcx/ctfplatform/support/controller/SupportChatControllerTest.java`

**Interfaces:**
- Consumes: `AiSupportSettingsService`, `AiSupportChatService`.
- Produces HTTP endpoints:
  - `GET /api/admin/ai-support/settings`
  - `PUT /api/admin/ai-support/settings`
  - `POST /api/admin/ai-support/test`
  - `GET /api/support/chat`
  - `POST /api/support/chat/messages`
  - `DELETE /api/support/chat/messages`

- [ ] **Step 1: Write failing controller tests `AdminAiSupportControllerTest` and `SupportChatControllerTest`**

Follow `LotteryRatingControllerTest` pattern (`MockMvcBuilders.standaloneSetup(...).setControllerAdvice(new GlobalExceptionHandler(new TimeProvider(Clock.systemUTC())))`). Verify JSON serialization, validation 400 on blank message / out-of-range limits, 200 on valid GET/PUT/POST, and 204/200 on DELETE.

- [ ] **Step 2: Run controller tests to verify they fail**

Run: `cd /home/arcx/code/project-CTF/backend && ./gradlew test --tests "com.arcx.ctfplatform.support.controller.*"`
Expected: FAIL with compilation error.

- [ ] **Step 3: Implement `AdminAiSupportController` and `SupportChatController`**

- [ ] **Step 4: Run controller tests and full backend suite**

Run: `cd /home/arcx/code/project-CTF/backend && ./gradlew test`
Expected: PASS (all existing + new backend tests green).

- [ ] **Step 5: Commit**

```bash
git add backend/src/main/java/com/arcx/ctfplatform/support/controller/ backend/src/test/java/com/arcx/ctfplatform/support/controller/
git commit -m "feat(support): expose admin and student AI support REST endpoints"
```

---

### Task 6: Frontend Types, API Client, Navigation & Admin Settings Page

**Files:**
- Create: `frontend/src/shared/types/support.ts`
- Create: `frontend/src/shared/api/services/support.ts`
- Modify: `frontend/src/widgets/AppLayout/AppLayout.tsx`
- Modify: `frontend/src/app/router.tsx`
- Create: `frontend/src/pages/AdminAiSupportPage.tsx`
- Test: `frontend/src/pages/AdminAiSupportPage.test.tsx`

**Interfaces:**
- Consumes: `apiRequest` (`@/shared/api/client`), `PageHeader`, `Card`, `Button`, `Input`, `Badge`, `useToastStore`.
- Produces:
  - `support.ts` TypeScript types matching backend DTOs (`AiProvider`, `AdminAiSupportSettings`, `AdminAiSupportSettingsUpdate`, `AdminAiSupportTestRequest`, `AdminAiSupportTestResponse`, `SupportChatState`, `SupportSendMessageResponse`).
  - `supportApi` (`getAdminSettings`, `updateAdminSettings`, `testConnection`, `getChatState`, `sendMessage`, `clearChat`).
  - Routes `/admin/ai-support` (`AdminAiSupportPage`) and `/participant/support` (`ParticipantSupportPage`) wired in `router.tsx` and `AppLayout.tsx`.

- [ ] **Step 1: Write the failing test `AdminAiSupportPage.test.tsx`**

Test:
- loads and displays masked key badge, stats, provider select, system prompt, context checkboxes, and limits;
- hides Base URL input for `OPENROUTER`/`GEMINI` and shows it when switching to `OPENAI_COMPATIBLE`;
- resets system prompt on «Сбросить по умолчанию» click;
- sends draft payload on «Проверить подключение» and displays latency/preview;
- saves settings on «Сохранить».

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/arcx/code/project-CTF/frontend && npx vitest run src/pages/AdminAiSupportPage.test.tsx`
Expected: FAIL (module not found).

- [ ] **Step 3: Create `support.ts`, `supportApi`, update `AppLayout.tsx` & `router.tsx`, and implement `AdminAiSupportPage.tsx`**

Note: `ParticipantSupportPage.tsx` can be stubbed minimally or implemented in Task 7 (if lazy-imported in `router.tsx`, create `ParticipantSupportPage.tsx` in Task 7 before `npm run build` — or create a minimal placeholder now if needed for `tsc -b`).

- [ ] **Step 4: Run `AdminAiSupportPage.test.tsx` to verify it passes**

Run: `cd /home/arcx/code/project-CTF/frontend && npx vitest run src/pages/AdminAiSupportPage.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/shared/types/support.ts frontend/src/shared/api/services/support.ts frontend/src/widgets/AppLayout/AppLayout.tsx frontend/src/app/router.tsx frontend/src/pages/AdminAiSupportPage.tsx frontend/src/pages/AdminAiSupportPage.test.tsx
git commit -m "feat(support): add admin AI support settings page and navigation"
```

---

### Task 7: Student Support Chat Page (`ParticipantSupportPage`) & Full Verification

**Files:**
- Create: `frontend/src/pages/ParticipantSupportPage.tsx`
- Test: `frontend/src/pages/ParticipantSupportPage.test.tsx`

**Interfaces:**
- Consumes: `supportApi`, `MarkdownContent` (`@/shared/ui/MarkdownContent/MarkdownContent`), `Modal`, `PageHeader`, `Card`, `Button`, `Badge`, `useToastStore`.
- Produces: `ParticipantSupportPage` rendered at `/participant/support`.

- [ ] **Step 1: Write the failing test `ParticipantSupportPage.test.tsx`**

Test:
- renders unavailable notice when `enabled = false` or `configured = false`;
- renders starter prompt buttons in empty state and sends prompt on click;
- renders assistant messages via Markdown (`MarkdownContent`: headings/lists/code blocks) and user messages as plain text;
- sends message on Enter (and does not send on Shift+Enter), updates `remainingToday`, disables input when `remainingToday === 0`;
- opens confirmation `Modal` on «Очистить чат» and calls `supportApi.clearChat()` on confirm.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /home/arcx/code/project-CTF/frontend && npx vitest run src/pages/ParticipantSupportPage.test.tsx`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `ParticipantSupportPage.tsx`**

- [ ] **Step 4: Run full frontend tests, frontend build, and backend tests**

Run:
- `cd /home/arcx/code/project-CTF/frontend && npm test && npm run build`
- `cd /home/arcx/code/project-CTF/backend && ./gradlew test`
Expected: All Vitest tests pass, TypeScript + Vite build succeeds with 0 errors, all Gradle JUnit tests pass.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/pages/ParticipantSupportPage.tsx frontend/src/pages/ParticipantSupportPage.test.tsx
git commit -m "feat(support): add student AI support chat page with Markdown rendering"
```
