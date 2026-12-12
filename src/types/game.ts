import { z } from 'zod';

/* -------------------------------------------------------------------------- */
/* 1. Platform Constants & Hard Limits                                        */
/* -------------------------------------------------------------------------- */

export const PLATFORM_LIMITS = {
  MAX_ACTIVE_ROOMS: 10,
  MAX_PLAYERS_PER_ROOM: 4,
  MAX_CONCURRENT_USERS: 40,
  MAX_ROUNDS_PER_MATCH: 4,
  MAX_DIALOGUE_LINES: 2,
  MIN_TOUCH_TARGET_PX: 48,
} as const;

/* -------------------------------------------------------------------------- */
/* 2. Bilingual Localization Contracts (Vietnamese 'vi' & English 'en')       */
/* -------------------------------------------------------------------------- */

export const LocaleSchema = z.enum(['vi', 'en']);
export type Locale = z.infer<typeof LocaleSchema>;

export const DEFAULT_LOCALE: Locale = 'vi';

export const LocalizedTextSchema = z
  .object({
    vi: z.string().min(1).max(120),
    en: z.string().min(1).max(120),
  })
  .strict();

export type LocalizedText = z.infer<typeof LocalizedTextSchema>;

export const ShortLinesTupleSchema = z.union([
  z.tuple([z.string().min(1).max(90)]),
  z.tuple([z.string().min(1).max(90), z.string().min(1).max(90)]),
]);

export type ShortLines = readonly [string] | readonly [string, string];

export const LocalizedLinesSchema = z
  .object({
    vi: ShortLinesTupleSchema,
    en: ShortLinesTupleSchema,
  })
  .strict();

export interface LocalizedLines {
  vi: ShortLines;
  en: ShortLines;
}

/* -------------------------------------------------------------------------- */
/* 3. Emote-Only Social Communication (Strictly 6 Predefined Stickers)        */
/* -------------------------------------------------------------------------- */

export const QUICK_EMOTES = [
  'EMOTE_1', // SHIELD_UP
  'EMOTE_2', // NICE_CATCH
  'EMOTE_3', // CAREFUL
  'EMOTE_4', // TEAMWORK
  'EMOTE_5', // THINKING
  'EMOTE_6', // CELEBRATE
] as const;

export const QuickEmoteSchema = z.enum(QUICK_EMOTES);
export type QuickEmoteId = z.infer<typeof QuickEmoteSchema>;

export interface EmoteMeta {
  key: string;
  label: LocalizedText;
  ariaLabel: LocalizedText;
}

export const EMOTE_METADATA: Record<QuickEmoteId, EmoteMeta> = {
  EMOTE_1: {
    key: 'SHIELD_UP',
    label: { vi: 'Bật Khiên!', en: 'Shield Up!' },
    ariaLabel: { vi: 'Gửi nhãn dán Bật Khiên', en: 'Send Shield Up emote' },
  },
  EMOTE_2: {
    key: 'NICE_CATCH',
    label: { vi: 'Bắt Hay!', en: 'Nice Catch!' },
    ariaLabel: { vi: 'Gửi nhãn dán Bắt Hay', en: 'Send Nice Catch emote' },
  },
  EMOTE_3: {
    key: 'CAREFUL',
    label: { vi: 'Cẩn Thận!', en: 'Careful!' },
    ariaLabel: { vi: 'Gửi nhãn dán Cẩn Thận', en: 'Send Careful emote' },
  },
  EMOTE_4: {
    key: 'TEAMWORK',
    label: { vi: 'Cố Lên Đội!', en: 'Go Squad!' },
    ariaLabel: { vi: 'Gửi nhãn dán Cố Lên Đội', en: 'Send Go Squad emote' },
  },
  EMOTE_5: {
    key: 'THINKING',
    label: { vi: 'Để Xem...', en: 'Hmm...' },
    ariaLabel: { vi: 'Gửi nhãn dán Đang Suy Nghĩ', en: 'Send Thinking emote' },
  },
  EMOTE_6: {
    key: 'CELEBRATE',
    label: { vi: 'Tuyệt Vời!', en: 'Woohoo!' },
    ariaLabel: { vi: 'Gửi nhãn dán Tuyệt Vời', en: 'Send Celebrate emote' },
  },
};

/* -------------------------------------------------------------------------- */
/* 4. Minigame & Badge Identifiers (6 Total, Staged Delivery)                 */
/* -------------------------------------------------------------------------- */

export const MINIGAME_IDS = [
  'password-forge',
  'chat-detective',
  'privacy-backpack',
  'phishing-bridge',
  'truth-lens',
  'cyber-boss-rush',
] as const;

export const MinigameIdSchema = z.enum(MINIGAME_IDS);
export type MinigameId = z.infer<typeof MinigameIdSchema>;

export const BADGE_IDS = [
  'first-match',
  'forge-master',
  'stranger-spotter',
  'privacy-guardian',
  'phish-buster',
  'fact-finder',
  'cyber-hero-boss',
] as const;

export const BadgeIdSchema = z.enum(BADGE_IDS);
export type BadgeId = z.infer<typeof BadgeIdSchema>;

/* -------------------------------------------------------------------------- */
/* 5. Auth, Room & Realtime API Contracts (Zod .strict(), Zero-PII)           */
/* -------------------------------------------------------------------------- */

export const RegisterRequestSchema = z
  .object({
    username: z.string().min(3).max(20),
    password: z.string().min(8).max(72),
    turnstileToken: z.string().min(1),
  })
  .strict();
export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

export const LoginRequestSchema = z
  .object({
    username: z.string().min(3).max(20),
    password: z.string().min(8).max(72),
  })
  .strict();
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export interface AuthUserResponse {
  userId: string;
  username: string;
  badges: BadgeId[];
}

export const CreateRoomRequestSchema = z
  .object({
    turnstileToken: z.string().min(1),
  })
  .strict();
export type CreateRoomRequest = z.infer<typeof CreateRoomRequestSchema>;

export const JoinRoomRequestSchema = z
  .object({
    code: z.string().regex(/^\d{4}$/, 'Room code must be 4 digits'),
  })
  .strict();
export type JoinRoomRequest = z.infer<typeof JoinRoomRequestSchema>;

export const SendEmoteRequestSchema = z
  .object({
    emoteId: QuickEmoteSchema,
  })
  .strict();
export type SendEmoteRequest = z.infer<typeof SendEmoteRequestSchema>;

export const RealtimeAuthRequestSchema = z
  .object({
    roomCode: z.string().regex(/^\d{4}$/),
  })
  .strict();
export type RealtimeAuthRequest = z.infer<typeof RealtimeAuthRequestSchema>;

export interface RealtimeAuthResponse {
  token: string;
  topic: string;
  expiresAt: string;
}

export const StartMatchRequestSchema = z
  .object({
    roomCode: z.string().regex(/^\d{4}$/),
    bossFinaleMode: z.boolean().optional(),
  })
  .strict();
export type StartMatchRequest = z.infer<typeof StartMatchRequestSchema>;

export const AdvanceMatchRequestSchema = z
  .object({
    matchId: z.string().uuid(),
  })
  .strict();
export type AdvanceMatchRequest = z.infer<typeof AdvanceMatchRequestSchema>;

/* -------------------------------------------------------------------------- */
/* 6. Server-Authoritative Minigame Submission (NO Score Allowed)             */
/* -------------------------------------------------------------------------- */

export const MinigameSubmissionSchema = z
  .object({
    matchId: z.string().uuid(),
    roundIndex: z.number().int().min(0).max(3),
    minigameId: MinigameIdSchema,
    choice_id: z.string().min(1).max(64),
    timingMetadata: z
      .object({
        clientElapsedMs: z.number().int().min(0).max(120_000),
      })
      .strict(),
    locale: LocaleSchema.default('vi'),
  })
  .strict();

export type MinigameSubmissionRequest = z.infer<typeof MinigameSubmissionSchema>;

export interface MinigameSubmissionResponse {
  accepted: boolean;
  roundIndex: number;
  awardedScore: number;
  totalPlayerScore: number;
  isCorrect: boolean;
  feedbackLines: LocalizedLines;
  unlockedBadges: BadgeId[];
}

/* -------------------------------------------------------------------------- */
/* 7. Sanitized Client Render Payloads for All 6 Minigames (No Ground Truth)  */
/* -------------------------------------------------------------------------- */

export interface BaseRoundPayload {
  roundIndex: number;
  durationSeconds: number;
  promptLines: LocalizedLines;
}

export interface PasswordForgeClientPayload extends BaseRoundPayload {
  minigameId: 'password-forge';
  forgeOptions: Array<{
    choice_id: string;
    label: string;
    icon: 'shield' | 'cracker' | 'cake' | 'rocket';
  }>;
}

export interface ChatDetectiveClientPayload extends BaseRoundPayload {
  minigameId: 'chat-detective';
  npcAlias: string;
  actions: Array<{
    choice_id: string;
    label: LocalizedText;
    badgeColor: 'green' | 'red' | 'amber';
  }>;
}

export interface PrivacyBackpackClientPayload extends BaseRoundPayload {
  minigameId: 'privacy-backpack';
  itemCard: {
    itemId: string;
    label: LocalizedText;
    sprite: string;
  };
  choices: Array<{
    choice_id: string;
    label: LocalizedText;
  }>;
}

export interface PhishingBridgeClientPayload extends BaseRoundPayload {
  minigameId: 'phishing-bridge';
  bridges: Array<{
    choice_id: string;
    displayUrl: string;
    urgencyTag: LocalizedText;
  }>;
}

export interface TruthLensClientPayload extends BaseRoundPayload {
  minigameId: 'truth-lens';
  headlineCard: {
    title: LocalizedText;
    clueHotspots: Array<{
      id: string;
      hint: LocalizedText;
    }>;
  };
  choices: Array<{
    choice_id: string;
    label: LocalizedText;
  }>;
}

export interface CyberBossRushClientPayload extends BaseRoundPayload {
  minigameId: 'cyber-boss-rush';
  bossName: string;
  bossHpPercent: number;
  bossAttack: {
    attackId: string;
    attackLabel: LocalizedText;
  };
  counterShields: Array<{
    choice_id: string;
    label: LocalizedText;
  }>;
}

export type ClientRoundPayload =
  | PasswordForgeClientPayload
  | ChatDetectiveClientPayload
  | PrivacyBackpackClientPayload
  | PhishingBridgeClientPayload
  | TruthLensClientPayload
  | CyberBossRushClientPayload;

/* -------------------------------------------------------------------------- */
/* 8. Server-Only Ground Truth & Shared Round State (Never Sent to Client)    */
/* -------------------------------------------------------------------------- */

export type ServerRoundGroundTruth =
  | {
      minigameId: 'password-forge';
      validChoiceIds: string[];
      bestChoiceId: string;
      reasonLines: LocalizedLines;
    }
  | {
      minigameId: 'chat-detective';
      correctChoiceId: string;
      partialChoiceId?: string;
      riskTag: string;
      reasonLines: LocalizedLines;
    }
  | {
      minigameId: 'privacy-backpack';
      correctChoiceId: string;
      category: string;
      reasonLines: LocalizedLines;
    }
  | {
      minigameId: 'phishing-bridge';
      correctChoiceId: string;
      trapTypes: Record<string, string>;
      reasonLines: LocalizedLines;
    }
  | {
      minigameId: 'truth-lens';
      correctChoiceId: string;
      reasoningTag: string;
      reasonLines: LocalizedLines;
    }
  | {
      minigameId: 'cyber-boss-rush';
      correctChoiceId: string;
      bossDamageOnHit: number;
      teamSynergyThreshold: number;
      reasonLines: LocalizedLines;
    };

export interface StoredMatchRound {
  roundIndex: number;
  minigameId: MinigameId;
  clientPayload: ClientRoundPayload;
  groundTruth: ServerRoundGroundTruth;
}

export interface MatchRoundState {
  bossHpPercent?: number;
  roundDeflectCount?: number;
}

/* -------------------------------------------------------------------------- */
/* 9. Supabase Realtime Channel (`room:{code}`) Discriminated Events          */
/* -------------------------------------------------------------------------- */

export interface RoomPlayerSummary {
  userId: string;
  username: string;
  isHost: boolean;
  isReady: boolean;
  score: number;
}

export interface ActiveMatchSnapshot {
  matchId: string;
  totalRounds: number;
  currentRoundIndex: number;
  round: ClientRoundPayload | null;
  roundExpiresAt: string | null;
  bossHpPercent?: number;
  submittedByCurrentUser: boolean;
  status: 'ACTIVE' | 'COMPLETED';
}

export interface RoomSnapshot {
  id: string;
  code: string;
  status: 'WAITING' | 'IN_PROGRESS' | 'COMPLETED' | 'EXPIRED';
  hostUserId: string;
  maxPlayers: number;
  expiresAt: string;
  players: RoomPlayerSummary[];
  activeMatch: ActiveMatchSnapshot | null;
  finalBadges: BadgeId[];
}

export type RoomRealtimeEvent =
  | {
      type: 'room_state';
      players: RoomPlayerSummary[];
      status: 'WAITING' | 'IN_PROGRESS' | 'COMPLETED';
    }
  | {
      type: 'emote';
      userId: string;
      username: string;
      emoteId: QuickEmoteId;
      sentAt: string;
    }
  | {
      type: 'round_start';
      matchId: string;
      round: ClientRoundPayload;
      roundExpiresAt: string;
    }
  | {
      type: 'score_update';
      leaderboard: Array<{ userId: string; username: string; score: number }>;
      bossHpPercent?: number;
    }
  | {
      type: 'round_end';
      roundIndex: number;
      bossHpPercent?: number;
    }
  | {
      type: 'match_complete';
      matchId: string;
      leaderboard: RoomPlayerSummary[];
      badgesByUser: Record<string, BadgeId[]>;
    };
