import 'server-only';

const USERNAME_ALLOWLIST_REGEX = /^[a-zA-Z0-9_-]{3,20}$/;
const CONSECUTIVE_DIGITS_REGEX = /\d{9,11}/;

const ENGLISH_SUBSTRING_TERMS: readonly string[] = [
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'dick',
  'cock',
  'pussy',
  'cunt',
  'whore',
  'slut',
  'nigger',
  'nigga',
  'faggot',
  'retard',
  'porn',
  'nude',
  'rape',
  'suicide',
  'admin',
  'moderator',
  'cyberscoutstaff',
];

const ENGLISH_BOUNDARY_TERMS: readonly string[] = ['kill', 'sex'];

/**
 * ASCII-folded Vietnamese profanity for strict ASCII username handles (where diacritics do not exist).
 */
const USERNAME_VI_ASCII_TERMS: readonly string[] = [
  'dit',
  'ditme',
  'duma',
  'dume',
  'duongvat',
  'lon',
  'cailon',
  'buoi',
  'concac',
  'cac',
  'vl',
  'vcl',
  'dmm',
  'dcm',
  'dm',
  'chode',
  'matday',
  'khonnan',
  'ngu',
  'occho',
];

/**
 * Diacritic-preserving Vietnamese slurs for bilingual AI mascot feedback moderation.
 * Prevents false positives against safe words like "người lớn", "các bạn", "buổi", and "ngủ".
 */
const DIACRITIC_VI_PROFANITY_PHRASES: readonly string[] = [
  'địt',
  'địt mẹ',
  'đụ',
  'đụ má',
  'đụ mẹ',
  'lồn',
  'cái lồn',
  'buồi',
  'con cặc',
  'cặc',
  'vãi lồn',
  'chó đẻ',
  'mất dạy',
  'khốn nạn',
  'óc chó',
  'ngu',
];

const LEETSPEAK_MAP: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
};

function normalizeAsciiWithLeetspeak(input: string, stripSeparators: boolean): string {
  const folded = input
    .normalize('NFKC')
    .replace(/\u0111/g, 'd')
    .replace(/\u0110/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  let mapped = '';
  for (const ch of folded) {
    mapped += LEETSPEAK_MAP[ch] ?? ch;
  }

  return stripSeparators ? mapped.replace(/[^a-z0-9]/g, '') : mapped;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesWordBoundaries(text: string, phrase: string): boolean {
  const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(phrase)}($|[^\\p{L}\\p{N}])`, 'iu');
  return pattern.test(text);
}

/**
 * Username-focused safety blocklist (handles ASCII + separator + leetspeak tricks while
 * matching 'kill'/'sex' and short VI tokens on segment boundaries so 'CyberSkill99' passes).
 */
export function containsBlockedSafetyTerm(input: string): boolean {
  const compact = normalizeAsciiWithLeetspeak(input, true);
  const spaced = normalizeAsciiWithLeetspeak(input, false);
  const tokens = spaced.split(/[^a-z0-9]+/).filter(Boolean);

  for (const term of ENGLISH_SUBSTRING_TERMS) {
    if (compact.includes(term)) {
      return true;
    }
  }

  for (const term of ENGLISH_BOUNDARY_TERMS) {
    if (tokens.includes(term) || compact === term) {
      return true;
    }
  }

  for (const term of USERNAME_VI_ASCII_TERMS) {
    if (term.length <= 3) {
      if (tokens.includes(term) || compact === term) {
        return true;
      }
    } else if (compact.includes(term)) {
      return true;
    }
  }

  return false;
}

/**
 * Dedicated bilingual AI mascot moderation helper.
 * Preserves Vietnamese diacritics before checking Vietnamese slurs so legitimate safety words
 * ("người lớn", "các bạn", "buổi", "ngủ") are never falsely rejected.
 */
export function containsUnsafeFeedbackTerm(text: string): boolean {
  const viNormalized = text.normalize('NFKC').toLowerCase();
  for (const phrase of DIACRITIC_VI_PROFANITY_PHRASES) {
    if (matchesWordBoundaries(viNormalized, phrase)) {
      return true;
    }
  }

  // English profanity / unsafe check (strictly avoiding VI diacritic folding collisions)
  const asciiSpaced = text
    .normalize('NFKC')
    .replace(/[^\x00-\x7F]/g, ' ')
    .toLowerCase();
  let leetSpaced = '';
  for (const ch of asciiSpaced) {
    leetSpaced += LEETSPEAK_MAP[ch] ?? ch;
  }
  const enTokens = leetSpaced.split(/[^a-z0-9]+/).filter(Boolean);
  const enCompact = leetSpaced.replace(/[^a-z0-9]/g, '');

  for (const term of ENGLISH_SUBSTRING_TERMS) {
    if (term !== 'admin' && term !== 'moderator' && term !== 'cyberscoutstaff' && enCompact.includes(term)) {
      return true;
    }
  }

  for (const term of ENGLISH_BOUNDARY_TERMS) {
    if (enTokens.includes(term)) {
      return true;
    }
  }

  return false;
}

export interface UsernameValidationResult {
  valid: boolean;
  reason?: 'contains_at' | 'invalid_format' | 'contains_phone_digits' | 'profanity_blocked';
}

/**
 * Bypass-resistant server-side username validator enforcing Zero-PII & child safety.
 */
export function validateSafeUsername(rawUsername: string): UsernameValidationResult {
  const normalized = rawUsername.normalize('NFKC').trim();

  if (normalized.includes('@')) {
    return { valid: false, reason: 'contains_at' };
  }

  if (!USERNAME_ALLOWLIST_REGEX.test(normalized)) {
    return { valid: false, reason: 'invalid_format' };
  }

  // Strip separators ('_' and '-') before checking consecutive digits to block 090-512-3456 bypasses.
  const withoutSeparators = normalized.replace(/[_-]/g, '');
  if (CONSECUTIVE_DIGITS_REGEX.test(withoutSeparators)) {
    return { valid: false, reason: 'contains_phone_digits' };
  }

  if (containsBlockedSafetyTerm(normalized)) {
    return { valid: false, reason: 'profanity_blocked' };
  }

  return { valid: true };
}
