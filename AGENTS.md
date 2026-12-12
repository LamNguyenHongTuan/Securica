# CyberScout — Production Engineering & Agent Guidelines (`AGENTS.md`)

> **Mandatory Reading:** Every human engineer and autonomous coding agent working in this repository MUST read and obey every constraint in this document before modifying code, schemas, infrastructure, or tests.

---

## 1. Project Overview

**CyberScout** is a multiplayer 2D educational cybersecurity web game built for children. Players join small squad rooms, navigate interactive 2D scenarios using kid-friendly mechanics, communicate exclusively via predefined quick emotes, and earn badges through server-verified cybersecurity challenges.

### Core Product & Operational Constraints

- **Concurrency & Room Capacity Ceiling:**
  - Hard platform cap of **40 concurrent players** (**10 active rooms × max 4 players per room**).
  - Enforced atomically server-side (Upstash Redis + PostgreSQL) before admitting players or creating rooms.
- **Emote-Only Social Design (Zero Free-Text Chat):**
  - Players communicate strictly via **6 predefined quick stickers/emotes**.
  - **STRICTLY NO free-text chat input, message textareas, custom status strings, or arbitrary text broadcasts** anywhere in the UI, API payloads, database tables, or Supabase Realtime channels.
- **Staged Extensible Minigame Roadmap (6 Total):**
  - All 2D minigames are registered in a single central **Minigame Registry** at `src/lib/games/registry.ts`.
  - **Milestone 1 (Active):** 3 minigames active.
  - **Milestone 2 (Planned Expansion):** Expand to all 6 minigames active via registry flags without rewriting room or scoring orchestration.
  - Each match randomly selects **`Math.min(4, activeGames.length)`** minigames on the server and synchronizes that exact round sequence across all players in the room.
- **Anti-Slop 2D Kid-Friendly UI:**
  - Tactile, joyful, rounded 2D design (`rounded-2xl` / `rounded-3xl`), clear iconography, and purposeful Framer Motion / Konva interactions.
  - **Minimum touch target size:** `>= 48px × 48px` (`min-h-12 min-w-12`) for every interactive button, sticker, card, and canvas control.
  - **Dialogue brevity:** Maximum **2 short lines per dialogue box** to ensure readability for young players.

---

## 2. Tech Stack & Architecture

### Technology Matrix

| Layer | Technology | Responsibility |
| --- | --- | --- |
| **Framework** | Next.js 15 (App Router, TypeScript strict) | SSR/RSC pages, Route Handlers (`src/app/api/**`), `middleware.ts` security headers |
| **Styling & Motion** | Tailwind CSS, Framer Motion | Kid-friendly rounded 2D UI shell, spring transitions, `>=48px` interactive targets |
| **2D Game Canvas** | Konva (`konva` / `react-konva`) | Interactive 2D minigame scenes, drag/tap/inspect mechanics |
| **ORM & Schema** | Prisma | Type-safe PostgreSQL access & migrations from Next.js server routes |
| **Database & Realtime** | Supabase PostgreSQL & Supabase Realtime | Persistent state with strict RLS; room-scoped `room:{code}` state & emote sync |
| **Rate Limit & Ephemeral State** | Upstash Redis | Sliding-window rate limiting, Turnstile replay/abuse throttling, room/player slot counters |
| **AI Scenarios** | Google Gemini API (server-side only) | Dynamic hint/scenario flavor wrapped in strict Zod + safety guardrails with static DB fallback |
| **Bot & DDoS Protection** | Cloudflare Turnstile | Server-verified challenge on Registration and Room Creation |
| **E2E Verification** | Playwright | Full-stack browser, multiplayer, security-header, and anti-cheat verification |

### Target Directory Blueprint

```text
├── .github/workflows/        # CI/CD (npm audit, typecheck, lint, Playwright E2E)
├── prisma/                   # Prisma schema, migrations, and static fallback seed data
├── supabase/migrations/      # PostgreSQL RLS policies and Supabase Realtime auth helpers
├── src/
│   ├── middleware.ts         # Per-request CSP nonce + HTTP security headers
│   ├── app/
│   │   ├── (auth)/           # Username + password login/register views (Turnstile protected)
│   │   ├── (game)/           # Lobby, room waiting area, 2D match shell, badge cabinet
│   │   └── api/              # Server-authoritative Route Handlers (Zod-validated)
│   ├── components/
│   │   ├── ui/               # Anti-slop rounded primitives (>=48px targets, <=2-line dialogue)
│   │   ├── emotes/           # 6-sticker emote wheel/bar (no free-text input)
│   │   └── games/            # Konva 2D minigame renderers
│   ├── lib/
│   │   ├── games/
│   │   │   ├── registry.ts   # Central Minigame Registry (6 slots; M1=3 active, M2=6 active)
│   │   │   └── validators/   # Server-side ground-truth choice & timing evaluators
│   │   ├── security/         # Argon2id/bcrypt, cookie session, username PII/profanity filter, Turnstile, Redis rate limits
│   │   ├── ai/               # Gemini server client, safety/length guardrails, static DB fallback
│   │   └── server/           # `server-only` DB, room capacity, and Realtime channel authorization
│   └── types/                # Shared strict TypeScript contracts & Zod schemas
└── tests/e2e/                # Playwright E2E test suites & repeatable artifact generators
```

### Extensible Minigame Registry (`src/lib/games/registry.ts`)

1. Every minigame MUST be declared in `src/lib/games/registry.ts` with:
   - `id` (stable slug), `title`, `milestone` (`1 | 2`), `isActive` (`boolean`), `durationSeconds`, `clientComponent` (lazy-loaded Konva component), and `validateSubmission` (server-only ground-truth evaluator).
2. Milestone 1 ships with **3 active entries** (`isActive: true`) and 3 Milestone 2 entries (`isActive: false`).
3. When a match begins, the server filters `activeGames = MINIGAME_REGISTRY.filter((g) => g.isActive)`, shuffles using `crypto.randomInt`, selects `Math.min(4, activeGames.length)` games, persists the match playlist in PostgreSQL, and broadcasts the playlist IDs to the room.

### Server-Authoritative Architecture (Anti-Cheat)

- **Client NEVER calculates or submits scores, points, correctness booleans, or badge awards.**
- Client submissions to match endpoints MUST contain **only** `{ matchId, roundIndex, minigameId, choice_id, timingMetadata }` (e.g., `clientElapsedMs`).
- The server:
  1. Verifies session auth and active membership in the room/match.
  2. Verifies the round is open and compares `timingMetadata` against server-recorded `roundStartedAt` / `roundExpiresAt` (rejecting/clamping tampered or negative durations).
  3. Evaluates `choice_id` against server-side ground-truth rules for that `minigameId` and round seed.
  4. Computes points, updates the authoritative match leaderboard, and unlocks earned badges in PostgreSQL.

---

## 3. Defense-in-Depth Security & Zero-PII Rules

All security controls below are **non-negotiable production invariants**. Never disable, weaken, or bypass them for local convenience or tests.

### 3.1 Authentication & Zero-PII Mandate

- **Credentials:** Username + Password **ONLY**.
- **Password Hashing:** Use **Argon2id** (preferred) or **bcrypt** (cost `>= 12`). Never store plaintext or reversible passwords.
- **Session Cookies:** Issue opaque or HMAC/AEAD-verified server session tokens stored in cookies with exact flags:
  - `HttpOnly`
  - `Secure` (always `true` in production / HTTPS)
  - `SameSite=Strict`
  - `Path=/`
- **Strict Zero-PII Storage:**
  - **NEVER** collect, request, log, or store `email`, `phone`, `realName`, `dateOfBirth`, geolocation, or **raw IP addresses** in PostgreSQL, Prisma models, analytics, or application logs.
  - If IP-derived rate limiting is required in Upstash Redis, hash the address transiently using a server secret (`HMAC-SHA256(secret, ip)`) inside short-lived Redis keys with automatic TTL—never persist raw or reversible IPs to any database or log sink.

### 3.2 Username PII & Profanity Filter

Every registration and username check MUST enforce a **server-side** regex and profanity filter (client validation is UX-only and never trusted):

1. **Phone Number Rejection:** Reject any username containing **9–11 consecutive digits** (e.g., `/\d{9,11}/`).
2. **Email Rejection:** Reject any username containing the **`@`** symbol (e.g., `/@/`).
3. **Profanity & Safety Rejection:** Reject profanity, slurs, sexual content, and unsafe terms (apply normalized matching—lowercase, stripping separators/leetspeak substitutions—before checking the server blocklist).
4. **Strict Character Allowlist:** Permit only safe, bounded handles (e.g., `^[a-zA-Z0-9_-]{3,20}$` evaluated after/alongside PII & normalized profanity checks).

### 3.3 Anti-DDoS & Anti-Room-Exhaustion

- **Cloudflare Turnstile:** Both **User Registration** (`POST /api/auth/register`) and **Room Creation** (`POST /api/rooms`) MUST require a fresh Turnstile token verified server-side against Cloudflare's `siteverify` endpoint before hitting database mutations.
- **Upstash Redis Rate Limiting:** Apply strict Upstash Redis sliding-window/token-bucket rate limits on:
  - Registration, Login, and Room Creation (strict per-actor/per-hashed-IP quotas).
  - Room Join, Emote broadcast, and Minigame submission routes (prevent spam/flooding).
- **Hard Capacity Enforcement:**
  - Maximum **10 active rooms** globally.
  - Maximum **4 players per room**.
  - Maximum **40 concurrent players** across the platform.
  - Reject overflow deterministically with `429 Too Many Requests` or `503 Service Unavailable`.

### 3.4 Database & Supabase Realtime Security (Anti-IDOR)

- **PostgreSQL Row Level Security (RLS):**
  - Enable RLS (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY;`) on **ALL** Supabase PostgreSQL tables without exception.
  - **Deny all direct client writes** (`INSERT`, `UPDATE`, `DELETE`) from `anon` and `authenticated` Supabase client roles.
  - Route **100% of state mutations** (registration, room creation/joining, match progression, submissions, badge awards) through Next.js Server APIs (`src/app/api/**`) using privileged server-only credentials.
- **Realtime Channel Authorization (`room:{code}`):**
  - Before issuing channel access or relaying `room:{code}` events, the server MUST verify active **room membership** in PostgreSQL/Redis and mint short-lived Supabase Realtime JWTs (`role: 'authenticated'`, `sub: userId`) via `jose`.
  - Use a `SECURITY DEFINER` PostgreSQL helper `public.is_room_member(p_topic text, p_user_id text)` with `SET search_path = ''` (checking `r.status IN ('WAITING', 'IN_PROGRESS')`, `REVOKE` from `PUBLIC`, `GRANT EXECUTE` to `authenticated`) for `realtime.messages` `SELECT` (`broadcast`, `presence`) and `INSERT` (`presence`) RLS policies to avoid self-blocking RLS recursion.
  - Route Quick Emotes through the rate-limited Next.js API (`/api/rooms/[code]/emote`) -> server-side Realtime broadcast; validate against the 6 predefined sticker IDs (`EMOTE_1`..`EMOTE_6`)—reject any arbitrary string payload.

### 3.5 Client Protection, HTTP Headers & API Validation

Configure `src/middleware.ts` to inject a cryptographic **per-request `nonce`** (`crypto.randomUUID()` / `crypto.getRandomValues` base64) via `x-nonce` (read in `src/app/layout.tsx` for Next.js 15 hydration scripts) and attach strict security headers to every document/API response:

- **`Content-Security-Policy`:**
  - `default-src 'self'`
  - `script-src 'self' 'nonce-{nonce}' https://challenges.cloudflare.com` (**STRICTLY NO `'unsafe-inline'`** and NO `'unsafe-eval'` in production)
  - `style-src 'self' 'unsafe-inline'` (required for Framer Motion & Konva inline styles)
  - `img-src 'self' data: blob:`
  - `connect-src 'self' https://*.supabase.co wss://*.supabase.co https://challenges.cloudflare.com`
  - `frame-src https://challenges.cloudflare.com`
  - `frame-ancestors 'none'`
  - `object-src 'none'`
  - `base-uri 'self'`
- **`Permissions-Policy`:** `camera=(), microphone=(), geolocation=(), usb=(), clipboard-read=()`
- **`X-Frame-Options`:** `DENY`
- **`X-Content-Type-Options`:** `nosniff`
- **`Referrer-Policy`:** `strict-origin-when-cross-origin`
- **Zod Validation Everywhere:** Every API route MUST parse `request.json()` / params / headers with a `.strict()` Zod schema before any business logic executes. Reject unknown fields and malformed types with `400 Bad Request`.

### 3.6 AI Output Guardrails & Static Fallback

- Gemini API calls run **exclusively on the server** (`src/lib/ai/**`, guarded with `import 'server-only'`).
- Prompts enforce kid-safe, educational cybersecurity tone and **zero PII solicitation**.
- Every Gemini response MUST be parsed as structured JSON, validated with Zod, checked against the profanity/safety blocklist, stripped of URLs/HTML, and clamped to **max 2 short lines per dialogue box**.
- **Static DB Fallback:** Any Gemini timeout, network error, rate limit, or guardrail violation MUST seamlessly fall back to pre-authored, vetted scenarios stored in PostgreSQL/seed files—never surface raw AI errors or unvetted text to kids.

### 3.7 CI/CD & Supply Chain Security

- GitHub Actions CI MUST execute and pass on every PR and `main` push:
  1. `npm audit --audit-level=high`
  2. Typecheck (`npx tsc --noEmit`)
  3. Linter (`npm run lint`)
  4. Playwright E2E suite
- **Secret Isolation:** Server-only secrets (`DATABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `UPSTASH_REDIS_REST_TOKEN`, `GEMINI_API_KEY`, `TURNSTILE_SECRET_KEY`, `SESSION_SECRET`, `RATE_LIMIT_SALT`) MUST NEVER carry the `NEXT_PUBLIC_` prefix or be imported into Client Components.

---

## 4. File Ownership & Parallel Subagent Rules

When decomposing work across parallel subagents, assign strict file-ownership boundaries to prevent merge conflicts and security regressions:

| Domain Role | Exclusive File Ownership | Forbidden Edits |
| --- | --- | --- |
| **`backend-security`** | `prisma/`, `supabase/`, `src/app/api/`, `src/lib/server/`, `src/lib/security/`, `src/lib/ai/`, `src/lib/env.ts`, `src/middleware.ts`, `next.config.ts`, `.github/`, `package.json`, `tsconfig.json` | `src/components/`, `src/app/(game)/`, `src/app/(auth)/`, `src/lib/i18n/`, `tests/e2e/`, `playwright.config.ts` |
| **`game-2d-dev`** | `docs/DESIGN_SYSTEM.md`, `src/components/`, `src/app/(game)/`, `src/app/(auth)/`, `src/app/layout.tsx`, `src/app/globals.css`, `src/lib/games/`, `src/lib/i18n/` | `prisma/`, `supabase/`, `src/app/api/`, `src/lib/server/`, `src/lib/security/`, `src/lib/ai/`, `src/middleware.ts`, `next.config.ts`, `package.json`, `.github/`, `tests/e2e/` |
| **`qa-playwright`** | `tests/e2e/`, `playwright.config.ts`, `.env.test` | `src/`, `prisma/`, `supabase/`, `package.json`, `next.config.ts`, `.github/` |

### Coordination Rules for Parallel Subagents

1. **Contract-First Handoffs:** Shared types and Zod DTOs in `src/types/game.ts` and registry stubs in `src/lib/games/registry.ts` MUST be committed before parallel implementation starts.
2. **No Cross-Boundary Edits:** A subagent needing a change outside its owned paths must report the interface requirement to the coordinator rather than editing another domain's files directly.
3. **Bilingual UI (`vi`/`en`) Without URL-Prefix Routing:** Keep `src/middleware.ts` dedicated strictly to CSP nonce and security headers (no `/vi` or `/en` route rewrites). Manage client language switching cleanly via `src/lib/i18n/` (`localStorage` + React Context + `>=48px` header toggle).
4. **Invariant Gate Before Merge:** No subagent may mark work complete if it introduces:
   - Any free-text chat field or unvalidated text broadcast.
   - Any client-submitted `score`, `points`, or `badge` parameter.
   - Any `'unsafe-inline'` in CSP `script-src` or `NEXT_PUBLIC_` server secret.
   - Any table without RLS enabled.
   - Any interactive UI control smaller than `48px × 48px` or dialogue exceeding 2 short lines.

---

## 5. Coding Conventions

- **TypeScript Strictness:** `"strict": true`, `"noUncheckedIndexedAccess": true`. Zero `any`, zero `@ts-ignore`, zero unsafe type assertions (`as unknown as ...`) without Zod runtime verification.
- **Server Module Isolation:** Start every server-only module (`src/lib/server/**`, `src/lib/security/**`, `src/lib/ai/**`, `src/lib/games/validators/**`) with `import 'server-only';`.
- **Validation Pattern:** Define explicit Zod `.strict()` schemas for all API inputs, Realtime payloads, environment variables (`src/lib/env.ts`), and AI outputs.
- **Deterministic Error Responses:** Never expose stack traces, Prisma error internals, or user-enumeration clues (e.g., distinguish login failures generically; reject invalid usernames cleanly with kid-safe messages).
- **2D UI & Accessibility Discipline:**
  - All buttons, emote stickers, and Konva hit targets MUST maintain `>= 48px × 48px` hit areas.
  - Dialogue boxes MUST enforce a **2-line cap** (`line-clamp-2` + concise copy budget at authoring/guardrail time).
  - Only the 6 predefined emote stickers may appear in room communication UI—never render `<input>` or `<textarea>` for messaging.
  - Lazy-load Konva minigame canvases cleanly with SSR disabled (`dynamic(..., { ssr: false })`) inside error-bounded 2D containers.
- **Documentation Integrity:** Preserve existing comments/docstrings unrelated to your diff; document non-obvious security invariants ("why", not "what").

---

## 6. E2E Testing Policy

### Testing Rule (Mandatory & Verbatim)

NEVER write unit tests after you write code.
Highly prefer E2E tests as the sole testing mechanism. Use them to verify complex features work. At the end of E2E tests, produce a verifiable and repeatable artifact.
If you must test a system in isolation, FIRST write all the ways it could fail, THEN write the code.

### Playwright E2E Verification Requirements

Every major feature, milestone, and security boundary in CyberScout MUST be verified end-to-end with **Playwright** against a real running Next.js server with backing dependencies (or faithful sandboxed test fixtures for Turnstile/Gemini fallback):

1. **Auth, Zero-PII & Username Filter Flows:**
   - Reject usernames containing 9–11 consecutive digits, `@`, or profanity server-side.
   - Verify registration and room creation enforce Turnstile verification and Upstash Redis rate limiting.
   - Confirm session cookie flags (`HttpOnly`, `Secure`, `SameSite=Strict`) and confirm no PII fields (`email`, `phone`, `realName`, raw IP) exist in API responses or database rows.
2. **Room Capacity, Anti-IDOR & Emote-Only Sync:**
   - Verify 4-player room cap and 10-room / 40-user global cap.
   - Verify an unauthenticated user or non-member cannot subscribe to or read `room:{code}` Realtime updates (IDOR blocked).
   - Verify 2+ browser contexts exchange only the 6 predefined emote stickers and assert zero free-text chat inputs exist anywhere in the DOM or API.
3. **Registry-Driven Minigame & Server-Authoritative Scoring:**
   - Verify match startup selects `Math.min(4, activeGames.length)` minigames from `src/lib/games/registry.ts` and syncs the identical sequence across players in the room.
   - Interact with Konva 2D minigame targets (`>= 48px` hit boxes, `<= 2` dialogue lines), verify the client payload sends only `choice_id` + timing metadata, and verify tampered requests attempting to inject `score` are rejected (`400 Bad Request`).
4. **CSP, Headers & AI Fallback:**
   - Assert HTTP response headers include per-request CSP `nonce` (no `unsafe-inline` scripts), `Permissions-Policy` restrictions, `X-Frame-Options: DENY`, and `X-Content-Type-Options: nosniff`.
   - Simulate Gemini API outage/invalid output and verify seamless static DB scenario fallback without UI breakage.
5. **Verifiable & Repeatable Artifacts:**
   - Every Playwright run MUST output deterministic artifacts—Playwright HTML report (`playwright-report/`), machine-readable JSON test summary (`test-results/results.json`), and failure traces/screenshots—archived in CI and inspectable locally.
