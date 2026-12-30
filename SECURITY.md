# Security Policy

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities.

Instead, report suspected vulnerabilities privately using **GitHub Private Security Advisories**:

- https://github.com/ArcxExe/project-CTF/security/advisories/new

Please include:
- A clear description of the vulnerability and its potential impact.
- Steps to reproduce or a minimal proof of concept.
- Affected component(s) (`backend`, `frontend`, `telegram`, `arch-wisp`, or Docker/Nginx configuration).
- Any suggested fix or mitigation, if available.

We will acknowledge reports and work on a fix as promptly as possible.

## Built-in Security Controls

- **Authentication & Sessions:** Stateless JWT access tokens paired with rotating refresh tokens stored in `HttpOnly`, `SameSite` cookies (`ctf_access_token`, `ctf_refresh_token`), with `Secure` enabled by default in production (`COOKIE_SECURE=true`).
- **CSRF Protection:** Double-submit cookie pattern (`ctf_csrf` cookie matched against `X-CSRF-TOKEN` header) enforced on cookie-authenticated mutating requests.
- **Password & Flag Hashing:** Passwords hashed with BCrypt; CTF flags hashed with HMAC-SHA256 using a dedicated `FLAG_PEPPER` secret (must differ from `JWT_SECRET` in production).
- **Brute-force & Abuse Protection:** Login lockout after repeated failures, per-user flag submission rate limits, and Nginx rate limiting (`auth_limit`, `api_limit`, `upload_limit`).
- **Real-time SSE Tickets:** Short-lived single-use tickets (30 s TTL) for SSE streams, with Nginx access logs stripping query strings.
- **Reverse Proxy Hardening:** Security headers (`CSP`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and `HSTS` over TLS), `/actuator` blocked externally by Nginx.
- **Optional Module Isolation:**
  - `arch-wisp` requires authenticated Nginx `auth_request`, runs read-only with `cap_drop: [ALL]`, and enforces strict SSRF filtering on hostnames, IPv4/IPv6 CIDRs, and ports.
  - `telegram` publishes no host ports, runs read-only with `cap_drop: [ALL]`, and encrypts bot token / proxy credentials at rest using a key derived from `CHAT_BRIDGE_SECRET`.
- **Production Demo Guard:** Seeded demo accounts are disabled and automatically blocked at startup when `DEMO_ACCOUNTS_ENABLED=false` (enforced in `docker-compose.prod.yml`).

## Production Hardening Checklist

Before exposing a self-hosted instance to the internet:

1. Generate strong, unique values for `DB_PASSWORD`, `JWT_SECRET` (Base64, >= 32 bytes decoded), `FLAG_PEPPER` (different from `JWT_SECRET`), and `CHAT_BRIDGE_SECRET`.
2. Terminate TLS with valid certificates in `./certs/` (`fullchain.pem`, `privkey.pem`) and keep `COOKIE_SECURE=true`.
3. Keep `SPRINGDOC_ENABLED=false` in production (default in `docker-compose.prod.yml`).
4. Keep backend port `8080` bound to `127.0.0.1` only (default in `docker-compose.prod.yml`).
5. Never commit `.env`, `*.pem`, `*.key`, or database dumps to version control.
6. Set `ADMIN_INITIAL_*` on first boot (or immediately rotate any bootstrap admin password) and keep `DEMO_ACCOUNTS_ENABLED=false`.
7. If enabling `telegram` or `AI support`, review data privacy requirements before sending student names or messages to external services.
