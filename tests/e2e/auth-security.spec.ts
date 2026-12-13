import { expect, test } from '@playwright/test';
import {
  cleanupSyntheticTestData,
  completeTestTurnstile,
  uniqueSuffix,
} from './helpers/teardown';

const createdUsernames: string[] = [];

test.describe('Auth Security, Turnstile, Username Filter & Brute-Force Lockout (M1-E2E-01..03)', () => {
  test.afterAll(async () => {
    await cleanupSyntheticTestData(createdUsernames);
  });

  test('rejects Turnstile failure (403), PII/profanity usernames (400), allows CyberSkill99, and locks brute-force login (429)', async ({
    request,
  }) => {
    // 1. Turnstile failure MUST return 403
    const turnstileFailRes = await request.post('/api/auth/register', {
      headers: { 'x-forwarded-for': '198.51.100.5' },
      data: {
        username: `ValidTurn_${uniqueSuffix()}`,
        password: 'SafePassword!2026',
        turnstileToken: 'test-turnstile-fail',
      },
    });
    expect(turnstileFailRes.status()).toBe(403);

    // 2. PII & profanity rejection (400)
    const badHandles = [
      '0905123456',
      '090-512-3456',
      '090_512_3456',
      'kid@gmail.com',
      'fuckboy99',
      'b1tch_kid',
      'dmm_scout',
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

    // 3. Strict Zod rejection of extra PII fields
    const piiPayloadRes = await request.post('/api/auth/register', {
      headers: { 'x-forwarded-for': '198.51.100.99' },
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

    // 4. H-01 regression check: CyberSkill_<suffix> (contains 'skill') MUST be accepted (201)
    const skillHandle = `CyberSkill_${uniqueSuffix()}`;
    createdUsernames.push(skillHandle);
    const skillRes = await request.post('/api/auth/register', {
      headers: { 'x-forwarded-for': '198.51.100.120' },
      data: {
        username: skillHandle,
        password: 'SafePassword!2026',
        turnstileToken: 'test-turnstile-pass',
      },
    });
    expect(skillRes.status()).toBe(201);

    // 5. Login brute-force lockout: 5 wrong passwords -> 401, 6th -> 429 LOGIN_LOCKED
    const bruteIp = '198.51.100.150';
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const failLogin = await request.post('/api/auth/login', {
        headers: { 'x-forwarded-for': bruteIp },
        data: {
          username: skillHandle,
          password: 'WrongPassword!123',
        },
      });
      expect(failLogin.status(), `Attempt ${attempt} should return 401`).toBe(401);
    }

    const lockedLogin = await request.post('/api/auth/login', {
      headers: { 'x-forwarded-for': bruteIp },
      data: {
        username: skillHandle,
        password: 'WrongPassword!123',
      },
    });
    expect(lockedLogin.status()).toBe(429);
    const lockedBody = (await lockedLogin.json()) as { error?: string };
    expect(lockedBody.error).toBe('LOGIN_LOCKED');
  });

  test('registers valid Zero-PII handle via UI and issues HttpOnly + SameSite=Strict + Secure cookie', async ({
    page,
  }) => {
    const username = `ScoutKid_${uniqueSuffix()}`;
    createdUsernames.push(username);

    await page.goto('/register');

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
