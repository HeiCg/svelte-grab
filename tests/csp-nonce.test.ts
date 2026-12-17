// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import {
	applyNonce,
	getPageNonce,
	resetCspNonceCache,
	setCspNonce
} from '../src/lib/utils/csp-nonce.js';
import {
	freezeElementAnimations,
	freezeGlobalAnimations
} from '../src/lib/utils/freeze-animations.js';

/** Element carrying a nonce the way browsers expose it: attribute hidden, `.nonce` set. */
function withHiddenNonce<T extends HTMLElement>(el: T, nonce: string): T {
	el.setAttribute('nonce', '');
	Object.defineProperty(el, 'nonce', { value: nonce, configurable: true, writable: true });
	return el;
}

describe('getPageNonce', () => {
	beforeEach(() => {
		document.head.innerHTML = '';
		document.body.innerHTML = '';
		resetCspNonceCache();
	});

	it('returns undefined when the page has no nonce', () => {
		expect(getPageNonce()).toBeUndefined();
	});

	it('reads the hidden .nonce property before the attribute', () => {
		document.head.appendChild(withHiddenNonce(document.createElement('script'), 'from-prop'));
		expect(getPageNonce()).toBe('from-prop');
	});

	it('falls back to the attribute when the property is absent', () => {
		const script = document.createElement('script');
		script.setAttribute('nonce', 'from-attr');
		document.head.appendChild(script);
		expect(getPageNonce()).toBe('from-attr');
	});

	it('prefers meta[property=csp-nonce], then style[nonce], then script[nonce]', () => {
		const script = document.createElement('script');
		script.setAttribute('nonce', 'script-n');
		document.head.appendChild(script);
		const style = document.createElement('style');
		style.setAttribute('nonce', 'style-n');
		document.head.appendChild(style);
		const meta = document.createElement('meta');
		meta.setAttribute('property', 'csp-nonce');
		meta.setAttribute('nonce', 'meta-n');
		document.head.appendChild(meta);

		expect(getPageNonce()).toBe('meta-n');
		resetCspNonceCache();
		meta.remove();
		expect(getPageNonce()).toBe('style-n');
		resetCspNonceCache();
		style.remove();
		expect(getPageNonce()).toBe('script-n');
	});

	it('skips empty nonces and caches the first value found', () => {
		const empty = document.createElement('script');
		empty.setAttribute('nonce', '');
		document.head.appendChild(empty);
		const real = document.createElement('script');
		real.setAttribute('nonce', 'abc');
		document.head.appendChild(real);
		expect(getPageNonce()).toBe('abc');
		real.remove();
		expect(getPageNonce()).toBe('abc');
	});

	it('uses the prop override first; the release restores discovery', () => {
		const script = document.createElement('script');
		script.setAttribute('nonce', 'page');
		document.head.appendChild(script);
		const release = setCspNonce('from-prop');
		expect(getPageNonce()).toBe('from-prop');
		release();
		expect(getPageNonce()).toBe('page');
	});

	it('a stale release does not clear a newer override', () => {
		const releaseA = setCspNonce('a');
		const releaseB = setCspNonce('b');
		releaseA();
		expect(getPageNonce()).toBe('b');
		releaseB();
		expect(getPageNonce()).toBeUndefined();
	});
});

describe('nonce on injected styles', () => {
	beforeEach(() => {
		document.head.innerHTML = '';
		document.body.innerHTML = '';
		resetCspNonceCache();
	});

	it('applyNonce sets .nonce only when a nonce is known', () => {
		const bare = applyNonce(document.createElement('style'));
		expect(bare.nonce || undefined).toBeUndefined();
		const release = setCspNonce('n1');
		expect(applyNonce(document.createElement('style')).nonce).toBe('n1');
		release();
	});

	it('freeze styles carry the page nonce', () => {
		document.head.appendChild(withHiddenNonce(document.createElement('script'), 'xyz'));
		const unfreezeGlobal = freezeGlobalAnimations();
		const el = document.createElement('div');
		document.body.appendChild(el);
		const unfreezeScoped = freezeElementAnimations([el]);
		const styles = [...document.head.querySelectorAll('style[data-svelte-grab-freeze]')];
		expect(styles).toHaveLength(2);
		for (const style of styles) expect((style as HTMLStyleElement).nonce).toBe('xyz');
		unfreezeGlobal();
		unfreezeScoped();
	});
});
