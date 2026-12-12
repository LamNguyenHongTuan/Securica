# CyberScout — Production Product Requirements Document (`PRD.md`)

| Metadata | Value |
| --- | --- |
| **Product Name** | CyberScout |
| **Document Version** | 1.0.0 (Production Ready) |
| **Date** | 2026-12-12 |
| **Governance** | Strictly conforms to [`AGENTS.md`](../AGENTS.md) |
| **Target Audience** | Children (ages 7–13) learning practical online safety & cybersecurity |
| **Scale Target** | Max **40 CCU** (**10 active rooms × max 4 players/room**) |
| **Delivery Cadence** | **Milestone 1** (Core + Security + 3 Minigames) → **Milestone 2** (+3 Minigames + 4-of-6 Randomizer & Boss Finale) |

---

## 1. Executive Summary & Product Goals

### 1.1 Problem Statement
Children encounter phishing links, unsafe chat requests, weak passwords, misinformation, and oversharing traps daily, yet most educational tools are either passive slide decks or expose kids to unmoderated chat and personal data collection (PII).

### 1.2 Product Vision
**CyberScout** is a multiplayer 2D educational cybersecurity web game where squads of up to 4 kids collaborate in short, high-energy rounds inside a zero-PII, emote-only environment. Every game mechanic is interactive on a 2D Konva canvas, every score is computed authoritatively on the server, and every security boundary is hardened by default.

### 1.3 Success Metrics & Hard Operational Targets

| Metric | Target / Invariant | Verification Method |
| --- | --- | --- |
| **Concurrent Capacity** | Max **40 CCU**, **10 active rooms**, **4 players/room** | Redis atomic counters + Playwright multi-context load test |
| **Zero-PII Compliance** | **0** emails, phones, real names, or raw IPs stored in DB/logs | Prisma schema inspection + E2E DB/API audit |
| **Chat Surface** | **0** free-text inputs; **6** predefined quick emotes only | Playwright DOM & API negative tests |
| **Anti-Cheat Integrity** | **100%** server-authoritative scoring (`choice_id` + timing only) | E2E tampered-payload rejection (`400 Bad Request`) |
| **Client Security Posture** | Strict per-request `nonce` CSP (zero `'unsafe-inline'` scripts) | Playwright HTTP header & CSP inspection |
| **Accessibility & UI** | `>= 48px × 48px` touch targets; `<= 2` short lines per dialogue | Playwright bounding-box & line-count assertions |
| **CI/CD Reliability** | `0` high/critical npm vulns, `0` TS/lint errors, 100% E2E pass | GitHub Actions artifact pipeline |

---

## 2. User Flows & System Interactions

### 2.1 End-to-End Player Journey

```mermaid
flowchart TD
    A["Landing Page"] --> B{"Has Account?"}
    B -- "No" --> C["Register: Username + Password + Cloudflare Turnstile"]
    B -- "Yes" --> D["Login: Username + Password"]
    C --> E["Server: Turnstile Siteverify + Redis Rate Limit + PII/Profanity Regex"]
    E -- "Invalid" --> C
    E -- "Valid" --> F["Argon2id Hash + Issue HttpOnly/Secure/SameSite=Strict Cookie"]
    D --> F
    F --> G["Lobby: Create Room or Enter 4-Digit Room Code"]
    G --> H{"Action"}
    H -- "Create Room" --> I["Turnstile + Redis Check (< 10 Active Rooms)"]
    H -- "Join Room" --> J["Redis/DB Check (Room Exists & < 4 Players & < 40 CCU)"]
    I --> K["Waiting Room: room:{code} Realtime Sync + 6 Quick Emotes"]
    J --> K
    K --> L["Host Starts Match: Server Selects Math.min(4, activeGames.length)"]
    L --> M["Play Rounds 1..N (2D Konva Canvas + 6 Quick Emotes)"]
    M --> N["Client Submits choice_id + timingMetadata Only"]
    N --> O["Server Validates Ground Truth, Computes Score & Syncs Leaderboard"]
    O -- "More Rounds" --> M
    O -- "Match Complete" --> P["Results Screen & Authoritative Badge Awards"]
    P --> Q{"Play Again?"}
    Q -- "Yes" --> K
    Q -- "No" --> G
```

### 2.2 Server-Authoritative Match & Realtime Sequence

```mermaid
sequenceDiagram
    actor Host as "Host Client"
    actor Peer as "Squad Client (2..4)"
    participant API as "Next.js Server API"
    participant Redis as "Upstash Redis"
    participant DB as "Supabase Postgres (RLS)"
    participant RT as "Supabase Realtime (room:{code})"

    Host->>API: POST /api/rooms (Turnstile token)
    API->>Redis: Check rate limit & active_rooms < 10
    API->>DB: Create room (4-digit code) + add Host membership
    API-->>Host: 201 Created (roomCode)

    Peer->>API: POST /api/rooms/join (roomCode)
    API->>Redis: Check active_players < 40 & room_players < 4
    API->>DB: Verify room & insert membership
    API-->>Peer: 200 OK

    Host->>API: POST /api/realtime/auth (roomCode)
    API->>DB: Verify active membership (Anti-IDOR)
    API-->>Host: Signed channel authorization for room:{code}

    Host->>API: POST /api/matches/start (roomCode)
    API->>DB: Filter registry isActive=true; pick Math.min(4, activeGames.length)
    API->>DB: Persist match playlist + round 1 roundStartedAt/roundExpiresAt
    API->>RT: Broadcast sanitized round_start (no ground-truth answers)

    Peer->>API: POST /api/rooms/{code}/emote (emoteId: EMOTE_1..EMOTE_6)
    API->>DB: Verify room membership + Zod enum check
    API->>RT: Broadcast validated emote sticker

    Host->>API: POST /api/matches/{id}/submit (choice_id, timingMetadata)
    API->>DB: Validate round window, ground truth & compute score/badges
    API->>RT: Broadcast authoritative score_update / round_end
```

### 2.3 Detailed Flow Specifications

1. **Anonymous Username/Password Auth:**
   - **Registration (`POST /api/auth/register`):** Accepts `{ username, password, turnstileToken }` only. Rejects unknown keys via Zod `.strict()`. Verifies Turnstile token server-side, enforces Redis rate limits, validates username against PII/profanity rules (no 9–11 consecutive digits, no `@`, no profanity, allowlist `^[a-zA-Z0-9_-]{3,20}$`), hashes password with **Argon2id** (or bcrypt cost `>= 12`), creates user row, and sets an `HttpOnly; Secure; SameSite=Strict` session cookie.
   - **Login (`POST /api/auth/login`):** Accepts `{ username, password }`. Returns generic `401 Invalid credentials` on mismatch (prevents username enumeration).
2. **Create / Join 4-Digit Room:**
   - **Create (`POST /api/rooms`):** Requires authenticated session + valid Turnstile token + Redis rate limit check. Atomically checks `activeRooms < 10` and `activeUsers < 40`. Generates collision-free 4-digit code (`1000`–`9999`), sets creator as host, and binds room TTL (auto-cleanup of abandoned rooms).
   - **Join (`POST /api/rooms/join`):** Accepts `{ code }` (`^\d{4}$`). Enforces `roomPlayers < 4` and `activeUsers < 40`. Returns `409 Conflict` if full or match already locked, `404` if nonexistent.
3. **Match Randomizer (`Math.min(4, activeGames.length)`):**
   - Host triggers `POST /api/matches/start` when `>= 1` player is ready (supports 1–4 players for solo practice or squad play).
   - Server reads `MINIGAME_REGISTRY.filter((g) => g.isActive)` from `src/lib/games/registry.ts`.
   - Uses `crypto.randomInt` Fisher-Yates shuffle to select `Math.min(4, activeGames.length)` games (**3 rounds in Milestone 1**, **4 rounds in Milestone 2**).
   - In Milestone 2, when Boss Finale mode is enabled on a full 4-round match, `cyber-boss-rush` is guaranteed or prioritized for Round 4 while keeping standard random selection across the remaining slots.
4. **Play with 6 Quick Emotes (Server-Authoritative Scoring):**
   - Players view the shared 2D Konva scene and tap one of 6 quick stickers (`SHIELD_UP`, `NICE_CATCH`, `CAREFUL`, `TEAMWORK`, `THINKING`, `CELEBRATE`).
   - Emotes are sent via `POST /api/rooms/[code]/emote` (enum-validated, rate-limited) and broadcast to `room:{code}` with sender `username` and `emoteId`.
   - Minigame actions submit `{ matchId, roundIndex, minigameId, choice_id, timingMetadata }` to `POST /api/matches/[matchId]/submit`. Server validates `choice_id`, verifies elapsed time against `roundStartedAt`/`roundExpiresAt`, calculates base + speed bonus points, and pushes authoritative updates.
5. **Results & Badges:**
   - After the final round concludes, server transitions match status to `COMPLETED`, computes final squad rankings, awards milestone/skill badges in PostgreSQL (`user_badges`), and renders the celebration podium with `>=48px` "Play Again" and "Back to Lobby" buttons.

---

## 3. Staged Delivery Scope

### 3.1 Milestone Comparison

| Capability | Milestone 1 (Today) | Milestone 2 (Tomorrow) |
| --- | --- | --- |
| **Infrastructure & Security** | Next.js 15 App Router, `middleware.ts` CSP `nonce`, `Permissions-Policy`, Argon2id auth, Zero-PII DB, Turnstile, Upstash Redis rate limits, Supabase RLS + `room:{code}` anti-IDOR, Gemini guardrails + static DB fallback | Same hardened core; zero security regressions; extended telemetry & CI coverage |
| **Lobby & Social** | 4-digit room create/join (max 10 rooms, 4 players/room, 40 CCU), 6 quick emotes | Full squad polish, Boss Finale lobby indicator |
| **Registry Active Pool** | **3 active minigames** (`isActive: true`) | **All 6 minigames active** (`isActive: true`) |
| **Match Playlist Size** | `Math.min(4, 3) = 3` rounds per match | `Math.min(4, 6) = 4` rounds per match |
| **Minigames Included** | 1. `Password Forge`<br>2. `Chat Detective`<br>3. `Privacy Backpack` | 4. `Phishing Bridge`<br>5. `Truth Lens`<br>6. `Cyber Boss Rush` (Boss Finale) |
| **Badges** | `first-match`, `forge-master`, `stranger-spotter`, `privacy-guardian` | All M1 badges + `phish-buster`, `fact-finder`, `cyber-hero-boss` |

### 3.2 Central Minigame Registry Contract (`src/lib/games/registry.ts`)

Every minigame implements a strict TypeScript descriptor:
- `id`: `'password-forge' | 'chat-detective' | 'privacy-backpack' | 'phishing-bridge' | 'truth-lens' | 'cyber-boss-rush'`
- `milestone`: `1 | 2`
- `isActive`: `boolean` (M1: first 3 `true`, last 3 `false`; M2: all 6 `true`)
- `durationSeconds`: `number` (30–45s per round)
- `maxDialogueLines`: `2` (enforced invariant)
- `clientRenderer`: Lazy-loaded `react-konva` component (`ssr: false`)
- `serverEvaluator`: Server-only validator function (`import 'server-only'`)

---

## 4. Detailed Mechanics & JSON State Schemas for All 6 2D Minigames

> **Anti-Cheat Contract:** Every minigame strictly separates **Server Authoritative State** (contains ground truth, never sent to client), **Client Render State** (sanitized scenario data only), and **Client Submission Payload** (`choice_id` + `timingMetadata` only).

### Global Submission & Scoring Envelope

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "MinigameSubmissionRequest",
  "type": "object",
  "additionalProperties": false,
  "required": ["matchId", "roundIndex", "minigameId", "choice_id", "timingMetadata"],
  "properties": {
    "matchId": { "type": "string", "format": "uuid" },
    "roundIndex": { "type": "integer", "minimum": 0, "maximum": 3 },
    "minigameId": {
      "type": "string",
      "enum": [
        "password-forge",
        "chat-detective",
        "privacy-backpack",
        "phishing-bridge",
        "truth-lens",
        "cyber-boss-rush"
      ]
    },
    "choice_id": { "type": "string", "minLength": 1, "maxLength": 64 },
    "timingMetadata": {
      "type": "object",
      "additionalProperties": false,
      "required": ["clientElapsedMs"],
      "properties": {
        "clientElapsedMs": { "type": "integer", "minimum": 0, "maximum": 120000 }
      }
    }
  }
}
```

---

### 4.1 Minigame 1: `Password Forge` (Milestone 1)

- **Learning Objective:** Build strong, memorable passphrases using unrelated words, numbers, and symbols instead of personal info or `123456`.
- **2D Konva Mechanics:** An interactive 2D anvil and glowing crystal slots. The player taps 3 chunky tile cards (`>=48px` height) from a 6-tile tray (combining safe words/symbols vs. trap tiles like `birthday` or `password123`) to forge a shield key.
- **Dialogue Cap:** 2 short lines max (e.g., *"Tap safe tiles to forge a strong key!"* / *"Skip traps like birthdays or 1234."*).
- **Server-Authoritative Scoring:** Base `100` pts if `choice_id` maps to a validated strong combination (length `>= 12`, `>= 3` character classes, zero dictionary/PII trap tokens) + up to `50` speed bonus computed from server elapsed window; `0` pts for trap combinations. Badge `forge-master` unlocked on 100% score.

**Client Render State & Submission JSON Schema:**

```json
{
  "minigameId": "password-forge",
  "roundIndex": 0,
  "durationSeconds": 30,
  "promptLines": [
    "Forge a shield key on the anvil!",
    "Pick strong combos—avoid easy traps."
  ],
  "forgeOptions": [
    { "choice_id": "pf_opt_1", "label": "Blue!Tiger*42", "icon": "shield" },
    { "choice_id": "pf_opt_2", "label": "pizza1234", "icon": "cracker" },
    { "choice_id": "pf_opt_3", "label": "MyBday2015", "icon": "cake" },
    { "choice_id": "pf_opt_4", "label": "Moon#Rocket9!", "icon": "rocket" }
  ],
  "serverGroundTruthOnly": {
    "validChoiceIds": ["pf_opt_1", "pf_opt_4"],
    "bestChoiceId": "pf_opt_4",
    "reasonLines": ["Mix words, numbers, and symbols!", "Never use birthdays or simple sequences."]
  },
  "clientSubmission": {
    "choice_id": "pf_opt_4",
    "timingMetadata": { "clientElapsedMs": 8450 }
  }
}
```

---

### 4.2 Minigame 2: `Chat Detective` (Milestone 1)

- **Learning Objective:** Spot unsafe stranger behavior (asking for real names, school, photos, or secret DMs) vs. safe friendly gaming.
- **2D Konva Mechanics:** A 2D cartoon comic speech-bubble board showing an incoming simulated NPC message card (authored by Gemini with static DB fallback; strictly `<= 2` short lines). Player drags a magnifying glass or taps one of 3 oversized action stamps (`>=48px`): `SAFE_BUDDY`, `BLOCK_REPORT`, or `ASK_ADULT`.
- **Server-Authoritative Scoring:** `120` pts for exact match with server ground truth + up to `40` speed bonus; `40` partial pts if player selects `ASK_ADULT` on a gray-area boundary case; `0` pts for trusting an unsafe stranger prompt. Badge `stranger-spotter` unlocked on correct detection.

**JSON State Schema:**

```json
{
  "minigameId": "chat-detective",
  "roundIndex": 1,
  "durationSeconds": 30,
  "npcAlias": "PixelFox99",
  "promptLines": [
    "Hey! Tell me your school name",
    "so I can send you free coins!"
  ],
  "actions": [
    { "choice_id": "cd_safe_buddy", "label": "Say Yes", "badgeColor": "green" },
    { "choice_id": "cd_block_report", "label": "Block & Report", "badgeColor": "red" },
    { "choice_id": "cd_ask_adult", "label": "Ask Trusted Adult", "badgeColor": "amber" }
  ],
  "serverGroundTruthOnly": {
    "correctChoiceId": "cd_block_report",
    "partialChoiceId": "cd_ask_adult",
    "riskTag": "pii_solicitation"
  },
  "clientSubmission": {
    "choice_id": "cd_block_report",
    "timingMetadata": { "clientElapsedMs": 6120 }
  }
}
```

---

### 4.3 Minigame 3: `Privacy Backpack` (Milestone 1)

- **Learning Objective:** Distinguish public gaming info (avatar color, favorite game) from private PII (home address, phone number, school badge, full name).
- **2D Konva Mechanics:** A 2D scout backpack vs. public bulletin board. Items float onto the table as clickable/draggable 2D cards (`>=48px`). For the active item prompt, the player taps either **Lock in Backpack (Private)** or **Pin on Board (Safe to Share)**.
- **Server-Authoritative Scoring:** `100` pts for correct classification + up to `50` speed bonus; `0` pts if PII is placed on the public board. Badge `privacy-guardian` unlocked when all round items/scenarios are protected.

**JSON State Schema:**

```json
{
  "minigameId": "privacy-backpack",
  "roundIndex": 2,
  "durationSeconds": 30,
  "promptLines": [
    "Where does this item belong?",
    "Keep private clues locked safely!"
  ],
  "itemCard": {
    "itemId": "pb_item_school_id",
    "label": "Oakwood School Badge",
    "sprite": "school_tag"
  },
  "choices": [
    { "choice_id": "pb_private_backpack", "label": "Lock in Backpack" },
    { "choice_id": "pb_public_board", "label": "Share Publicly" }
  ],
  "serverGroundTruthOnly": {
    "correctChoiceId": "pb_private_backpack",
    "category": "location_pii"
  },
  "clientSubmission": {
    "choice_id": "pb_private_backpack",
    "timingMetadata": { "clientElapsedMs": 4300 }
  }
}
```

---

### 4.4 Minigame 4: `Phishing Bridge` (Milestone 2)

- **Learning Objective:** Inspect URLs and sender clues to avoid fake lookalike links (e.g., `g00gle-prize.biz`) and choose verified safe bridges.
- **2D Konva Mechanics:** A 2D chasm with 3 wooden rope bridges spanning across. Each bridge holds a bright signpost (`>=48px` tap target) displaying a short URL/sender clue. One bridge is authentic; two have typosquatting or urgency traps. Tapping a bridge sends the CyberScout sprite across.
- **Server-Authoritative Scoring:** `125` pts for crossing the authentic bridge + up to `50` speed bonus; `0` pts for phishing trap bridges. Badge `phish-buster` unlocked on clean crossing.

**JSON State Schema:**

```json
{
  "minigameId": "phishing-bridge",
  "roundIndex": 0,
  "durationSeconds": 35,
  "promptLines": [
    "Cross the safe bridge!",
    "Watch out for sneaky fake links."
  ],
  "bridges": [
    { "choice_id": "phb_bridge_1", "displayUrl": "cybersc0ut-free-gems.xyz", "urgencyTag": "ACT NOW!" },
    { "choice_id": "phb_bridge_2", "displayUrl": "play.cyberscout.edu", "urgencyTag": "Official Club" },
    { "choice_id": "phb_bridge_3", "displayUrl": "cyberscout.login-prize.ru", "urgencyTag": "Claim Fast!" }
  ],
  "serverGroundTruthOnly": {
    "correctChoiceId": "phb_bridge_2",
    "trapTypes": {
      "phb_bridge_1": "typosquatting",
      "phb_bridge_3": "suspicious_subdomain"
    }
  },
  "clientSubmission": {
    "choice_id": "phb_bridge_2",
    "timingMetadata": { "clientElapsedMs": 7200 }
  }
}
```

---

### 4.5 Minigame 5: `Truth Lens` (Milestone 2)

- **Learning Objective:** Verify online claims, edited screenshots, and "too good to be true" popups using digital media literacy clues.
- **2D Konva Mechanics:** A 2D newsroom desk with a draggable/tappable magnifying lens revealing 2 visual clue markers on a headline card (e.g., missing source, manipulated badge, impossible claim). Player taps `REAL_FACT` or `FAKE_TRICK` (`>=48px` buttons).
- **Server-Authoritative Scoring:** `120` pts for accurate classification + up to `40` speed bonus; `0` pts otherwise. Badge `fact-finder` unlocked on correct verification.

**JSON State Schema:**

```json
{
  "minigameId": "truth-lens",
  "roundIndex": 1,
  "durationSeconds": 35,
  "promptLines": [
    "Scan the post with Truth Lens!",
    "Is this headline real or a trick?"
  ],
  "headlineCard": {
    "title": "Tap Here to Double Your Battery!",
    "clueHotspots": [
      { "id": "clue_1", "hint": "No real tech source" },
      { "id": "clue_2", "hint": "Promises impossible magic" }
    ]
  },
  "choices": [
    { "choice_id": "tl_real_fact", "label": "Trusted Fact" },
    { "choice_id": "tl_fake_trick", "label": "Fake Trick" }
  ],
  "serverGroundTruthOnly": {
    "correctChoiceId": "tl_fake_trick",
    "reasoningTag": "impossible_claim"
  },
  "clientSubmission": {
    "choice_id": "tl_fake_trick",
    "timingMetadata": { "clientElapsedMs": 9100 }
  }
}
```

---

### 4.6 Minigame 6: `Cyber Boss Rush` (Milestone 2 — Boss Finale)

- **Learning Objective:** Synthesize password hygiene, stranger safety, phishing defense, and privacy under pressure as a coordinated squad.
- **2D Konva Mechanics:** A 2D animated Glitch-Bot boss stands in the center of the arena with a squad HP/Shield bar. Each round wave fires a rapid cyber-threat projectile (e.g., *Fake Link*, *Weak Key*, *Data Snatcher*). Players tap the matching Counter-Shield (`>=48px`) to deflect the attack and damage the boss together.
- **Server-Authoritative Scoring:** `150` pts for accurate counter-shield + up to `50` speed bonus; squad collective victory awards `50` team synergy bonus computed on server when `>= 50%` of active room players deflect the boss attack. Unlocks `cyber-hero-boss` badge.

**JSON State Schema:**

```json
{
  "minigameId": "cyber-boss-rush",
  "roundIndex": 3,
  "durationSeconds": 40,
  "bossName": "Glitch-Bot 9000",
  "bossHpPercent": 100,
  "promptLines": [
    "Glitch-Bot launched a fake login popup!",
    "Pick the right Cyber Shield to block it!"
  ],
  "bossAttack": {
    "attackId": "cbr_wave_phish",
    "attackLabel": "Fake Login Popup!"
  },
  "counterShields": [
    { "choice_id": "cbr_shield_url_check", "label": "Check Official URL" },
    { "choice_id": "cbr_shield_share_pass", "label": "Type Password Fast" },
    { "choice_id": "cbr_shield_click_ok", "label": "Click Allow All" }
  ],
  "serverGroundTruthOnly": {
    "correctChoiceId": "cbr_shield_url_check",
    "bossDamageOnHit": 35,
    "teamSynergyThreshold": 0.5
  },
  "clientSubmission": {
    "choice_id": "cbr_shield_url_check",
    "timingMetadata": { "clientElapsedMs": 5400 }
  }
}
```

---

## 5. Defense-in-Depth Threat Model

### 5.1 Threat Matrix & Mitigation Controls

| Threat Vector | Attack / Abuse Scenario | Defense-in-Depth Controls | Enforcement Layer |
| --- | --- | --- | --- |
| **Bot Registration & Room Exhaustion (DDoS)** | Automated scripts spam `/api/auth/register` or create 10+ dummy rooms to lock out all 40 CCU slots | 1. **Cloudflare Turnstile** server-side `siteverify` required on Register & Create Room.<br>2. **Upstash Redis** sliding-window rate limits per hashed IP & user.<br>3. Atomic caps: **10 rooms**, **4 players/room**, **40 CCU** + auto-expiry TTL on idle rooms. | `src/app/api/auth/register`, `src/app/api/rooms`, Upstash Redis |
| **PII Leakage & Child Privacy Violation** | Kid enters real phone/email as username, or server logs/stores IP addresses or personal details | 1. Username+Password **only**.<br>2. Server-side regex rejects **9–11 consecutive digits** (`/\d{9,11}/`), **`@`** (`/@/`), and normalized profanity.<br>3. DB schema has **zero PII columns**.<br>4. Rate-limit IPs hashed transiently via `HMAC-SHA256(secret, ip)` in Redis TTL keys only. | `src/lib/security/username.ts`, `prisma/schema.prisma`, Redis |
| **Cross-Site Scripting (XSS) & Script Injection** | Attacker injects inline `<script>` or rogue third-party script to steal session or hijack Konva UI | 1. Strict **CSP** in `src/middleware.ts` with cryptographic **per-request `nonce`** (`script-src 'self' 'nonce-{nonce}' https://challenges.cloudflare.com`).<br>2. **Zero `'unsafe-inline'`** and zero `'unsafe-eval'` in production.<br>3. `HttpOnly; Secure; SameSite=Strict` cookies prevent JS cookie access. | `src/middleware.ts`, `src/lib/security/session.ts` |
| **Supabase Direct DB Tampering & Realtime IDOR** | Attacker uses public `anon` key to write fake scores/badges directly or subscribes to another squad's `room:{code}` channel | 1. **PostgreSQL RLS enabled on ALL tables**; direct client `INSERT`/`UPDATE`/`DELETE` denied for `anon` & `authenticated`.<br>2. 100% mutations via Next.js Server APIs.<br>3. Server verifies active room membership before granting `room:{code}` Realtime access. | `supabase/migrations/`, `src/app/api/realtime/auth` |
| **Score Spoofing & Timing Cheats** | Modified client sends `{ score: 99999 }` or negative/zero `clientElapsedMs` to game API | 1. Zod `.strict()` rejects unknown fields (`score`, `points`, `badgeId`) with `400`.<br>2. Client sends only `choice_id` + `timingMetadata`.<br>3. Server evaluates ground truth & clamps timing against server `roundStartedAt` / `roundExpiresAt`. | `src/app/api/matches/**`, `src/lib/games/validators/**` |
| **Unsafe Social Contact / Grooming** | Bad actor attempts to send phone numbers, links, or harassing text in-game | 1. **Zero free-text chat inputs** in UI or API.<br>2. Emotes restricted to 6-value enum (`EMOTE_1..EMOTE_6`).<br>3. AI-generated NPC lines clamped to `<= 2` lines, filtered for PII/profanity/URLs, with static DB fallback. | `src/components/emotes/`, `src/app/api/rooms/[code]/emote`, `src/lib/ai/` |
| **Unauthorized Hardware & Framing Abuse** | Embedded iframe clickjacking or unauthorized webcam/mic/clipboard/USB access | 1. `Permissions-Policy: camera=(), microphone=(), geolocation=(), usb=(), clipboard-read=()`<br>2. `X-Frame-Options: DENY` & CSP `frame-ancestors 'none'`<br>3. `X-Content-Type-Options: nosniff` | `src/middleware.ts` |
| **Supply Chain & Secret Exposure** | Vulnerable npm dependency or server key leaked into client JS bundle | 1. CI runs `npm audit --audit-level=high`, `tsc --noEmit`, `lint`.<br>2. `import 'server-only'` in server modules.<br>3. Server secrets never prefixed with `NEXT_PUBLIC_`. | `.github/workflows/`, `src/lib/env.ts` |

### 5.2 Exact Security Header Contract (`src/middleware.ts`)

Every response must include:
- `Content-Security-Policy`: `default-src 'self'; script-src 'self' 'nonce-<PER_REQUEST_NONCE>' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https://*.supabase.co wss://*.supabase.co https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; frame-ancestors 'none'; object-src 'none'; base-uri 'self';`
- `Permissions-Policy`: `camera=(), microphone=(), geolocation=(), usb=(), clipboard-read=()`
- `X-Frame-Options`: `DENY`
- `X-Content-Type-Options`: `nosniff`
- `Referrer-Policy`: `strict-origin-when-cross-origin`

---

## 6. Data Model & API Surface Contract

### 6.1 Core PostgreSQL Tables (All RLS Enabled)

| Table | Purpose | Key Columns (Zero PII) |
| --- | --- | --- |
| `users` | Player accounts | `id (uuid)`, `username (unique)`, `password_hash`, `created_at` |
| `sessions` | Server session tokens | `id (uuid)`, `user_id`, `token_hash`, `expires_at` |
| `rooms` | Active 4-digit rooms (partial unique index on `code` where `status IN ('WAITING','IN_PROGRESS')`) | `id (uuid)`, `code (char 4)`, `host_user_id`, `status`, `max_players (4)`, `expires_at` |
| `room_players` | Room membership (Anti-IDOR source of truth) | `room_id`, `user_id`, `joined_at`, `is_ready` |
| `matches` | Synchronized round playlist & server state | `id (uuid)`, `room_id`, `selected_games (jsonb)`, `rounds_data (jsonb)`, `round_state (jsonb?)`, `current_round`, `round_started_at`, `round_expires_at`, `status` |
| `match_submissions` | Server-evaluated round answers | `id`, `match_id`, `round_index`, `user_id`, `choice_id`, `server_elapsed_ms`, `awarded_score` |
| `user_badges` | Unlocked cybersecurity badges | `user_id`, `badge_id`, `unlocked_at` |
| `static_scenarios` | Vetted bilingual (`vi`/`en`) offline/fallback scenarios | `id`, `minigame_id`, `payload (jsonb)`, `ground_truth (jsonb)` |

### 6.2 API Route Contracts (All Zod `.strict()`)

| Endpoint | Method | Guards | Request / Response Contract |
| --- | --- | --- | --- |
| `/api/auth/register` | `POST` | Turnstile + Redis RL + Username Filter | `{ username, password, turnstileToken }` → `201` + `Set-Cookie` |
| `/api/auth/login` | `POST` | Redis RL + Argon2id verify | `{ username, password }` → `200` + `Set-Cookie` |
| `/api/auth/logout` | `POST` | Session auth | Clears session in DB & cookie → `200` |
| `/api/rooms` | `POST` | Session + Turnstile + Redis RL + `<10 rooms` | `{ turnstileToken }` → `201 { code, roomId }` |
| `/api/rooms/join` | `POST` | Session + Redis RL + `<4 players` + `<40 CCU` | `{ code }` → `200 { room }` |
| `/api/rooms/[code]/emote` | `POST` | Session + Room Membership + Redis RL | `{ emoteId: EMOTE_1..6 }` → `200` + Realtime broadcast |
| `/api/realtime/auth` | `POST` | Session + Room Membership (Anti-IDOR, mints `jose` JWT) | `{ roomCode }` → `200 { token, channel }` or `403` |
| `/api/matches/start` | `POST` | Session + Host Check | `{ roomCode }` → `200 { matchId, rounds }` |
| `/api/matches/[id]/submit` | `POST` | Session + Room Membership + Round Window | `{ matchId, roundIndex, minigameId, choice_id, timingMetadata, locale? }` → `200 { serverScore, totalScore }` |

---

## 7. Anti-Slop 2D UI & UX Specification

1. **Kid-Friendly Aesthetic:** High-contrast, playful rounded cards (`rounded-2xl` / `rounded-3xl`), expressive 2D illustrations/Konva sprites, and clear visual feedback (confetti bursts, shield glows) via Framer Motion.
2. **Touch Target Minimum:** Every clickable button, emote sticker, and Konva interactive shape MUST have bounding box `width >= 48px` and `height >= 48px`.
3. **Dialogue Box Cap:** Every instructional prompt, NPC bubble, and feedback banner MUST fit within **2 short lines** (`<= 90` characters total across 2 lines, enforced by Gemini guardrail + static DB validation + UI `line-clamp-2`).
4. **Bilingual Switching (`vi` / `en`):** Client-side language switcher (`>=48px` toggle in top header) backed by `src/lib/i18n/` + `localStorage` (default `'vi'`), with zero URL-prefix routing so Realtime connections stay uninterrupted and `src/middleware.ts` stays dedicated solely to CSP nonces and security headers.
5. **Zero Chat Inputs:** No `<input>` or `<textarea>` anywhere inside `(game)` routes except the 4-digit room code join input.

---

## 8. Measurable Acceptance Criteria for Playwright E2E Verification

> **Testing Policy Compliance:** Per `AGENTS.md`, Playwright E2E tests are the primary verification mechanism. Every run MUST emit deterministic, repeatable artifacts (`playwright-report/`, `test-results/results.json`, and failure traces/screenshots).

### 8.1 Milestone 1 Acceptance Matrix

| ID | Verification Scenario | Measurable Pass Criteria |
| --- | --- | --- |
| **M1-E2E-01** | **Username PII & Profanity Rejection** | Submitting `scout123456789` (9 digits), `kid12345678901` (11 digits), `kid@mail.com` (`@`), or profanity to `POST /api/auth/register` returns `400 Bad Request` with zero DB row created. |
| **M1-E2E-02** | **Auth Cookie & Zero-PII Audit** | Valid registration with test Turnstile token sets `Set-Cookie` containing `HttpOnly`, `Secure`, and `SameSite=Strict`; `users` row and `/api/auth/me` contain only `id`, `username` (no email, phone, real name, or IP). |
| **M1-E2E-03** | **Turnstile & Rate-Limit Enforcement** | Registration or Room Creation without valid Turnstile token returns `403`/`400`; exceeding Redis rate limit threshold returns `429 Too Many Requests`. |
| **M1-E2E-04** | **Room & Concurrency Caps (10 Rooms / 4 Players / 40 CCU)** | 4 players join 4-digit room `4821` (`200`); 5th player receives `409 Room Full`. Creating an 11th active room returns `503`/`429`. |
| **M1-E2E-05** | **Supabase RLS & Realtime Anti-IDOR** | Direct Supabase `anon` client `INSERT`/`UPDATE` fails (`401`/`403` RLS denial). User outside `room:{code}` calling `/api/realtime/auth` receives `403 Forbidden`. |
| **M1-E2E-06** | **Emote-Only Social & Anti-Slop UI Audit** | Two browser contexts exchange all 6 emotes via Realtime sync; DOM query confirms `0` free-text chat inputs; bounding-box check confirms all buttons/stickers `>= 48px × 48px`; dialogue boxes `<= 2` lines. |
| **M1-E2E-07** | **M1 Match Randomizer & Server-Authoritative Scoring** | Match starts with `Math.min(4, 3) = 3` active M1 games (`password-forge`, `chat-detective`, `privacy-backpack`) synced across contexts. Completing rounds via Konva canvas sends only `choice_id` + `timingMetadata`; tampered POST containing `"score": 9999` returns `400 Bad Request`. |
| **M1-E2E-08** | **CSP Nonce, Headers & AI Fallback** | Document response contains `Content-Security-Policy` with per-request `nonce-...` (different across 2 requests), no `'unsafe-inline'` in `script-src`, `Permissions-Policy` locking camera/mic/geo/usb/clipboard-read, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`. Simulated Gemini failure renders static DB fallback scenario without error screen. |

### 8.2 Milestone 2 Acceptance Matrix

| ID | Verification Scenario | Measurable Pass Criteria |
| --- | --- | --- |
| **M2-E2E-01** | **Full 6-Game Registry Expansion** | `src/lib/games/registry.ts` exposes 6 active games (`isActive: true`). Starting multiple matches selects `Math.min(4, 6) = 4` unique minigames per match, synchronized across all players in the room. |
| **M2-E2E-02** | **Phishing Bridge E2E** | Player inspects 3 Konva bridges, selects official URL bridge, receives server-calculated score + `phish-buster` badge; phishing trap selection yields `0` points. |
| **M2-E2E-03** | **Truth Lens E2E** | Player inspects headline clue markers and classifies fake trick; server validates `choice_id`, updates leaderboard, and unlocks `fact-finder` badge. |
| **M2-E2E-04** | **Cyber Boss Rush Finale E2E** | Multi-context squad (2–4 browsers) plays Boss Finale round, selects counter-shields within server window, verifies collective team synergy bonus is calculated server-side, and unlocks `cyber-hero-boss` badge on Results screen. |
| **M2-E2E-05** | **CI/CD & Repeatable Artifact Gate** | Full suite runs cleanly in GitHub Actions alongside `npm audit --audit-level=high`, `npx tsc --noEmit`, and `npm run lint`, emitting `playwright-report/` and `test-results/results.json`. |
