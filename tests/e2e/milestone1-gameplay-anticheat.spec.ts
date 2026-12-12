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

const SAFE_CHOICES_BY_MINIGAME: Record<string, string> = {
  'password-forge': 'pf_opt_4',
  'chat-detective': 'cd_block_report',
  'privacy-backpack': 'pb_private_backpack',
  'phishing-bridge': 'phb_bridge_2',
  'truth-lens': 'tl_fake_trick',
  'cyber-boss-rush': 'cbr_shield_url_check',
};

test.describe('Gameplay Sync, VI/EN Switcher & Anti-Cheat (M1-E2E-07)', () => {
  test.afterAll(async () => {
    await cleanupSyntheticTestData(createdUsers, createdRooms);
  });

  test('syncs active minigame rounds across 4 clients, toggles VI/EN without reload, blocks score tampering, and awards badges', async ({
    browser,
  }) => {
    const contexts: BrowserContext[] = [];
    const pages: Page[] = [];

    try {
      for (let i = 0; i < 4; i += 1) {
        const ctx = await browser.newContext();
        contexts.push(ctx);
        pages.push(await ctx.newPage());
      }

      const usernames = Array.from({ length: 4 }, (_, idx) => `Gamer${idx + 1}_${uniqueSuffix()}`);
      createdUsers.push(...usernames);

      for (let i = 0; i < 4; i += 1) {
        await registerUserViaUi(pages[i]!, usernames[i]!);
      }

      const roomCode = await createRoomViaUi(pages[0]!);
      createdRooms.push(roomCode);

      for (let i = 1; i < 4; i += 1) {
        await joinRoomViaUi(pages[i]!, roomCode);
      }

      await pages[0]!.evaluate(() => {
        (window as unknown as Record<string, boolean>).__cyberscoutNoReloadMarker = true;
      });

      const [startResponse] = await Promise.all([
        pages[0]!.waitForResponse((res) => res.url().includes('/api/matches/start')),
        pages[0]!.getByTestId('start-match-btn').click(),
      ]);

      expect(startResponse.status()).toBe(200);
      const startData = (await startResponse.json()) as {
        matchId: string;
        totalRounds: number;
        round: { minigameId: string };
      };
      expect(startData.totalRounds).toBe(4);

      // Toggle VI -> EN mid-session and confirm zero reload + immediate UI text update
      await pages[0]!.getByTestId('locale-toggle').click();
      await expect(pages[0]!.getByTestId('locale-toggle')).toContainText('en', { ignoreCase: true });
      const markerPreserved = await pages[0]!.evaluate(
        () => (window as unknown as Record<string, boolean>).__cyberscoutNoReloadMarker === true
      );
      expect(markerPreserved).toBe(true);

      // Anti-cheat: tampered submission injecting `score: 9999` MUST return 400 Bad Request
      const tamperRes = await pages[0]!.request.post(`/api/matches/${startData.matchId}/submit`, {
        data: {
          matchId: startData.matchId,
          roundIndex: 0,
          minigameId: startData.round.minigameId,
          choice_id: SAFE_CHOICES_BY_MINIGAME[startData.round.minigameId] ?? 'pf_opt_4',
          timingMetadata: { clientElapsedMs: 1200 },
          score: 9999,
        },
      });
      expect(tamperRes.status()).toBe(400);

      const playedMinigames = new Set<string>();
      for (let roundIdx = 0; roundIdx < startData.totalRounds; roundIdx += 1) {
        const activeStage = pages[0]!.locator('[data-testid^="minigame-"]');
        await expect(activeStage).toBeVisible({ timeout: 15_000 });
        const stageTestId = await activeStage.getAttribute('data-testid');
        const minigameId = stageTestId?.replace('minigame-', '') ?? '';
        playedMinigames.add(minigameId);

        const safeChoiceId = SAFE_CHOICES_BY_MINIGAME[minigameId];
        expect(safeChoiceId).toBeTruthy();

        for (let p = 0; p < 4; p += 1) {
          await expect(pages[p]!.getByTestId(`minigame-${minigameId}`)).toBeVisible({ timeout: 15_000 });
          await pages[p]!.getByTestId(`choice-${safeChoiceId}`).click();
          if (p === 0) {
            await expect(pages[0]!.getByTestId('round-feedback')).toBeVisible({ timeout: 10_000 });
          }
        }
      }

      expect(playedMinigames.size).toBe(startData.totalRounds);
      await expect(pages[0]!.getByTestId('results-screen')).toBeVisible({ timeout: 15_000 });

      const meRes = await pages[0]!.request.get('/api/auth/me');
      const meData = (await meRes.json()) as { badges: string[] };
      expect(meData.badges).toContain('first-match');
    } finally {
      await Promise.all(contexts.map((ctx) => ctx.close()));
    }
  });
});
