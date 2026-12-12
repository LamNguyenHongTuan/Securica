import 'server-only';
import { GoogleGenAI, HarmBlockThreshold, HarmCategory, Type } from '@google/genai';
import { z } from 'zod';
import { getServerEnv } from '@/lib/env';
import { containsUnsafeFeedbackTerm } from '@/lib/security/username';
import { prisma } from '@/lib/server/prisma';
import { checkRateLimitOrBypass } from '@/lib/ai/rate-helper';
import {
  ShortLinesTupleSchema,
  type Locale,
  type LocalizedLines,
  type MinigameId,
  type ServerRoundGroundTruth,
  type ShortLines,
} from '@/types/game';

const GeminiFeedbackSchema = z
  .object({
    lines: ShortLinesTupleSchema,
  })
  .strict();

const URL_OR_HTML_REGEX = /(https?:\/\/|www\.|<[^>]+>)/i;
const PII_PATTERN_REGEX = /(@|\d{9,11})/;

const DEFAULT_FALLBACK_FEEDBACK: Record<MinigameId, { correct: LocalizedLines; incorrect: LocalizedLines }> = {
  'password-forge': {
    correct: {
      vi: ['Tuyệt vời! Mật khẩu mạnh bảo vệ tài khoản!', 'Ghép chữ, số và ký hiệu rất thông minh.'],
      en: ['Awesome! Strong keys keep hackers out!', 'Mixing words, numbers, and symbols works best.'],
    },
    incorrect: {
      vi: ['Cẩn thận nhé! Mật khẩu này hơi dễ đoán.', 'Hãy ghép từ, số và ký hiệu đặc biệt nha!'],
      en: ['Watch out! That key is easy to guess.', 'Try mixing random words, numbers, and symbols!'],
    },
  },
  'chat-detective': {
    correct: {
      vi: ['Thám tử giỏi lắm! Đừng tin người lạ hỏi thông tin.', 'Luôn chặn, báo cáo và hỏi người lớn nhé.'],
      en: ['Great detective work! Never trust stranger bait.', 'Block, report, and ask a trusted adult.'],
    },
    incorrect: {
      vi: ['Nguy hiểm đấy! Không chia sẻ thông tin cá nhân.', 'Người lạ hỏi tên trường hay quà là bẫy nhé!'],
      en: ['Careful! Never share personal info with strangers.', 'Free gift promises from strangers are traps!'],
    },
  },
  'privacy-backpack': {
    correct: {
      vi: ['Chuẩn rồi! Thông tin riêng tư đã được khóa kỹ.', 'Chỉ chia sẻ những điều chung chung vui vẻ thôi!'],
      en: ['Spot on! Private clues are safely locked away.', 'Only share safe, non-personal fun facts!'],
    },
    incorrect: {
      vi: ['Ôi! Đừng để lộ thông tin riêng tư công khai.', 'Hãy cất địa chỉ, số điện thoại và trường vào ba lô!'],
      en: ['Oops! Keep personal details off public boards.', 'Lock school, address, and phone clues inside!'],
    },
  },
  'phishing-bridge': {
    correct: {
      vi: ['An toàn qua cầu! Bạn nhận ra link thật rất chuẩn.', 'Luôn kiểm tra kỹ từng chữ cái của đường link.'],
      en: ['Safe crossing! You spotted the real domain.', 'Always inspect every letter of a link first.'],
    },
    incorrect: {
      vi: ['Coi chừng sập bẫy! Link giả hay viết sai chính tả.', 'Đừng vội nhấn vào lời hứa nhận quà gấp nhé!'],
      en: ['Trap alert! Fake links often hide sneaky typos.', 'Never rush into urgent prize links!'],
    },
  },
  'truth-lens': {
    correct: {
      vi: ['Mắt thần tinh anh! Bạn đã soi ra tin giả.', 'Luôn kiểm tra nguồn tin trước khi tin tưởng.'],
      en: ['Sharp eyes! You spotted the fake claim.', 'Always check the source before believing posts.'],
    },
    incorrect: {
      vi: ['Khoan tin vội nhé! Hãy tìm nguồn uy tín trước.', 'Lời hứa kỳ diệu quá mức thường là chiêu lừa.'],
      en: ['Pause before believing! Look for real sources.', 'Impossible magic promises are usually tricks.'],
    },
  },
  'cyber-boss-rush': {
    correct: {
      vi: ['Đỡ đòn xuất sắc! Khiên mạng bảo vệ cả đội!', 'Cảnh giác cao độ giúp đánh bại Glitch-Bot!'],
      en: ['Epic shield block! Squad defense held strong!', 'Smart safety choices beat Glitch-Bot!'],
    },
    incorrect: {
      vi: ['Glitch-Bot đánh trúng rồi! Đừng vội nhấn bừa.', 'Bình tĩnh chọn đúng khiên an toàn để phản công!'],
      en: ['Glitch-Bot landed a hit! Stay calm first.', 'Pick the safe verification shield next wave!'],
    },
  },
};

function sanitizeMascotLines(lines: readonly string[]): ShortLines | null {
  if (lines.length === 0 || lines.length > 2) {
    return null;
  }

  const cleaned: string[] = [];
  for (const rawLine of lines) {
    const trimmed = rawLine.replace(/\s+/g, ' ').trim();
    if (trimmed.length === 0 || trimmed.length > 90) {
      return null;
    }
    if (URL_OR_HTML_REGEX.test(trimmed) || PII_PATTERN_REGEX.test(trimmed)) {
      return null;
    }
    if (containsUnsafeFeedbackTerm(trimmed)) {
      return null;
    }
    cleaned.push(trimmed);
  }

  if (cleaned.length === 1 && cleaned[0]) {
    return [cleaned[0]];
  }
  if (cleaned.length === 2 && cleaned[0] && cleaned[1]) {
    return [cleaned[0], cleaned[1]];
  }
  return null;
}

async function resolveStaticFallbackLines(
  minigameId: MinigameId,
  isCorrect: boolean,
  locale: Locale,
  groundTruth?: ServerRoundGroundTruth
): Promise<ShortLines> {
  if (isCorrect && groundTruth?.reasonLines) {
    return groundTruth.reasonLines[locale];
  }

  try {
    const scenario = await prisma.staticScenario.findFirst({
      where: { minigameId, isActive: true },
      select: { groundTruth: true },
    });
    if (scenario && isCorrect && typeof scenario.groundTruth === 'object' && scenario.groundTruth !== null) {
      const gt = scenario.groundTruth as Partial<ServerRoundGroundTruth>;
      if (gt.reasonLines?.[locale]) {
        return gt.reasonLines[locale];
      }
    }
  } catch {
    // DB unavailable fallback uses deterministic in-memory bilingual copy below.
  }

  const fallback = DEFAULT_FALLBACK_FEEDBACK[minigameId];
  return isCorrect ? fallback.correct[locale] : fallback.incorrect[locale];
}

export interface MascotFeedbackInput {
  userId: string;
  minigameId: MinigameId;
  isCorrect: boolean;
  locale: Locale;
  groundTruth?: ServerRoundGroundTruth;
}

/**
 * Generates kid-safe 2-line mascot feedback via Gemini in the player's active locale,
 * enforcing strict Zod, PII, profanity, and line-length guardrails with automatic
 * static fallback on any error, timeout, rate limit, or safety violation.
 */
export async function generateKidSafeFeedback(input: MascotFeedbackInput): Promise<LocalizedLines> {
  const fallbackVi = await resolveStaticFallbackLines(input.minigameId, input.isCorrect, 'vi', input.groundTruth);
  const fallbackEn = await resolveStaticFallbackLines(input.minigameId, input.isCorrect, 'en', input.groundTruth);

  const env = getServerEnv();
  if (!env.GEMINI_API_KEY) {
    return { vi: fallbackVi, en: fallbackEn };
  }

  const allowed = await checkRateLimitOrBypass(input.userId);
  if (!allowed) {
    return { vi: fallbackVi, en: fallbackEn };
  }

  try {
    const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
    const targetLanguage = input.locale === 'vi' ? 'Vietnamese' : 'English';
    const outcome = input.isCorrect ? 'correct safety choice' : 'unsafe trap choice';

    const response = await ai.models.generateContent({
      model: env.GEMINI_MODEL,
      contents: [
        `You are CyberScout Mascot teaching children ages 7-13.`,
        `Write encouraging 2-line feedback in ${targetLanguage} for minigame "${input.minigameId}" after a ${outcome}.`,
        `Rules: Max 2 short lines (<= 80 characters each). No URLs, no HTML, no PII questions, no scary tone.`,
      ].join(' '),
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            lines: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              minItems: 1,
              maxItems: 2,
            },
          },
          required: ['lines'],
        },
        safetySettings: [
          { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE },
          { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE },
          { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE },
          { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE },
        ],
        abortSignal: AbortSignal.timeout(3500),
      },
    });

    const rawText = response.text;
    if (!rawText) {
      return { vi: fallbackVi, en: fallbackEn };
    }

    const parsed = GeminiFeedbackSchema.safeParse(JSON.parse(rawText));
    if (!parsed.success) {
      return { vi: fallbackVi, en: fallbackEn };
    }

    const sanitized = sanitizeMascotLines(parsed.data.lines);
    if (!sanitized) {
      return { vi: fallbackVi, en: fallbackEn };
    }

    return input.locale === 'vi'
      ? { vi: sanitized, en: fallbackEn }
      : { vi: fallbackVi, en: sanitized };
  } catch {
    return { vi: fallbackVi, en: fallbackEn };
  }
}
