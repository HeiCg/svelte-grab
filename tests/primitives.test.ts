// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import * as primitives from '../src/lib/primitives.js';
import * as serverPrimitives from '../src/lib/primitives.server.js';
import {
	getElementContext,
	formatElementContext,
	getComponentStack,
	findSvelteOwner,
	freezeAnimations,
	freezePageUpdates,
	isPageUpdatesFrozen,
	openInEditor,
	isSvelteDevMode
} from '../src/lib/primitives.js';
import { VITE_PLUGIN_GLOBAL } from '../src/lib/utils/vite-plugin-info.js';
import type { DevStackEntry, SvelteMeta } from '../src/lib/types.js';

type WithMeta = HTMLElement & { __svelte_meta?: SvelteMeta };

// Paths as strings: under jsdom the global URL is not the one node:fs accepts.
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT_PKG = JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf-8'));

/** App.svelte:10 <Card /> -> Card.svelte:7 {#each} -> <button> at Card.svelte:8. */
function mountCard(): { section: HTMLElement; button: HTMLElement; label: HTMLElement } {
	const card: DevStackEntry = {
		type: 'component',
		file: '/src/App.svelte',
		line: 10,
		column: 2,
		parent: null,
		componentTag: 'Card'
	};
	const each: DevStackEntry = {
		type: 'each',
		file: '/src/lib/Card.svelte',
		line: 7,
		column: 2,
		parent: card
	};
	const section = document.createElement('section');
	const button = document.createElement('button');
	button.setAttribute('data-testid', 'buy');
	(button as WithMeta).__svelte_meta = {
		loc: { file: '/src/lib/Card.svelte', line: 8, column: 4 },
		parent: each
	};
	const label = document.createElement('span');
	label.textContent = 'Buy now';
	button.appendChild(label);
	section.appendChild(button);
	document.body.appendChild(section);
	return { section, button, label };
}

// jsdom has no CSS.escape (element-selector.ts uses it); a minimal stand-in for the test ids used here.
if (!(globalThis as { CSS?: { escape?: unknown } }).CSS?.escape) {
	vi.stubGlobal('CSS', { escape: (value: string) => value.replace(/["\\]/g, '\\$&') });
}

afterEach(() => {
	document.body.innerHTML = '';
	document.head.innerHTML = '';
	delete (window as unknown as Record<string, unknown>)[VITE_PLUGIN_GLOBAL];
});

describe('svelte-grab/primitives', () => {
	it('getElementContext: owner, stack, component, source, selector and html', () => {
		const { button, label } = mountCard();
		const ctx = getElementContext(label);
		expect(ctx.element).toBe(label);
		expect(ctx.owner).toBe(button);
		expect(ctx.componentName).toBe('Card');
		expect(ctx.source).toEqual({ file: '/src/lib/Card.svelte', line: 8, column: 4 });
		expect(ctx.stack.map((e) => `${e.type} ${e.file}:${e.line}`)).toEqual([
			'element /src/lib/Card.svelte:8',
			'each /src/lib/Card.svelte:7',
			'component /src/App.svelte:10'
		]);
		expect(document.querySelector(ctx.selector)).toBe(label);
		expect(ctx.html).toContain('<span');
	});

	it('getElementContext outside any Svelte component', () => {
		const div = document.createElement('div');
		document.body.appendChild(div);
		const ctx = getElementContext(div);
		expect(ctx).toMatchObject({ owner: null, stack: [], componentName: null, source: null });
		expect(formatElementContext(ctx)).toBe('');
	});

	it('formatElementContext reuses the SvelteGrab agent format (context or element)', () => {
		const { button } = mountCard();
		const text = formatElementContext(button);
		expect(text).toBe(formatElementContext(getElementContext(button)));
		expect(text).toContain('Element: <button> "Buy now"');
		expect(text).toContain('Component: <Card>');
		expect(text).toContain('Component Stack:');
		expect(text).toContain('{#each} item 1 of 1 (src/lib/Card.svelte:7)');
		expect(text).toContain('Card (src/App.svelte:10)');
		const withHtml = formatElementContext(button, { includeHtml: true });
		expect(withHtml).toContain('data-testid="buy"');
		expect(withHtml).not.toContain('Element: <button>');
		expect(formatElementContext(button, { shortenPaths: false })).toContain(
			'(/src/lib/Card.svelte:7)'
		);
	});

	it('getComponentStack drops framework-internal paths; findSvelteOwner walks up', () => {
		const { section, button, label } = mountCard();
		(button as WithMeta).__svelte_meta!.parent!.parent = {
			type: 'component',
			file: '/node_modules/svelte/src/internal/client/render.js',
			line: 1,
			column: 0,
			parent: null
		};
		expect(getComponentStack(label).map((e) => e.file)).toEqual([
			'/src/lib/Card.svelte',
			'/src/lib/Card.svelte'
		]);
		expect(findSvelteOwner(label)).toBe(button);
		expect(findSvelteOwner(section)).toBeNull();
		expect(findSvelteOwner(null)).toBeNull();
	});

	it('freezeAnimations (global or scoped) and freezePageUpdates return cleanups', () => {
		const { button } = mountCard();
		const unfreezeAll = freezeAnimations();
		expect(document.querySelector('style[data-svelte-grab-freeze]')).not.toBeNull();
		unfreezeAll();
		expect(document.querySelector('style[data-svelte-grab-freeze]')).toBeNull();

		const unfreezeOne = freezeAnimations([button]);
		expect(button.hasAttribute('data-svelte-grab-frozen')).toBe(true);
		unfreezeOne();
		expect(button.hasAttribute('data-svelte-grab-frozen')).toBe(false);

		const unfreeze = freezePageUpdates({ timeoutMs: 0 });
		expect(isPageUpdatesFrozen()).toBe(true);
		unfreeze();
		expect(isPageUpdatesFrozen()).toBe(false);
	});

	it('openInEditor goes through Vite when the plugin is there (with the column)', async () => {
		(window as unknown as Record<string, unknown>)[VITE_PLUGIN_GLOBAL] = {
			version: '2.1.0',
			root: '/Users/me/app',
			hmrBridge: true,
			importersEndpoint: '/__svelte-grab/importers'
		};
		const fetch = vi.fn(async () => ({ ok: true }));
		const realFetch = globalThis.fetch;
		globalThis.fetch = fetch as unknown as typeof globalThis.fetch;
		try {
			openInEditor('src/lib/Card.svelte', 8, 4);
			expect(fetch).toHaveBeenCalledWith(
				`/__open-in-editor?file=${encodeURIComponent('/Users/me/app/src/lib/Card.svelte:8:4')}`
			);
		} finally {
			globalThis.fetch = realFetch;
		}
	});

	it('openInEditor without the plugin follows the editor deep link', () => {
		const clicks: string[] = [];
		const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
			this: HTMLAnchorElement
		) {
			clicks.push(this.href);
		});
		try {
			openInEditor('/Users/me/app/src/App.svelte', 3, 1, { editor: 'cursor' });
			expect(clicks).toEqual(['cursor://file/Users/me/app/src/App.svelte:3']);
			openInEditor('/Users/me/app/src/App.svelte', 3, 1, { editor: 'none' });
			expect(clicks).toHaveLength(1);
		} finally {
			click.mockRestore();
		}
	});

	it('isSvelteDevMode reads __svelte_meta', () => {
		// Detection is cached per page: the first call decides.
		mountCard();
		(document.body as WithMeta).__svelte_meta = {
			loc: { file: '/src/App.svelte', line: 1, column: 0 },
			parent: null
		};
		expect(isSvelteDevMode()).toBe(true);
	});
});

describe('svelte-grab/primitives: package wiring', () => {
	it('package.json exports ./primitives like "." (svelte, node SSR stub, types)', () => {
		expect(ROOT_PKG.exports['./primitives']).toEqual({
			types: './dist/primitives.d.ts',
			svelte: './dist/primitives.js',
			node: './dist/primitives.server.js',
			default: './dist/primitives.js'
		});
	});

	it('the SSR stub has the same exports and is inert', () => {
		expect(Object.keys(serverPrimitives).sort()).toEqual(Object.keys(primitives).sort());
		expect(serverPrimitives.isSvelteDevMode()).toBe(false);
		expect(serverPrimitives.getComponentStack()).toEqual([]);
		expect(serverPrimitives.findSvelteOwner()).toBeNull();
		expect(serverPrimitives.isPageUpdatesFrozen()).toBe(false);
		expect(() => serverPrimitives.freezeAnimations()()).not.toThrow();
		expect(() => serverPrimitives.freezePageUpdates()()).not.toThrow();
		expect(() => serverPrimitives.openInEditor('/a.svelte', 1)).not.toThrow();
		expect(() => serverPrimitives.getElementContext()).toThrow(/browser/);
		expect(() => serverPrimitives.formatElementContext()).toThrow(/browser/);
	});

	// Runs after `npm run build`; skipped in a fresh checkout without dist/.
	it.skipIf(!existsSync(join(REPO, 'dist/primitives.js')))(
		'the built export map resolves (browser and node entries)',
		async () => {
			for (const target of ['svelte', 'node', 'types'] as const) {
				const file = ROOT_PKG.exports['./primitives'][target];
				expect(existsSync(join(REPO, file)), file).toBe(true);
			}
			const keys = Object.keys(primitives).sort();
			const dist = (file: string) => pathToFileURL(join(REPO, 'dist', file)).href;
			const browser = await import(/* @vite-ignore */ dist('primitives.js'));
			expect(Object.keys(browser).sort()).toEqual(keys);
			// Node resolves the package's own export map (self-reference) with the `node` condition.
			const out = execFileSync(
				process.execPath,
				[
					'--input-type=module',
					'-e',
					"const m = await import('svelte-grab/primitives'); console.log(JSON.stringify({ keys: Object.keys(m).sort(), dev: m.isSvelteDevMode(), resolved: import.meta.resolve('svelte-grab/primitives') }));"
				],
				{ cwd: REPO, encoding: 'utf-8' }
			);
			const result = JSON.parse(out);
			expect(result.keys).toEqual(keys);
			expect(result.dev).toBe(false);
			expect(result.resolved).toMatch(/dist\/primitives\.server\.js$/);
		}
	);
});
