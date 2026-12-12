import { PrismaClient } from '@prisma/client';
import { expect, type Page } from '@playwright/test';

const prisma = new PrismaClient();

export function uniqueSuffix(): string {
  return `${Date.now().toString(36).slice(-4)}${Math.floor(Math.random() * 90 + 10)}`;
}

/**
 * Satisfies Cloudflare Turnstile in headless Playwright (supports both live Cloudflare
 * test widget `1x00000000000000000000AA` and offline test fallback button).
 */
export async function completeTestTurnstile(page: Page): Promise<void> {
  const fallbackBtn = page.getByTestId('turnstile-test-verify');
  const submitWaitStart = Date.now();

  while (Date.now() - submitWaitStart < 8000) {
    if (await fallbackBtn.isVisible().catch(() => false)) {
      await fallbackBtn.click();
      return;
    }
    const tokenInput = page.locator('input[name="cf-turnstile-response"]');
    const val = await tokenInput.inputValue().catch(() => '');
    if (val.length > 0) {
      return;
    }
    await page.waitForTimeout(250);
  }
}

export async function registerUserViaUi(
  page: Page,
  username: string,
  password = 'ScoutSafePassword!2026'
): Promise<void> {
  await page.goto('/register');
  await page.locator('#register-username').fill(username);
  await page.locator('#register-password').fill(password);
  await completeTestTurnstile(page);
  await page.getByTestId('register-submit-btn').click();
  await expect(page).toHaveURL(/\/lobby/, { timeout: 15_000 });
}

export async function createRoomViaUi(page: Page): Promise<string> {
  await completeTestTurnstile(page);
  await page.getByTestId('create-room-btn').click();
  await expect(page).toHaveURL(/\/room\/\d{4}/, { timeout: 15_000 });
  const match = page.url().match(/\/room\/(\d{4})/);
  if (!match?.[1]) {
    throw new Error(`Expected 4-digit room code in URL, got ${page.url()}`);
  }
  return match[1];
}

export async function joinRoomViaUi(page: Page, code: string): Promise<void> {
  await page.getByTestId('join-room-code-input').fill(code);
  await page.getByTestId('join-room-btn').click();
  await expect(page).toHaveURL(new RegExp(`/room/${code}`), { timeout: 15_000 });
}

/**
 * Reliable afterAll teardown removing synthetic test users (cascades sessions, memberships,
 * submissions, badges) and rooms created during Playwright E2E runs.
 */
export async function cleanupSyntheticTestData(
  usernames: readonly string[],
  roomCodes: readonly string[] = []
): Promise<void> {
  if (!process.env.DATABASE_URL) {
    return;
  }

  try {
    if (roomCodes.length > 0) {
      await prisma.room.deleteMany({
        where: { code: { in: [...roomCodes] } },
      });
    }
    if (usernames.length > 0) {
      await prisma.user.deleteMany({
        where: { username: { in: [...usernames] } },
      });
    }
  } catch (error) {
    console.warn('Teardown cleanup skipped:', error instanceof Error ? error.message : 'unknown');
  } finally {
    await prisma.$disconnect();
  }
}
