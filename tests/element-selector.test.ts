// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import {
	createElementSelector,
	reacquireElement,
	DEEP_SELECTOR_SEPARATOR,
	frameSelector
} from '../src/lib/utils/element-selector.js';

afterEach(() => {
	document.body.innerHTML = '';
});

describe('createElementSelector / reacquireElement (light DOM)', () => {
	it('uses a unique id, then a stable attribute, then a structural path', () => {
		document.body.innerHTML =
			'<div id="a"></div><button data-testid="go"></button><ul><li></li><li class="x"></li></ul>';
		const id = document.getElementById('a')!;
		const btn = document.querySelector('button')!;
		const li = document.querySelector('li.x')!;
		expect(createElementSelector(id)).toBe('#a');
		expect(createElementSelector(btn)).toBe('button[data-testid="go"]');
		const structural = createElementSelector(li);
		expect(structural).not.toContain(DEEP_SELECTOR_SEPARATOR);
		expect(reacquireElement(structural)).toBe(li);
	});

	it('returns null for an empty, unmatched or invalid selector', () => {
		expect(reacquireElement('')).toBeNull();
		expect(reacquireElement('#nope')).toBeNull();
		expect(reacquireElement('[[')).toBeNull();
	});
});

describe('selectors across shadow roots and iframes', () => {
	it('chains the shadow host and the element inside it with " >>> "', () => {
		document.body.innerHTML = '<sg-demo data-testid="host"></sg-demo>';
		const host = document.querySelector('sg-demo')!;
		const root = host.attachShadow({ mode: 'open' });
		root.innerHTML = '<div><span></span><button aria-label="Save"></button></div>';
		const button = root.querySelector('button')!;
		const span = root.querySelector('span')!;

		const sel = createElementSelector(button);
		expect(sel).toBe('sg-demo[data-testid="host"] >>> button[aria-label="Save"]');
		expect(reacquireElement(sel)).toBe(button);

		const structural = createElementSelector(span);
		expect(structural.startsWith('sg-demo[data-testid="host"] >>> ')).toBe(true);
		expect(reacquireElement(structural)).toBe(span);
	});

	it('handles nested shadow roots', () => {
		document.body.innerHTML = '<x-outer id="outer"></x-outer>';
		const outer = document.getElementById('outer')!.attachShadow({ mode: 'open' });
		outer.innerHTML = '<x-inner id="inner"></x-inner>';
		const inner = outer.getElementById('inner')!.attachShadow({ mode: 'open' });
		inner.innerHTML = '<a id="deep"></a>';
		const deep = inner.getElementById('deep')!;
		expect(createElementSelector(deep)).toBe('#outer >>> #inner >>> #deep');
		expect(reacquireElement('#outer >>> #inner >>> #deep')).toBe(deep);
	});

	it('chains a same-origin iframe and an element of its document', () => {
		const frame = document.createElement('iframe');
		frame.setAttribute('data-testid', 'frame');
		document.body.appendChild(frame);
		const doc = frame.contentDocument!;
		doc.body.innerHTML = '<p id="inside"></p>';
		const p = doc.getElementById('inside')!;

		const sel = createElementSelector(p);
		expect(sel).toBe('iframe[data-testid="frame"] >>> #inside');
		// Cross-realm element: still returned (no `instanceof HTMLElement` check).
		expect(reacquireElement(sel)).toBe(p);
		expect(frameSelector(p)).toBe('iframe[data-testid="frame"]');
		expect(frameSelector(document.body)).toBeNull();
	});

	it('returns null when a segment does not lead into a shadow root or frame', () => {
		document.body.innerHTML = '<div id="plain"><b id="b"></b></div>';
		expect(reacquireElement('#plain >>> #b')).toBeNull();
	});
});
