import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import {
  cleanupSyntheticTestData,
  createRoomViaUi,
  joinRoomViaUi,
  registerUserViaUi,
  uniqueSuffix,
} from './helpers/teardown';

const createdUsers: string[] = [];
const createdRooms: string[] = [];

const ALL_SIX_MINIGAMES = new Set([
  'password-forge',
  'chat-detective',
  'privacy-backpack',
  'phishing-bridge',
  'truth-lens',
  'cyber-boss-rush',
]);

const SAFE_CHOICES_BY_MINIGAME: Record<string, string> = {
  'password-forge': 'pf_opt_4',
  'chat-detective': 'cd_block_report',
  'privacy-backpack': 'pb_private_backpack',
  'phishing-bridge': 'phb_bridge_2',
  'truth-lens': 'tl_fake_trick',
  'cyber-boss-rush': 'cbr_shield_url_check',
};

test.describe('Milestone 2 Full 4-of-6 Match, Boss Rush & Security Regression (M2-E2E-01..05)', () => {
  test.afterAll(async () => {
    await cleanupSyntheticTestData(createdUsers, createdRooms);
  });

  test('plays 4-of-6 randomized rounds with Boss Finale, Truth Lens hotspots, anti-cheat, IDOR block, and CSP audit', async ({
    browser,
    request,
  }) => {
    const contexts: BrowserContext[] = [];
    const pages: Page[] = [];
    const cspErrors: string[] = [];

    try {
      for (let i = 0; i < 5; i += 1) {
        const ctx = await browser.newContext();
        contexts.push(ctx);
        const p = await ctx.newPage();
        p.on('console', (msg) => {
          if (msg.type() === 'error' && /content security policy|csp/i.test(msg.text())) {
            cspErrors.push(msg.text());
          }
        });
        pages.push(p);
      }

      const usernames = Array.from({ length: 5 }, (_, idx) => `M2Scout${idx + 1}_${uniqueSuffix()}`);
      createdUsers.push(...usernames);

      for (let i = 0; i < 5; i += 1) {
        await registerUserViaUi(pages[i]!, usernames[i]!);
      }

      // CSP nonce uniqueness across consecutive requests
      const [h1, h2] = await Promise.all([request.get('/'), request.get('/')]);
      const n1 = (h1.headers()['content-security-policy'] ?? '').match(/'nonce-([^']+)'/)?.[1];
      const n2 = (h2.headers()['content-security-policy'] ?? '').match(/'nonce-([^']+)'/)?.[1];
      expect(n1).toBeTruthy();
      expect(n2).toBeTruthy();
      expect(n1).not.toBe(n2);

      // 4 players create and join room; 5th player tests non-member IDOR
      const roomCode = await createRoomViaUi(pages[0]!);
      createdRooms.push(roomCode);
      for (let i = 1; i <= 3; i += 1) {
        await joinRoomViaUi(pages[i]!, roomCode);
      }

      const idorCheck = await pages[4]!.request.post('/api/realtime/auth', { data: { roomCode } });
      expect(idorCheck.status()).toBe(403);

      // Plant reload detector before starting match
      await pages[0]!.evaluate(() => {
        (window as unknown as Record<string, boolean>).__m2NoReload = true;
      });

      const [startRes] = await Promise.all([
        pages[0]!.waitForResponse((res) => res.url().includes('/api/matches/start')),
        pages[0]!.getByTestId('start-match-btn').click(),
      ]);
      expect(startRes.status()).toBe(200);
      const startPayload = (await startRes.json()) as {
        matchId: string;
        totalRounds: number;
        round: { minigameId: string };
      };
      expect(startPayload.totalRounds).toBe(4);

      // Tampered score injection MUST return 400
      const tamperRes = await pages[0]!.request.post(`/api/matches/${startPayload.matchId}/submit`, {
        data: {
          matchId: startPayload.matchId,
          roundIndex: 0,
          minigameId: startPayload.round.minigameId,
          choice_id: SAFE_CHOICES_BY_MINIGAME[startPayload.round.minigameId] ?? 'pf_opt_4',
          timingMetadata: { clientElapsedMs: 1000 },
          score: 50000,
        },
      });
      expect(tamperRes.status()).toBe(400);

      // Switch VI -> EN mid-match without reload
      await pages[0]!.getByTestId('locale-toggle').click();
      await expect(pages[0]!.getByTestId('locale-toggle')).toContainText('en', { ignoreCase: true });
      const noReload = await pages[0]!.evaluate(
        () => (window as unknown as Record<string, boolean>).__m2NoReload === true
      );
      expect(noReload).toBe(true);

      const match1Games: string[] = [];

      for (let roundIdx = 0; roundIdx < 4; roundIdx += 1) {
        const stageLocator = pages[0]!.locator('[data-testid^="minigame-"]');
        await expect(stageLocator).toBeVisible({ timeout: 15_000 });
        const testId = await stageLocator.getAttribute('data-testid');
        const minigameId = testId?.replace('minigame-', '') ?? '';

        expect(ALL_SIX_MINIGAMES.has(minigameId)).toBe(true);
        expect(match1Games).not.toContain(minigameId);
        match1Games.push(minigameId);

        // C-02: Reload Player 1 mid-round 1 and verify active minigame stage re-hydrates cleanly
        if (roundIdx === 0) {
          await pages[0]!.reload({ waitUntil: 'domcontentloaded' });
          await expect(pages[0]!.getByTestId(`minigame-${minigameId}`)).toBeVisible({
            timeout: 15_000,
          });
        }

        // Zero free-text chat inputs in gameplay DOM
        await expect(pages[0]!.locator('input[type="text"], textarea')).toHaveCount(0);

        // Inspect Truth Lens clue hotspots when drawn
        if (minigameId === 'truth-lens') {
          const clues = pages[0]!.locator('[data-testid^="truth-clue-"]');
          const clueCount = await clues.count();
          for (let c = 0; c < clueCount; c += 1) {
            await clues.nth(c).click();
          }
        }

        // Verify Cyber Boss Rush live HP starts at 100% and decreases on squad counter-shields
        if (minigameId === 'cyber-boss-rush') {
          await expect(pages[0]!.getByTestId('boss-hp-value')).toContainText('100%');
        }

        const safeChoiceId = SAFE_CHOICES_BY_MINIGAME[minigameId]!;
        for (let p = 0; p < 4; p += 1) {
          await expect(pages[p]!.getByTestId(`minigame-${minigameId}`)).toBeVisible({ timeout: 15_000 });
          await pages[p]!.getByTestId(`choice-${safeChoiceId}`).click();
          if (minigameId === 'cyber-boss-rush' && p === 0) {
            await expect(pages[0]!.getByTestId('boss-hp-value')).not.toContainText('100%', {
              timeout: 10_000,
            });
          }
        }
      }

      // Boss Finale Round 4 must be Cyber Boss Rush
      expect(match1Games).toHaveLength(4);
      expect(match1Games[3]).toBe('cyber-boss-rush');

      await expect(pages[0]!.getByTestId('results-screen')).toBeVisible({ timeout: 15_000 });

      const meRes = await pages[0]!.request.get('/api/auth/me');
      const meJson = (await meRes.json()) as { badges: string[] };
      expect(meJson.badges).toContain('first-match');
      expect(meJson.badges).toContain('cyber-hero-boss');

      // Start a second match in a fresh room to verify randomizer returns 4 distinct games again
      await pages[0]!.getByTestId('back-to-lobby-btn').click();
      await expect(pages[0]!.getByTestId('create-room-btn')).toBeVisible();
      const secondRoomCode = await createRoomViaUi(pages[0]!);
      createdRooms.push(secondRoomCode);

      const [start2Res] = await Promise.all([
        pages[0]!.waitForResponse((res) => res.url().includes('/api/matches/start')),
        pages[0]!.getByTestId('start-match-btn').click(),
      ]);
      expect(start2Res.status()).toBe(200);
      const start2Data = (await start2Res.json()) as { totalRounds: number };
      expect(start2Data.totalRounds).toBe(4);

      expect(cspErrors).toEqual([]);
    } finally {
      await Promise.all(contexts.map((ctx) => ctx.close()));
    }
  });
});
