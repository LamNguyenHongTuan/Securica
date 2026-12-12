import 'server-only';

const USERNAME_ALLOWLIST_REGEX = /^[a-zA-Z0-9_-]{3,20}$/;
const CONSECUTIVE_DIGITS_REGEX = /\d{9,11}/;

/**
 * Curated EN + VI profanity, slurs, grooming/PII bait, and unsafe terms.
 * Evaluated after NFKC + diacritic folding + leetspeak + separator stripping.
 */
const BLOCKED_SAFETY_TERMS: readonly string[] = [
  // English profanity & unsafe terms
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
  'sex',
  'rape',
  'kill',
  'suicide',
  // Vietnamese profanity (diacritic-folded)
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
  // Admin / system impersonation
  'admin',
  'moderator',
  'cyberscoutstaff',
];

const LEETSPEAK_MAP: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
};

/**
 * Normalizes text via NFKC, diacritic folding, lowercase, leetspeak mapping,
 * and separator stripping so obfuscated profanity cannot bypass blocklists.
 */
export function normalizeForSafetyCheck(input: string, stripSeparators = true): string {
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

export function containsBlockedSafetyTerm(input: string): boolean {
  const compact = normalizeForSafetyCheck(input, true);
  const spaced = normalizeForSafetyCheck(input, false);

  for (const term of BLOCKED_SAFETY_TERMS) {
    if (term.length <= 3) {
      // Short VI tokens (e.g. 'dm', 'vl', 'ngu') match whole segments or exact username
      const tokens = spaced.split(/[^a-z0-9]+/).filter(Boolean);
      if (tokens.includes(term) || compact === term) {
        return true;
      }
    } else if (compact.includes(term)) {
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
