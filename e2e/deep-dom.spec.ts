import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { test, expect, grab, expectClipboardToContain } from './fixtures';

/**
 * Open shadow roots and same-origin iframes (src/lib/utils/deep-dom.ts).
 *
 * The playground's "Shadow DOM and iframe" section has:
 *  - ShadowHost.svelte: an open shadow root with ShadowInner.svelte mounted in
 *    it, plus a plain (meta-less) span;
 *  - an <iframe src="/frame.html">: a second Svelte dev app (FrameApp.svelte)
 *    without its own svelte-grab, in another JS realm.
 *
 * Runtime tools are called in the page like e2e/runtime.spec.ts does (the
 * same entry point the SSE `runtime-command` handler uses).
 */

const COMMANDS_URL =
	'/@fs' + fileURLToPath(new URL('../src/lib/runtime/commands.ts', import.meta.url));

interface Outcome {
	ok: boolean;
	error?: string;
	result?: { text: string; data?: Record<string, unknown> };
}

interface Match {
	ref: string;
	component: string | null;
	source: string | null;
	role: string | null;
	name: string;
	visible: boolean;
	frame?: string;
	box: { x: number; y: number; width: number; height: number };
}

async function callTool(page: Page, tool: string, args: Record<string, unknown>): Promise<Outcome> {
	return page.evaluate(
		async ([url, t, a]) => {
			const mod = await import(/* @vite-ignore */ url as string);
			return mod.dispatchRuntimeCommand(t, a);
		},
		[COMMANDS_URL, tool, args] as const
	);
}

async function find(page: Page, args: Record<string, unknown>): Promise<Match[]> {
	const out = await callTool(page, 'ui_find', args);
	expect(out.ok, out.error).toBe(true);
	return (out.result!.data as { matches: Match[] }).matches;
}

/** The iframe app rendered and its `load` fired (frame listeners attach on load). */
async function frameReady(page: Page): Promise<void> {
	await expect(
		page.frameLocator('[data-testid="fx-frame"]').getByTestId('fx-frame-button')
	).toBeVisible();
	await expect
		.poll(() =>
			page.evaluate(
				() =>
					(document.querySelector('[data-testid="fx-frame"]') as HTMLIFrameElement).contentDocument
						?.readyState
			)
		)
		.toBe('complete');
}

test.describe('Shadow DOM: human tools', () => {
	test('Alt+Click inside an open shadow root grabs the inner component', async ({
		activated: page
	}) => {
		// Playwright CSS pierces open shadow roots.
		await grab(page, '[data-testid="fx-shadow-button"]');
		const clip = await expectClipboardToContain(page, 'ShadowInner.svelte');
		expect(clip).toMatch(/src\/components\/fixtures\/ShadowInner\.svelte:\d+/);
		await expect(
			page.locator('[role="dialog"][aria-label="SvelteGrab component inspector"]')
		).toBeVisible();
	});

	test('a plain node in the shadow root falls back to the Svelte host', async ({
		activated: page
	}) => {
		await grab(page, '[data-testid="fx-shadow-raw"]');
		const clip = await expectClipboardToContain(page, 'ShadowHost.svelte');
		expect(clip).toMatch(/src\/components\/fixtures\/ShadowHost\.svelte:\d+/);
	});
});

test.describe('Shadow DOM: agent runtime', () => {
	test('ui_find and ui_inspect reach a component inside the shadow root', async ({
		activated: page
	}) => {
		const [match] = await find(page, { component: 'ShadowInner' });
		expect(match).toBeTruthy();
		expect(match.source).toMatch(/src\/components\/fixtures\/ShadowInner\.svelte:\d+$/);
		expect(match.visible).toBe(true);
		expect(match.frame).toBeUndefined();
		// The ref is stamped on the element itself; Playwright's CSS pierces the shadow root.
		await expect(page.locator(`[data-sg-ref="${match.ref}"]`)).toHaveAttribute(
			'data-testid',
			'fx-shadow-inner'
		);

		const button = await find(page, { role: 'button', name: 'Shadow clicks' });
		expect(button).toHaveLength(1);
		const inspected = await callTool(page, 'ui_inspect', { ref: button[0].ref });
		expect(inspected.ok, inspected.error).toBe(true);
		expect(inspected.result!.text).toMatch(/ShadowInner\.svelte:\d+/);
	});
});

test.describe('same-origin iframe', () => {
	test('Alt+Click inside the iframe grabs the framed component', async ({ activated: page }) => {
		await frameReady(page);
		await page
			.frameLocator('[data-testid="fx-frame"]')
			.getByTestId('fx-frame-text')
			.click({ modifiers: ['Alt'] });
		const clip = await expectClipboardToContain(page, 'FrameApp.svelte');
		expect(clip).toMatch(/src\/components\/fixtures\/FrameApp\.svelte:\d+/);
		await expect(
			page.locator('[role="dialog"][aria-label="SvelteGrab component inspector"]')
		).toBeVisible();
	});

	test('the hover highlight is placed over the framed element', async ({ activated: page }) => {
		await frameReady(page);
		const target = page.frameLocator('[data-testid="fx-frame"]').getByTestId('fx-frame-button');
		await target.scrollIntoViewIfNeeded();

		await page.keyboard.down('Alt');
		await target.hover();
		const highlight = page.locator('.svelte-grab-highlight:not(.svelte-grab-highlight-selected)');
		await expect(highlight).toBeVisible();
		const box = (await target.boundingBox())!;
		const hb = (await highlight.boundingBox())!;
		await page.keyboard.up('Alt');

		// Translated by the iframe's position and its 4px border (within the outline width).
		expect(Math.abs(hb.x - box.x)).toBeLessThanOrEqual(3);
		expect(Math.abs(hb.y - box.y)).toBeLessThanOrEqual(3);
		expect(Math.abs(hb.width - box.width)).toBeLessThanOrEqual(6);
	});

	test('ui_find and ui_inspect reach the framed app and report its frame', async ({
		activated: page
	}) => {
		await frameReady(page);
		const matches = await find(page, { text: 'Inside the same-origin iframe' });
		expect(matches).toHaveLength(1);
		const [m] = matches;
		expect(m.source).toMatch(/src\/components\/fixtures\/FrameApp\.svelte:\d+$/);
		expect(m.frame).toBe('iframe[data-testid="fx-frame"]');

		// Box in the top viewport: inside the iframe's box.
		const frameBox = (await page.getByTestId('fx-frame').boundingBox())!;
		expect(m.box.x).toBeGreaterThanOrEqual(Math.floor(frameBox.x));
		expect(m.box.y).toBeGreaterThanOrEqual(Math.floor(frameBox.y));

		// The ref is stamped in the frame's document.
		await expect(page.frameLocator(m.frame!).locator(`[data-sg-ref="${m.ref}"]`)).toHaveAttribute(
			'data-testid',
			'fx-frame-text'
		);

		const inspected = await callTool(page, 'ui_inspect', { ref: m.ref });
		expect(inspected.ok, inspected.error).toBe(true);
		expect(inspected.result!.text).toMatch(/FrameApp\.svelte:\d+/);
	});
});
