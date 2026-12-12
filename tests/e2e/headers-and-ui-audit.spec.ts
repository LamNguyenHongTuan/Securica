import { expect, test } from '@playwright/test';
import {
  cleanupSyntheticTestData,
  createRoomViaUi,
  registerUserViaUi,
  uniqueSuffix,
} from './helpers/teardown';

const createdUsers: string[] = [];
const createdRooms: string[] = [];

test.describe('CSP Nonce, Security Headers & Anti-Slop UI Audit (M1-E2E-08)', () => {
  test.afterAll(async () => {
    await cleanupSyntheticTestData(createdUsers, createdRooms);
  });

  test('enforces unique per-request CSP nonces, hardware Permissions-Policy, and zero CSP console errors', async ({
    page,
    request,
  }) => {
    const res1 = await request.get('/');
    const res2 = await request.get('/');

    const csp1 = res1.headers()['content-security-policy'] ?? '';
    const csp2 = res2.headers()['content-security-policy'] ?? '';

    const nonce1 = csp1.match(/'nonce-([^']+)'/)?.[1];
    const nonce2 = csp2.match(/'nonce-([^']+)'/)?.[1];

    expect(nonce1).toBeTruthy();
    expect(nonce2).toBeTruthy();
    expect(nonce1).not.toBe(nonce2);

    // script-src MUST NOT allow 'unsafe-inline'
    const scriptSrc1 = csp1.match(/script-src\s+([^;]+)/)?.[1] ?? '';
    expect(scriptSrc1).not.toContain("'unsafe-inline'");
    expect(scriptSrc1).toContain('https://challenges.cloudflare.com');

    // Hardware & framing security headers
    expect(res1.headers()['permissions-policy']).toBe(
      'camera=(), microphone=(), geolocation=(), usb=(), clipboard-read=()'
    );
    expect(res1.headers()['x-frame-options']).toBe('DENY');
    expect(res1.headers()['x-content-type-options']).toBe('nosniff');

    const cspViolations: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error' && /content security policy|csp/i.test(msg.text())) {
        cspViolations.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    const username = `AuditKid_${uniqueSuffix()}`;
    createdUsers.push(username);

    await page.goto('/');
    await registerUserViaUi(page, username);
    const roomCode = await createRoomViaUi(page);
    createdRooms.push(roomCode);

    // Start solo match to render Konva 2D canvas and audit UI ergonomics
    await page.getByTestId('start-match-btn').click();
    await expect(page.locator('[data-testid^="minigame-"]')).toBeVisible({ timeout: 15_000 });

    // Audit >= 48px x 48px bounding boxes on header controls, emotes, and game choices
    const interactiveLocators = page.locator(
      '[data-testid="locale-toggle"], [data-testid="sound-toggle"], [data-testid^="emote-btn-"], [data-testid^="choice-"]'
    );
    const count = await interactiveLocators.count();
    expect(count).toBeGreaterThan(0);

    for (let i = 0; i < count; i += 1) {
      const box = await interactiveLocators.nth(i).boundingBox();
      expect(box).not.toBeNull();
      expect(box!.width).toBeGreaterThanOrEqual(48);
      expect(box!.height).toBeGreaterThanOrEqual(48);
    }

    // Audit dialogue box <= 2 short lines
    const dialogueParagraph = page.locator('[data-testid="mascot-dialogue"] p').first();
    const lineMetrics = await dialogueParagraph.evaluate((el) => {
      const style = window.getComputedStyle(el);
      const lineHeight = parseFloat(style.lineHeight) || 20;
      return { height: el.getBoundingClientRect().height, lineHeight };
    });
    expect(lineMetrics.height / lineMetrics.lineHeight).toBeLessThanOrEqual(2.5);

    expect(cspViolations).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
