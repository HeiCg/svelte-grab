import type { Page } from '@playwright/test';
import { test, expect, gotoPlayground } from './fixtures';

/**
 * `freezeUpdates` (opt-in): while the grab modifier is held (selection mode),
 * page timers are held back so the UI does not tick under the cursor; they
 * catch up when selection ends. The playground renders a ticking fixture
 * (setInterval + requestAnimationFrame loop) with `?freezeUpdates=1`.
 */
const count = async (page: Page, testid: string) =>
	Number(await page.getByTestId(testid).textContent());

test.describe('freezeUpdates', () => {
	test('holds page intervals and animation frames during selection, then resumes', async ({
		page
	}) => {
		await gotoPlayground(page, '/?freezeUpdates=1');
		await expect.poll(() => count(page, 'fx-freeze-ticks')).toBeGreaterThan(2);
		await expect.poll(() => count(page, 'fx-freeze-frames')).toBeGreaterThan(2);

		await page.keyboard.down('Alt');
		await expect.poll(() => page.evaluate(() => document.body.style.cursor)).toBe('crosshair');
		const ticks = await count(page, 'fx-freeze-ticks');
		const frames = await count(page, 'fx-freeze-frames');
		await page.waitForTimeout(600);
		expect(await count(page, 'fx-freeze-ticks')).toBe(ticks);
		expect(await count(page, 'fx-freeze-frames')).toBe(frames);

		await page.keyboard.up('Alt');
		await expect.poll(() => count(page, 'fx-freeze-ticks')).toBeGreaterThan(ticks + 2);
		await expect.poll(() => count(page, 'fx-freeze-frames')).toBeGreaterThan(frames + 2);
	});

	test('the inspector itself keeps working while frozen (hover highlight, grab)', async ({
		page
	}) => {
		await gotoPlayground(page, '/?freezeUpdates=1');
		await page.keyboard.down('Alt');
		await page.getByTestId('demo-button').hover();
		// The hover tooltip is drawn from a requestAnimationFrame: svelte-grab's own frames run.
		await expect(page.locator('.svelte-grab-tooltip')).toBeVisible();
		await page.getByTestId('demo-button').click({ modifiers: ['Alt'] });
		await page.keyboard.up('Alt');
		await expect(
			page.locator('[role="dialog"][aria-label="SvelteGrab component inspector"]')
		).toBeVisible();
	});
});
