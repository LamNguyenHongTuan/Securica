# CyberScout — Anti-Slop 2D Design System (`DESIGN_SYSTEM.md`)

## 1. Visual Philosophy
CyberScout uses a **chunky, tactile, kid-friendly 2D storybook** aesthetic inspired by modern playful learning apps:
- Bright sky-blue canvas (`#F0F9FF`), crisp white rounded cards (`rounded-3xl`), thick tactile bottom-lip borders (`border-b-4`), and high-contrast ink (`#0F172A`).
- Expressive 2D vector characters and Konva canvas props with zero generic "AI-slop" gradients or cluttered dashboards.
- Purposeful Framer Motion spring micro-interactions (`stiffness: 380, damping: 24`) and Web Audio / Howler.js sound cues with an always-accessible mute toggle.

## 2. Non-Negotiable Accessibility & Layout Rules
| Rule | Specification | Enforcement |
| --- | --- | --- |
| **Touch Targets** | Minimum `48px × 48px` (`min-h-12 min-w-12`) on **every** button, emote sticker, language toggle, mute button, and Konva choice card | `ChunkyButton` primitive + Playwright bounding-box assertions |
| **Dialogue Line Cap** | Maximum **2 short lines** per mascot dialogue box or prompt (`<= 90` chars per line) | `MascotDialogue` `line-clamp-2` + bilingual dictionary budget |
| **Emote-Only Social** | Strictly **6 predefined quick stickers** (`EMOTE_1`..`EMOTE_6`); **zero** `<input>` or `<textarea>` chat fields | `QuickEmotesBar` component |
| **Bilingual Switching** | Client-side `vi` (default) / `en` switcher via `LocaleProvider` + `localStorage` (zero page reload) | Top header `>=48px` `VI / EN` toggle |

## 3. Color Palette
- **Primary Sky:** `#0284C7` (`sky-600`) / `#38BDF8` (`sky-400`)
- **Action Emerald (Safe / Go):** `#10B981` (`emerald-500`), bottom lip `#047857`
- **Warning Amber (Think / Ask):** `#F59E0B` (`amber-500`), bottom lip `#B45309`
- **Danger Rose (Block / Trap):** `#F43F5E` (`rose-500`), bottom lip `#BE123C`
- **Surface Card:** `#FFFFFF` with `border-4 border-sky-200`

## 4. Audio & Motion Standards
- **Sound Effects (`SoundProvider` + Howler.js):** Tactile pop on tap, sparkle chime on safe choice, gentle buzz on trap, fanfare on match completion. Mute preference persists in `localStorage` (`cyberscout_muted`).
- **SSR Safety:** All `react-konva` canvases load dynamically via `next/dynamic(..., { ssr: false })`.
