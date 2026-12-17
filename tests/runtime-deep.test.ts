// @vitest-environment jsdom
/**
 * Agent runtime tools on elements inside open shadow roots and same-origin
 * iframes (utils/deep-dom.ts).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { uiFind, type FindMatch } from '../src/lib/runtime/find.js';
import { uiSnapshot, type SnapshotNode } from '../src/lib/runtime/snapshot.js';
import { uiInspect } from '../src/lib/runtime/inspect.js';
import {
	RefRegistry,
	REF_ATTR,
	findByStableKey,
	computeStableKey
} from '../src/lib/runtime/refs.js';
import { allPageElements, getBox } from '../src/lib/runtime/node-info.js';
import { component, h, meta, setBox } from './runtime-helpers.js';

let registry: RefRegistry;

beforeEach(() => {
	document.body.innerHTML = '';
	registry = new RefRegistry();
});

/**
 * <main> (App.svelte:1) holding a shadow host (App.svelte:2) whose open shadow
 * root has a Svelte-mounted <button> (ShadowInner.svelte:4), and a same-origin
 * iframe whose document has a <p> (FrameApp.svelte:3).
 */
function buildDeepFixture() {
	const main = meta(h('main'), '/src/App.svelte', 1, 1, null);
	const host = meta(h('div', { 'data-testid': 'host' }), '/src/App.svelte', 2, 3, null);
	main.append(host);
	document.body.append(main);

	const shadow = host.attachShadow({ mode: 'open' });
	const inst = component('ShadowInner', '/src/ShadowHost.svelte', 9);
	const button = meta(h('button', {}, 'Shadow save'), '/src/ShadowInner.svelte', 4, 1, inst);
	const raw = h('span', { class: 'raw' }, 'raw text');
	shadow.append(button, raw);

	const frame = h('iframe', { 'data-testid': 'frame' }) as HTMLIFrameElement;
	main.append(frame);
	const doc = frame.contentDocument!;
	const p = doc.createElement('p');
	p.textContent = 'Framed paragraph';
	meta(p, '/src/FrameApp.svelte', 3, 1, null);
	doc.body.append(p);

	return { main, host, shadow, button, raw, frame, doc, p };
}

function matches(result: { data?: Record<string, unknown> }): FindMatch[] {
	return (result.data as { matches: FindMatch[] }).matches;
}

describe('allPageElements', () => {
	it('includes shadow-root content (after its host) and same-origin iframe bodies', () => {
		const { host, button, raw, frame, p } = buildDeepFixture();
		const all = allPageElements();
		expect(all.indexOf(button)).toBe(all.indexOf(host) + 1);
		expect(all).toContain(raw);
		expect(all.indexOf(p)).toBeGreaterThan(all.indexOf(frame));
		expect(allPageElements(document, { frames: false })).not.toContain(p);
	});
});

describe('ui_find across shadow roots and iframes', () => {
	it('finds a component rendered inside an open shadow root', () => {
		const { button } = buildDeepFixture();
		const found = matches(uiFind({ component: 'ShadowInner' }, registry));
		expect(found).toHaveLength(1);
		expect(found[0]).toMatchObject({
			source: '/src/ShadowInner.svelte:4',
			component: 'ShadowInner',
			role: 'button',
			name: 'Shadow save'
		});
		expect(button.getAttribute(REF_ATTR)).toBe(found[0].ref);
		expect(found[0].frame).toBeUndefined();
	});

	it('selector queries pierce open shadow roots and same-origin iframes', () => {
		const { raw, p } = buildDeepFixture();
		expect(matches(uiFind({ selector: 'span.raw' }, registry))).toHaveLength(1);
		expect(raw.hasAttribute(REF_ATTR)).toBe(true);
		const framed = matches(uiFind({ selector: 'p' }, registry));
		expect(framed).toHaveLength(1);
		expect(p.getAttribute(REF_ATTR)).toBe(framed[0].ref);
	});

	it('reports the iframe of a match so the agent can scope its locator', () => {
		buildDeepFixture();
		const res = uiFind({ text: 'Framed paragraph' }, registry);
		const found = matches(res);
		expect(found).toHaveLength(1);
		expect(found[0].source).toBe('/src/FrameApp.svelte:3');
		expect(found[0].frame).toBe('iframe[data-testid="frame"]');
		expect(res.text).toContain('frame=iframe[data-testid="frame"]');
	});

	it('anchors the stable key of a meta-less shadow child on the host', () => {
		const { raw } = buildDeepFixture();
		expect(computeStableKey(raw)).toContain('ui:///src/App.svelte:2:3#');
	});
});

describe('refs across shadow roots and iframes', () => {
	it('resolves stable keys and stamped refs of elements inside them', () => {
		const { button, p } = buildDeepFixture();
		const keyButton = computeStableKey(button);
		const keyP = computeStableKey(p);
		expect(findByStableKey(keyButton)).toBe(button);
		expect(findByStableKey(keyP)).toBe(p);

		const ref = registry.refFor(button);
		// A fresh registry (module reloaded) finds the stamped attribute in the shadow root.
		const fresh = new RefRegistry();
		expect(fresh.resolve(ref)?.element).toBe(button);
	});
});

describe('ui_snapshot / ui_inspect / getBox', () => {
	it('page snapshot lists shadow and iframe content', () => {
		const { button, p } = buildDeepFixture();
		const res = uiSnapshot({ scope: 'page' }, registry);
		const nodes = (res.data as { nodes: SnapshotNode[] }).nodes;
		expect(nodes.map((n) => n.file)).toEqual(
			expect.arrayContaining(['/src/ShadowInner.svelte', '/src/FrameApp.svelte'])
		);
		expect(button.hasAttribute(REF_ATTR)).toBe(true);
		expect(p.hasAttribute(REF_ATTR)).toBe(true);
	});

	it('ui_inspect reports the source of an element inside a shadow root', () => {
		const { button } = buildDeepFixture();
		const ref = registry.refFor(button);
		const res = uiInspect({ ref }, { registry });
		expect(res.text).toContain('ShadowInner.svelte:4');
	});

	it('getBox translates iframe boxes to the top viewport', () => {
		const { frame, p } = buildDeepFixture();
		setBox(frame, 100, 200, 300, 150);
		setBox(p, 5, 6, 50, 20);
		expect(getBox(p)).toEqual({ x: 105, y: 206, width: 50, height: 20 });
	});
});
