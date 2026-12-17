// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { getMatchingRules } from '../src/lib/utils/css-analyzer.js';

afterEach(() => {
	document.body.innerHTML = '';
	document.head.innerHTML = '';
});

describe('getMatchingRules outside the top document', () => {
	it('reads the stylesheets of an open shadow root (Svelte custom element styles)', () => {
		document.head.innerHTML = '<style>.inner { margin: 1px }</style>';
		const host = document.createElement('div');
		document.body.appendChild(host);
		const root = host.attachShadow({ mode: 'open' });
		root.innerHTML = '<p class="inner"></p>';
		// jsdom builds no sheet for a <style> in a shadow root nor ShadowRoot.styleSheets:
		// hand the root a parsed sheet, as a browser would.
		const scratch = document.createElement('iframe');
		document.body.appendChild(scratch);
		scratch.contentDocument!.head.innerHTML = '<style>.inner { color: red }</style>';
		Object.defineProperty(root, 'styleSheets', {
			value: [scratch.contentDocument!.styleSheets[0]]
		});
		const p = root.querySelector('p')!;
		const rules = getMatchingRules(p);
		// Document styles do not reach into the shadow tree; the shadow root's do.
		expect(rules.map((r) => r.rule.style.getPropertyValue('color'))).toEqual(['red']);
	});

	it('reads the stylesheets of a same-origin iframe (rules from another realm)', () => {
		const frame = document.createElement('iframe');
		document.body.appendChild(frame);
		const doc = frame.contentDocument!;
		doc.head.innerHTML = '<style>.b { color: blue } .c { color: green }</style>';
		doc.body.innerHTML = '<span class="b"></span>';
		const rules = getMatchingRules(doc.querySelector('span') as HTMLElement);
		expect(rules).toHaveLength(1);
		expect(rules[0].rule.selectorText).toBe('.b');
	});
});
