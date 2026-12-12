import { expect, test } from '@playwright/test';
import {
  cleanupSyntheticTestData,
  completeTestTurnstile,
  uniqueSuffix,
} from './helpers/teardown';

const createdUsernames: string[] = [];

test.describe('Auth Security & Zero-PII Validation (M1-E2E-01..03)', () => {
  test.afterAll(async () => {
    await cleanupSyntheticTestData(createdUsernames);
  });

  test('rejects phone digits, separator bypasses, emails, profanity, and extra PII fields', async ({
    request,
  }) => {
    const badHandles = [
      '0905123456',     // 10 consecutive digits
      '090-512-3456',   // separator bypass
      '090_512_3456',   // underscore separator bypass
      'kid@gmail.com',  // @ symbol / email
      'fuckboy99',      // EN profanity
      'b1tch_kid',      // leetspeak profanity
      'dmm_scout',      // VI profanity
    ];

    for (let i = 0; i < badHandles.length; i += 1) {
      const username = badHandles[i]!;
      const res = await request.post('/api/auth/register', {
        headers: {
          'x-forwarded-for': `198.51.100.${i + 10}`,
        },
        data: {
          username,
          password: 'SafePassword!2026',
          turnstileToken: 'test-turnstile-pass',
        },
      });
      expect(res.status(), `Expected 400 rejection for username "${username}"`).toBe(400);
    }

    // Strict Zod rejection of extra PII fields
    const piiPayloadRes = await request.post('/api/auth/register', {
      headers: {
        'x-forwarded-for': '198.51.100.99',
      },
      data: {
        username: `CleanKid_${uniqueSuffix()}`,
        password: 'SafePassword!2026',
        turnstileToken: 'test-turnstile-pass',
        email: 'kid@example.com',
        phone: '0905123456',
        realName: 'Nguyen Van A',
      },
    });
    expect(piiPayloadRes.status()).toBe(400);
  });

  test('registers valid Zero-PII handle via UI and issues HttpOnly + SameSite=Strict + Secure cookie', async ({
    page,
  }) => {
    const username = `ScoutKid_${uniqueSuffix()}`;
    createdUsernames.push(username);

    await page.goto('/register');

    // Confirm zero email/phone inputs exist on registration UI
    await expect(page.locator('input[type="email"], input[type="tel"]')).toHaveCount(0);

    await page.locator('#register-username').fill(username);
    await page.locator('#register-password').fill('SafePassword!2026');
    await completeTestTurnstile(page);

    const [registerResponse] = await Promise.all([
      page.waitForResponse((res) => res.url().includes('/api/auth/register') && res.request().method() === 'POST'),
      page.getByTestId('register-submit-btn').click(),
    ]);

    expect(registerResponse.status()).toBe(201);
    const setCookieHeader = registerResponse.headers()['set-cookie'] ?? '';
    expect(setCookieHeader).toContain('HttpOnly');
    expect(setCookieHeader).toContain('SameSite=Strict');
    expect(setCookieHeader).toContain('Secure');

    await expect(page).toHaveURL(/\/lobby/);

    const meRes = await page.request.get('/api/auth/me');
    expect(meRes.status()).toBe(200);
    const meJson = (await meRes.json()) as Record<string, unknown>;
    expect(Object.keys(meJson).sort()).toEqual(['badges', 'userId', 'username']);
    expect(meJson.username).toBe(username);
  });
});
