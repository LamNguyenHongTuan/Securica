import 'server-only';
import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { getActiveMinigames, getMinigameById, type MinigameRegistryEntry } from '@/lib/games/registry';
import { evaluateMinigameRound } from '@/lib/games/validators';
import { ROOM_INACTIVITY_TTL_MS, type PrismaTx } from '@/lib/server/rooms';
import {
  PLATFORM_LIMITS,
  type BadgeId,
  type ClientRoundPayload,
  type MatchRoundState,
  type MinigameId,
  type RoomPlayerSummary,
  type RoomRealtimeEvent,
  type ServerRoundGroundTruth,
  type StoredMatchRound,
} from '@/types/game';

const ROUND_GRACE_MS = 2000;

interface CuratedScenario {
  payload: Omit<ClientRoundPayload, 'roundIndex'>;
  groundTruth: ServerRoundGroundTruth;
}

const BUILTIN_SCENARIOS: Record<MinigameId, CuratedScenario> = {
  'password-forge': {
    payload: {
      minigameId: 'password-forge',
      durationSeconds: 30,
      promptLines: {
        vi: ['Rèn chìa khóa khiên trên đe nhé!', 'Chọn mật khẩu mạnh, tránh bẫy dễ đoán.'],
        en: ['Forge a shield key on the anvil!', 'Pick strong combos—avoid easy traps.'],
      },
      forgeOptions: [
        { choice_id: 'pf_opt_1', label: 'Blue!Tiger*42', icon: 'shield' },
        { choice_id: 'pf_opt_2', label: 'pizza1234', icon: 'cracker' },
        { choice_id: 'pf_opt_3', label: 'MyBday2015', icon: 'cake' },
        { choice_id: 'pf_opt_4', label: 'Moon#Rocket9!', icon: 'rocket' },
      ],
    } as Omit<Extract<ClientRoundPayload, { minigameId: 'password-forge' }>, 'roundIndex'>,
    groundTruth: {
      minigameId: 'password-forge',
      validChoiceIds: ['pf_opt_1', 'pf_opt_4'],
      bestChoiceId: 'pf_opt_4',
      reasonLines: {
        vi: ['Ghép từ, số và ký hiệu sẽ siêu an toàn!', 'Đừng dùng ngày sinh hay dãy số 1234 nhé.'],
        en: ['Mix words, numbers, and symbols!', 'Never use birthdays or simple sequences.'],
      },
    },
  },
  'chat-detective': {
    payload: {
      minigameId: 'chat-detective',
      durationSeconds: 30,
      npcAlias: 'PixelFox99',
      promptLines: {
        vi: ['Chào! Cho mình biết tên trường bạn', 'để mình gửi tặng xu miễn phí nhé!'],
        en: ['Hey! Tell me your school name', 'so I can send you free coins!'],
      },
      actions: [
        { choice_id: 'cd_safe_buddy', label: { vi: 'Đồng Ý Ngay', en: 'Say Yes' }, badgeColor: 'green' },
        { choice_id: 'cd_block_report', label: { vi: 'Chặn & Báo Cáo', en: 'Block & Report' }, badgeColor: 'red' },
        { choice_id: 'cd_ask_adult', label: { vi: 'Hỏi Người Lớn', en: 'Ask Trusted Adult' }, badgeColor: 'amber' },
      ],
    } as Omit<Extract<ClientRoundPayload, { minigameId: 'chat-detective' }>, 'roundIndex'>,
    groundTruth: {
      minigameId: 'chat-detective',
      correctChoiceId: 'cd_block_report',
      partialChoiceId: 'cd_ask_adult',
      riskTag: 'pii_solicitation',
      reasonLines: {
        vi: ['Không chia sẻ trường học với người lạ!', 'Hãy chặn, báo cáo và nhờ người lớn giúp.'],
        en: ['Never share your school with strangers!', 'Block, report, and tell a trusted adult.'],
      },
    },
  },
  'privacy-backpack': {
    payload: {
      minigameId: 'privacy-backpack',
      durationSeconds: 30,
      promptLines: {
        vi: ['Món đồ này thuộc về đâu nhỉ?', 'Khóa chặt thông tin riêng tư vào ba lô!'],
        en: ['Where does this item belong?', 'Keep private clues locked safely!'],
      },
      itemCard: {
        itemId: 'pb_item_school_id',
        label: { vi: 'Thẻ Học Sinh Trường Hoa Mai', en: 'Oakwood School Badge' },
        sprite: 'school_tag',
      },
      choices: [
        { choice_id: 'pb_private_backpack', label: { vi: 'Khóa Vào Ba Lô', en: 'Lock in Backpack' } },
        { choice_id: 'pb_public_board', label: { vi: 'Ghim Lên Bảng Chung', en: 'Share Publicly' } },
      ],
    } as Omit<Extract<ClientRoundPayload, { minigameId: 'privacy-backpack' }>, 'roundIndex'>,
    groundTruth: {
      minigameId: 'privacy-backpack',
      correctChoiceId: 'pb_private_backpack',
      category: 'location_pii',
      reasonLines: {
        vi: ['Thẻ trường tiết lộ nơi bạn học đấy!', 'Luôn cất kỹ thông tin riêng tư trong ba lô.'],
        en: ['School badges reveal where you go!', 'Always lock personal info inside your backpack.'],
      },
    },
  },
  'phishing-bridge': {
    payload: {
      minigameId: 'phishing-bridge',
      durationSeconds: 35,
      promptLines: {
        vi: ['Hãy băng qua cây cầu an toàn!', 'Coi chừng đường link giả mạo lừa đảo.'],
        en: ['Cross the safe bridge!', 'Watch out for sneaky fake links.'],
      },
      bridges: [
        {
          choice_id: 'phb_bridge_1',
          displayUrl: 'cybersc0ut-free-gems.xyz',
          urgencyTag: { vi: 'NHẤN NGAY!', en: 'ACT NOW!' },
        },
        {
          choice_id: 'phb_bridge_2',
          displayUrl: 'play.cyberscout.edu',
          urgencyTag: { vi: 'Trang Chính Thức', en: 'Official Club' },
        },
        {
          choice_id: 'phb_bridge_3',
          displayUrl: 'cyberscout.login-prize.ru',
          urgencyTag: { vi: 'Nhận Quà Gấp!', en: 'Claim Fast!' },
        },
      ],
    } as Omit<Extract<ClientRoundPayload, { minigameId: 'phishing-bridge' }>, 'roundIndex'>,
    groundTruth: {
      minigameId: 'phishing-bridge',
      correctChoiceId: 'phb_bridge_2',
      trapTypes: { phb_bridge_1: 'typosquatting', phb_bridge_3: 'suspicious_subdomain' },
      reasonLines: {
        vi: ['Kiểm tra kỹ tên miền chính thức trước khi nhấn!', 'Link quà gấp hay sai chữ thường là bẫy đấy.'],
        en: ['Check the official domain carefully first!', 'Urgent prize links with typos are traps.'],
      },
    },
  },
  'truth-lens': {
    payload: {
      minigameId: 'truth-lens',
      durationSeconds: 35,
      promptLines: {
        vi: ['Soi bài đăng bằng Kính Lúp Sự Thật!', 'Tin này là sự thật hay chiêu lừa nhỉ?'],
        en: ['Scan the post with Truth Lens!', 'Is this headline real or a trick?'],
      },
      headlineCard: {
        title: { vi: 'Nhấn Đây Để Nhân Đôi Pin Điện Thoại!', en: 'Tap Here to Double Your Battery!' },
        clueHotspots: [
          { id: 'clue_1', hint: { vi: 'Không có nguồn uy tín', en: 'No real tech source' } },
          { id: 'clue_2', hint: { vi: 'Hứa hẹn phép màu vô lý', en: 'Promises impossible magic' } },
        ],
      },
      choices: [
        { choice_id: 'tl_real_fact', label: { vi: 'Tin Đáng Tin Cậy', en: 'Trusted Fact' } },
        { choice_id: 'tl_fake_trick', label: { vi: 'Tin Giả Lừa Đảo', en: 'Fake Trick' } },
      ],
    } as Omit<Extract<ClientRoundPayload, { minigameId: 'truth-lens' }>, 'roundIndex'>,
    groundTruth: {
      minigameId: 'truth-lens',
      correctChoiceId: 'tl_fake_trick',
      reasoningTag: 'impossible_claim',
      reasonLines: {
        vi: ['Không trang web nào nhân đôi pin được đâu!', 'Luôn kiểm tra nguồn trước khi tin nhé.'],
        en: ['No website can magically double your battery!', 'Always verify the source before believing.'],
      },
    },
  },
  'cyber-boss-rush': {
    payload: {
      minigameId: 'cyber-boss-rush',
      durationSeconds: 40,
      bossName: 'Glitch-Bot 9000',
      bossHpPercent: 100,
      promptLines: {
        vi: ['Glitch-Bot tung cửa sổ đăng nhập giả!', 'Chọn đúng Khiên Mạng để chặn đứng nó!'],
        en: ['Glitch-Bot launched a fake login popup!', 'Pick the right Cyber Shield to block it!'],
      },
      bossAttack: {
        attackId: 'cbr_wave_phish',
        attackLabel: { vi: 'Cửa Sổ Đăng Nhập Giả!', en: 'Fake Login Popup!' },
      },
      counterShields: [
        { choice_id: 'cbr_shield_url_check', label: { vi: 'Kiểm Tra Link Chính Thức', en: 'Check Official URL' } },
        { choice_id: 'cbr_shield_share_pass', label: { vi: 'Nhập Mật Khẩu Nhanh', en: 'Type Password Fast' } },
        { choice_id: 'cbr_shield_click_ok', label: { vi: 'Nhấn Cho Phép Tất Cả', en: 'Click Allow All' } },
      ],
    } as Omit<Extract<ClientRoundPayload, { minigameId: 'cyber-boss-rush' }>, 'roundIndex'>,
    groundTruth: {
      minigameId: 'cyber-boss-rush',
      correctChoiceId: 'cbr_shield_url_check',
      bossDamageOnHit: 35,
      teamSynergyThreshold: 0.5,
      reasonLines: {
        vi: ['Tuyệt vời! Cả đội đã chặn đứng cửa sổ giả!', 'Luôn kiểm tra URL trước khi đăng nhập.'],
        en: ['Awesome! Squad blocked the fake popup!', 'Always verify the URL before signing in.'],
      },
    },
  },
};

function shuffleCryptographically<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    const current = copy[i];
    const target = copy[j];
    if (current !== undefined && target !== undefined) {
      copy[i] = target;
      copy[j] = current;
    }
  }
  return copy;
}

/**
 * Randomly selects `Math.min(4, activeGames.length)` distinct active minigames.
 * In Milestone 2 when `cyber-boss-rush` is active and 4 rounds are selected, places it in Round 4.
 */
export function selectMatchMinigames(bossFinaleMode = true): MinigameRegistryEntry[] {
  const activeGames = getActiveMinigames();
  const roundCount = Math.min(PLATFORM_LIMITS.MAX_ROUNDS_PER_MATCH, activeGames.length);

  if (roundCount === 0) {
    throw new Error('No active minigames registered');
  }

  const bossEntry = activeGames.find((g) => g.id === 'cyber-boss-rush');
  if (bossFinaleMode && bossEntry && roundCount === PLATFORM_LIMITS.MAX_ROUNDS_PER_MATCH) {
    const others = shuffleCryptographically(activeGames.filter((g) => g.id !== 'cyber-boss-rush'));
    return [...others.slice(0, roundCount - 1), bossEntry];
  }

  return shuffleCryptographically(activeGames).slice(0, roundCount);
}

export async function buildMatchRounds(
  tx: PrismaTx,
  selectedGames: readonly MinigameRegistryEntry[]
): Promise<{ rounds: StoredMatchRound[]; initialState: MatchRoundState }> {
  const rounds: StoredMatchRound[] = [];

  for (let index = 0; index < selectedGames.length; index += 1) {
    const entry = selectedGames[index];
    if (!entry) continue;

    const dbScenarios = await tx.staticScenario.findMany({
      where: { minigameId: entry.id, isActive: true },
      select: { payload: true, groundTruth: true },
    });

    const chosenDb =
      dbScenarios.length > 0 ? dbScenarios[crypto.randomInt(0, dbScenarios.length)] : undefined;

    const fallback = BUILTIN_SCENARIOS[entry.id];
    const basePayload = (chosenDb?.payload ?? fallback.payload) as Omit<ClientRoundPayload, 'roundIndex'>;
    const groundTruth = (chosenDb?.groundTruth ?? fallback.groundTruth) as ServerRoundGroundTruth;

    rounds.push({
      roundIndex: index,
      minigameId: entry.id,
      clientPayload: {
        ...basePayload,
        roundIndex: index,
      } as ClientRoundPayload,
      groundTruth,
    });
  }

  const hasBossRound = selectedGames.some((g) => g.id === 'cyber-boss-rush');
  const initialState: MatchRoundState = hasBossRound
    ? { bossHpPercent: 100, roundDeflectCount: 0 }
    : {};

  return { rounds, initialState };
}

export interface EvaluatedChoice {
  isCorrect: boolean;
  awardedScore: number;
  earnedBadge: BadgeId | null;
  updatedRoundState: MatchRoundState;
}

/**
 * Single source of truth: delegates scoring and Boss Rush HP state calculation
 * directly to the central validator dispatcher (`src/lib/games/validators/index.ts`).
 */
export function evaluateChoiceAgainstGroundTruth(params: {
  groundTruth: ServerRoundGroundTruth;
  choiceId: string;
  serverElapsedMs: number;
  durationSeconds: number;
  currentRoundState: MatchRoundState;
}): EvaluatedChoice {
  const evaluated = evaluateMinigameRound({
    groundTruth: params.groundTruth,
    choiceId: params.choiceId,
    serverElapsedMs: params.serverElapsedMs,
    durationSeconds: params.durationSeconds,
    currentRoundState: params.currentRoundState,
  });

  const registryBadge = getMinigameById(params.groundTruth.minigameId)?.badgeId ?? null;
  const updatedRoundState: MatchRoundState =
    'updatedRoundState' in evaluated && evaluated.updatedRoundState
      ? (evaluated.updatedRoundState as MatchRoundState)
      : { ...params.currentRoundState };

  return {
    isCorrect: evaluated.isCorrect,
    awardedScore: evaluated.awardedScore,
    earnedBadge: evaluated.unlocksBadge ? registryBadge : null,
    updatedRoundState,
  };
}

export interface AdvanceMatchResult {
  advanced: boolean;
  synergyBonusApplied: boolean;
  roomCode: string | null;
  events: RoomRealtimeEvent[];
  leaderboard: RoomPlayerSummary[];
  badgesByUser: Record<string, BadgeId[]>;
}

/**
 * Anti-deadlock round transition engine.
 * Advances `currentRound` (or completes the match + awards `first-match`) whenever either:
 * 1) All current `room_players` have submitted for `currentRound`, OR
 * 2) `now > roundExpiresAt + ROUND_GRACE_MS`.
 */
export async function advanceRoundIfReadyOrExpired(
  tx: PrismaTx,
  matchId: string
): Promise<AdvanceMatchResult> {
  const match = await tx.match.findUnique({
    where: { id: matchId },
    select: {
      id: true,
      roomId: true,
      roundsData: true,
      roundState: true,
      currentRound: true,
      roundExpiresAt: true,
      status: true,
      room: {
        select: {
          id: true,
          code: true,
          hostUserId: true,
          players: {
            orderBy: { joinedAt: 'asc' },
            select: {
              userId: true,
              isReady: true,
              user: { select: { username: true } },
            },
          },
        },
      },
    },
  });

  if (!match || match.status !== 'ACTIVE') {
    return {
      advanced: false,
      synergyBonusApplied: false,
      roomCode: match?.room.code ?? null,
      events: [],
      leaderboard: [],
      badgesByUser: {},
    };
  }

  const storedRounds = match.roundsData as unknown as StoredMatchRound[];
  const roundIndex = match.currentRound;
  const currentRound = storedRounds[roundIndex];
  if (!currentRound) {
    return {
      advanced: false,
      synergyBonusApplied: false,
      roomCode: match.room.code,
      events: [],
      leaderboard: [],
      badgesByUser: {},
    };
  }

  const roundSubmissions = await tx.matchSubmission.findMany({
    where: { matchId, roundIndex },
    select: { userId: true, awardedScore: true },
  });

  const now = new Date();
  const activePlayerIds = new Set(match.room.players.map((p) => p.userId));
  const activeRoundSubmissions = roundSubmissions.filter((sub) => activePlayerIds.has(sub.userId));
  const playerCount = match.room.players.length;
  const allSubmitted = playerCount > 0 && activeRoundSubmissions.length >= playerCount;
  const isExpired = match.roundExpiresAt
    ? now.getTime() > match.roundExpiresAt.getTime() + ROUND_GRACE_MS
    : false;

  if (!allSubmitted && !isExpired) {
    return {
      advanced: false,
      synergyBonusApplied: false,
      roomCode: match.room.code,
      events: [],
      leaderboard: [],
      badgesByUser: {},
    };
  }

  const nextRoundState: MatchRoundState = { ...((match.roundState ?? {}) as MatchRoundState) };
  let synergyBonusApplied = false;

  // Apply Cyber Boss Rush squad synergy bonus atomically once when round finishes
  if (currentRound.groundTruth.minigameId === 'cyber-boss-rush' && playerCount > 0) {
    const deflectRatio = (nextRoundState.roundDeflectCount ?? 0) / playerCount;
    if (deflectRatio >= currentRound.groundTruth.teamSynergyThreshold) {
      const updated = await tx.matchSubmission.updateMany({
        where: { matchId, roundIndex, awardedScore: { gt: 0 } },
        data: { awardedScore: { increment: 50 } },
      });
      if (updated.count > 0) {
        synergyBonusApplied = true;
      }
    }
  }

  const events: RoomRealtimeEvent[] = [
    {
      type: 'round_end',
      roundIndex,
      ...(nextRoundState.bossHpPercent !== undefined
        ? { bossHpPercent: nextRoundState.bossHpPercent }
        : {}),
    },
  ];

  const badgesByUser: Record<string, BadgeId[]> = {};
  const nextRoundIndex = roundIndex + 1;
  const upcoming = storedRounds[nextRoundIndex];

  if (upcoming) {
    const nextExpires = new Date(now.getTime() + upcoming.clientPayload.durationSeconds * 1000);
    nextRoundState.roundDeflectCount = 0;

    await tx.match.update({
      where: { id: matchId },
      data: {
        currentRound: nextRoundIndex,
        roundStartedAt: now,
        roundExpiresAt: nextExpires,
        roundState: nextRoundState as unknown as Prisma.InputJsonValue,
      },
    });

    const sanitizedUpcoming: ClientRoundPayload =
      nextRoundState.bossHpPercent !== undefined &&
      upcoming.clientPayload.minigameId === 'cyber-boss-rush'
        ? { ...upcoming.clientPayload, bossHpPercent: nextRoundState.bossHpPercent }
        : upcoming.clientPayload;

    events.push({
      type: 'round_start',
      matchId,
      round: sanitizedUpcoming,
      roundExpiresAt: nextExpires.toISOString(),
    });
  } else {
    await tx.match.update({
      where: { id: matchId },
      data: {
        status: 'COMPLETED',
        roundState: nextRoundState as unknown as Prisma.InputJsonValue,
      },
    });
    await tx.room.update({
      where: { id: match.roomId },
      data: {
        status: 'COMPLETED',
        expiresAt: new Date(Date.now() + ROOM_INACTIVITY_TTL_MS),
      },
    });

    for (const player of match.room.players) {
      await tx.userBadge.upsert({
        where: {
          userId_badgeId: {
            userId: player.userId,
            badgeId: 'first-match',
          },
        },
        update: {},
        create: {
          userId: player.userId,
          badgeId: 'first-match',
        },
      });
      const userBadges = await tx.userBadge.findMany({
        where: { userId: player.userId },
        select: { badgeId: true },
      });
      badgesByUser[player.userId] = userBadges.map((b) => b.badgeId as BadgeId);
    }
  }

  const allSubmissions = await tx.matchSubmission.findMany({
    where: { matchId },
    select: { userId: true, awardedScore: true },
  });

  const scoreByUser = new Map<string, number>();
  for (const sub of allSubmissions) {
    scoreByUser.set(sub.userId, (scoreByUser.get(sub.userId) ?? 0) + sub.awardedScore);
  }

  const leaderboard: RoomPlayerSummary[] = match.room.players.map((p) => ({
    userId: p.userId,
    username: p.user.username,
    isHost: p.userId === match.room.hostUserId,
    isReady: p.isReady,
    score: scoreByUser.get(p.userId) ?? 0,
  }));

  if (!upcoming) {
    events.push({
      type: 'match_complete',
      matchId,
      leaderboard,
      badgesByUser,
    });
  }

  return {
    advanced: true,
    synergyBonusApplied,
    roomCode: match.room.code,
    events,
    leaderboard,
    badgesByUser,
  };
}
