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

test.describe('4-Player Room Capacity, Anti-IDOR & Emote-Only Sync (M1-E2E-04..06)', () => {
  test.afterAll(async () => {
    await cleanupSyntheticTestData(createdUsers, createdRooms);
  });

  test('enforces 4-player cap, blocks non-member Realtime/Emote IDOR, and bans free-text chat', async ({
    browser,
    request,
  }) => {
    const contexts: BrowserContext[] = [];
    const pages: Page[] = [];

    try {
      for (let i = 0; i < 5; i += 1) {
        const ctx = await browser.newContext();
        contexts.push(ctx);
        pages.push(await ctx.newPage());
      }

      const usernames = Array.from({ length: 5 }, (_, idx) => `SquadP${idx + 1}_${uniqueSuffix()}`);
      createdUsers.push(...usernames);

      for (let i = 0; i < 5; i += 1) {
        await registerUserViaUi(pages[i]!, usernames[i]!);
      }

      // Player 1 creates 4-digit room
      const roomCode = await createRoomViaUi(pages[0]!);
      createdRooms.push(roomCode);

      // Players 2, 3, 4 join the room
      for (let i = 1; i <= 3; i += 1) {
        await joinRoomViaUi(pages[i]!, roomCode);
      }

      // Player 5 (5th player) MUST be rejected from full 4-player room
      await pages[4]!.getByTestId('join-room-code-input').fill(roomCode);
      const [join5Res] = await Promise.all([
        pages[4]!.waitForResponse((res) => res.url().includes('/api/rooms/join')),
        pages[4]!.getByTestId('join-room-btn').click(),
      ]);
      expect(join5Res.status()).toBe(409);
      await expect(pages[4]!.getByTestId('lobby-error')).toBeVisible();

      // Anti-IDOR: Unauthenticated caller gets 401 on /api/realtime/auth & emote
      const unauthRt = await request.post('/api/realtime/auth', { data: { roomCode } });
      expect(unauthRt.status()).toBe(401);

      // Anti-IDOR: Player 5 (authenticated but non-member) gets 403 on Realtime & Emote
      const p5Rt = await pages[4]!.request.post('/api/realtime/auth', { data: { roomCode } });
      expect(p5Rt.status()).toBe(403);

      const p5Emote = await pages[4]!.request.post(`/api/rooms/${roomCode}/emote`, {
        data: { emoteId: 'EMOTE_1' },
      });
      expect(p5Emote.status()).toBe(403);

      // Verify ZERO free-text chat inputs or textareas exist in the Room DOM
      await expect(pages[0]!.locator('input[type="text"], textarea')).toHaveCount(0);

      // Verify member Quick Emote API works and rejects free-text payloads
      const freeTextReject = await pages[0]!.request.post(`/api/rooms/${roomCode}/emote`, {
        data: { emoteId: 'EMOTE_1', message: 'my phone is 0905123456' },
      });
      expect(freeTextReject.status()).toBe(400);

      await pages[0]!.getByTestId('emote-btn-EMOTE_1').click();
      await pages[1]!.getByTestId('emote-btn-EMOTE_6').click();

      // Confirm room has all 4 players displayed
      await expect(pages[0]!.getByTestId('player-slot-3')).toContainText(usernames[3]!);
    } finally {
      await Promise.all(contexts.map((ctx) => ctx.close()));
    }
  });
});
