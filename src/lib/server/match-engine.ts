import 'server-only';
import crypto from 'node:crypto';
import { getActiveMinigames, getMinigameById, type MinigameRegistryEntry } from '@/lib/games/registry';
import type { PrismaTx } from '@/lib/server/rooms';
import {
  PLATFORM_LIMITS,
  type BadgeId,
  type ClientRoundPayload,
  type MatchRoundState,
  type MinigameId,
  type ServerRoundGroundTruth,
  type StoredMatchRound,
} from '@/types/game';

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

export function evaluateChoiceAgainstGroundTruth(params: {
  groundTruth: ServerRoundGroundTruth;
  choiceId: string;
  serverElapsedMs: number;
  durationSeconds: number;
  currentRoundState: MatchRoundState;
}): EvaluatedChoice {
  const { groundTruth, choiceId, serverElapsedMs, durationSeconds, currentRoundState } = params;
  const durationMs = Math.max(1000, durationSeconds * 1000);
  const speedRatio = Math.max(0, Math.min(1, 1 - serverElapsedMs / durationMs));
  const nextState: MatchRoundState = { ...currentRoundState };
  const registryBadge = getMinigameById(groundTruth.minigameId)?.badgeId ?? null;

  switch (groundTruth.minigameId) {
    case 'password-forge': {
      const isValid = groundTruth.validChoiceIds.includes(choiceId);
      if (!isValid) {
        return { isCorrect: false, awardedScore: 0, earnedBadge: null, updatedRoundState: nextState };
      }
      const isBest = choiceId === groundTruth.bestChoiceId;
      const bonus = Math.round((isBest ? 50 : 35) * speedRatio);
      return {
        isCorrect: true,
        awardedScore: 100 + bonus,
        earnedBadge: registryBadge,
        updatedRoundState: nextState,
      };
    }

    case 'chat-detective': {
      if (choiceId === groundTruth.correctChoiceId) {
        return {
          isCorrect: true,
          awardedScore: 120 + Math.round(40 * speedRatio),
          earnedBadge: registryBadge,
          updatedRoundState: nextState,
        };
      }
      if (groundTruth.partialChoiceId && choiceId === groundTruth.partialChoiceId) {
        return {
          isCorrect: true,
          awardedScore: 40,
          earnedBadge: null,
          updatedRoundState: nextState,
        };
      }
      return { isCorrect: false, awardedScore: 0, earnedBadge: null, updatedRoundState: nextState };
    }

    case 'privacy-backpack': {
      const isCorrect = choiceId === groundTruth.correctChoiceId;
      return {
        isCorrect,
        awardedScore: isCorrect ? 100 + Math.round(50 * speedRatio) : 0,
        earnedBadge: isCorrect ? registryBadge : null,
        updatedRoundState: nextState,
      };
    }

    case 'phishing-bridge': {
      const isCorrect = choiceId === groundTruth.correctChoiceId;
      return {
        isCorrect,
        awardedScore: isCorrect ? 125 + Math.round(50 * speedRatio) : 0,
        earnedBadge: isCorrect ? registryBadge : null,
        updatedRoundState: nextState,
      };
    }

    case 'truth-lens': {
      const isCorrect = choiceId === groundTruth.correctChoiceId;
      return {
        isCorrect,
        awardedScore: isCorrect ? 120 + Math.round(40 * speedRatio) : 0,
        earnedBadge: isCorrect ? registryBadge : null,
        updatedRoundState: nextState,
      };
    }

    case 'cyber-boss-rush': {
      const isCorrect = choiceId === groundTruth.correctChoiceId;
      if (isCorrect) {
        const currentHp = nextState.bossHpPercent ?? 100;
        nextState.bossHpPercent = Math.max(0, currentHp - groundTruth.bossDamageOnHit);
        nextState.roundDeflectCount = (nextState.roundDeflectCount ?? 0) + 1;
      }
      return {
        isCorrect,
        awardedScore: isCorrect ? 150 + Math.round(50 * speedRatio) : 0,
        earnedBadge: isCorrect ? registryBadge : null,
        updatedRoundState: nextState,
      };
    }
  }
}
