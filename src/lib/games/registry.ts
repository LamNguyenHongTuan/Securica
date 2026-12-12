import type { BadgeId, LocalizedText, MinigameId } from '@/types/game';
import { PLATFORM_LIMITS } from '@/types/game';

/**
 * Central Minigame Registry (`src/lib/games/registry.ts`)
 *
 * Staged delivery:
 * - Milestone 1: 3 active minigames (`password-forge`, `chat-detective`, `privacy-backpack`)
 * - Milestone 2: Expand to all 6 active minigames
 *
 * NOTE: Server-only ground-truth evaluators live under `src/lib/games/validators/`
 * with `import 'server-only'` so ground truth is never bundled into client chunks.
 */
export interface MinigameRegistryEntry {
  id: MinigameId;
  title: LocalizedText;
  milestone: 1 | 2;
  isActive: boolean;
  durationSeconds: number;
  badgeId: BadgeId;
}

export const MINIGAME_REGISTRY: readonly MinigameRegistryEntry[] = [
  {
    id: 'password-forge',
    title: { vi: 'Lò Rèn Mật Khẩu', en: 'Password Forge' },
    milestone: 1,
    isActive: true,
    durationSeconds: 30,
    badgeId: 'forge-master',
  },
  {
    id: 'chat-detective',
    title: { vi: 'Thám Tử Tin Nhắn', en: 'Chat Detective' },
    milestone: 1,
    isActive: true,
    durationSeconds: 30,
    badgeId: 'stranger-spotter',
  },
  {
    id: 'privacy-backpack',
    title: { vi: 'Ba Lô Bí Mật', en: 'Privacy Backpack' },
    milestone: 1,
    isActive: true,
    durationSeconds: 30,
    badgeId: 'privacy-guardian',
  },
  {
    id: 'phishing-bridge',
    title: { vi: 'Cầu Bẫy Link Giả', en: 'Phishing Bridge' },
    milestone: 2,
    isActive: false,
    durationSeconds: 35,
    badgeId: 'phish-buster',
  },
  {
    id: 'truth-lens',
    title: { vi: 'Kính Lúp Sự Thật', en: 'Truth Lens' },
    milestone: 2,
    isActive: false,
    durationSeconds: 35,
    badgeId: 'fact-finder',
  },
  {
    id: 'cyber-boss-rush',
    title: { vi: 'Đại Chiến Trùm Mạng', en: 'Cyber Boss Rush' },
    milestone: 2,
    isActive: false,
    durationSeconds: 40,
    badgeId: 'cyber-hero-boss',
  },
] as const;

export function getActiveMinigames(): MinigameRegistryEntry[] {
  return MINIGAME_REGISTRY.filter((game) => game.isActive);
}

export function getMinigameById(id: MinigameId): MinigameRegistryEntry | undefined {
  return MINIGAME_REGISTRY.find((game) => game.id === id);
}

/**
 * Computes how many rounds a match should run (`Math.min(4, activeGames.length)`).
 * Server match orchestration performs cryptographically random selection (`crypto.randomInt`).
 */
export function getMatchRoundCount(): number {
  const activeCount = getActiveMinigames().length;
  return Math.min(PLATFORM_LIMITS.MAX_ROUNDS_PER_MATCH, activeCount);
}
