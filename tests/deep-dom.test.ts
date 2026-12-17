// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import {
	composedChildren,
	deepElementsFromPoint,
	deepQuerySelector,
	deepQuerySelectorAll,
	frameOffset,
	getEventTarget,
	isElement,
	isHTMLElement,
	listenInFrames,
	parentAcrossShadow,
	sameOriginFrameDocument,
	toViewportPoint,
	viewportRect
} from '../src/lib/utils/deep-dom.js';

type HitScope = Document | ShadowRoot;

/** jsdom has no hit testing: stub `elementsFromPoint` on a document or shadow root. */
function stubHits(scope: HitScope, hits: (x: number, y: number) => Element[]): void {
	(
		scope as unknown as { elementsFromPoint: (x: number, y: number) => Element[] }
	).elementsFromPoint = hits;
}

function stubRect(el: Element, left: number, top: number, width: number, height: number): void {
	el.getBoundingClientRect = () =>
		({
			left,
			top,
			width,
			height,
			right: left + width,
			bottom: top + height,
			x: left,
			y: top,
			toJSON: () => ({})
		}) as DOMRect;
}

/** A same-origin iframe attached to the document, with its about:blank document ready. */
function addFrame(parent: ParentNode & Node = document.body): HTMLIFrameElement {
	const frame = document.createElement('iframe');
	(parent as Element).appendChild(frame);
	return frame;
}

afterEach(() => {
	document.body.innerHTML = '';
	delete (document as unknown as { elementsFromPoint?: unknown }).elementsFromPoint;
	vi.restoreAllMocks();
});

describe('isElement / isHTMLElement', () => {
	it('recognises elements from another realm (an iframe) by nodeType and namespace', () => {
		const frame = addFrame();
		const inner = frame.contentDocument!.createElement('button');
		expect(inner instanceof HTMLElement).toBe(false); // the realm problem
		expect(isElement(inner)).toBe(true);
		expect(isHTMLElement(inner)).toBe(true);
		const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
		expect(isElement(svg)).toBe(true);
		expect(isHTMLElement(svg)).toBe(false);
		expect(isElement(document.createTextNode('x'))).toBe(false);
		expect(isElement(null)).toBe(false);
	});
});

describe('getEventTarget', () => {
	it('returns the innermost element of composedPath(), not the retargeted shadow host', () => {
		const host = document.createElement('div');
		document.body.appendChild(host);
		const root = host.attachShadow({ mode: 'open' });
		const button = document.createElement('button');
		root.appendChild(button);

		let seen: { target: EventTarget | null; resolved: Element | null } | null = null;
		const listener = (e: Event) => (seen = { target: e.target, resolved: getEventTarget(e) });
		document.addEventListener('click', listener);
		button.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
		document.removeEventListener('click', listener);

		expect(seen!.target).toBe(host);
		expect(seen!.resolved).toBe(button);
	});

	it('falls back to event.target when composedPath is empty (after dispatch)', () => {
		const div = document.createElement('div');
		document.body.appendChild(div);
		let event: Event | null = null;
		div.addEventListener('click', (e) => (event = e));
		div.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		expect(event!.composedPath()).toEqual([]);
		expect(getEventTarget(event!)).toBe(div);
	});
});

describe('parentAcrossShadow', () => {
	it('crosses a shadow root to its host and stops at the document', () => {
		const host = document.createElement('section');
		document.body.appendChild(host);
		const root = host.attachShadow({ mode: 'open' });
		const span = document.createElement('span');
		root.appendChild(span);
		expect(span.parentElement).toBeNull();
		expect(parentAcrossShadow(span)).toBe(host);
		expect(parentAcrossShadow(host)).toBe(document.body);
		expect(parentAcrossShadow(document.documentElement)).toBeNull();
	});
});

describe('sameOriginFrameDocument', () => {
	it('returns the document of a same-origin iframe', () => {
		const frame = addFrame();
		expect(sameOriginFrameDocument(frame)).toBe(frame.contentDocument);
		expect(sameOriginFrameDocument(document.body)).toBeNull();
	});

	it('tolerates cross-origin access throwing and returns null', () => {
		const frame = addFrame();
		Object.defineProperty(frame, 'contentDocument', {
			get() {
				throw new DOMException('Blocked a frame with origin', 'SecurityError');
			}
		});
		expect(sameOriginFrameDocument(frame)).toBeNull();
	});
});

describe('frameOffset / viewportRect / toViewportPoint', () => {
	it('translates by the iframe client rect plus its border and padding', () => {
		const frame = addFrame();
		frame.style.border = '3px solid black';
		frame.style.padding = '2px';
		stubRect(frame, 100, 50, 300, 200);
		Object.defineProperty(frame, 'clientLeft', { value: 3 });
		Object.defineProperty(frame, 'clientTop', { value: 3 });
		const doc = frame.contentDocument!;
		const btn = doc.createElement('button');
		doc.body.appendChild(btn);
		stubRect(btn, 10, 20, 40, 30);

		expect(frameOffset(doc.defaultView!)).toEqual({ x: 105, y: 55 });
		const r = viewportRect(btn);
		expect([r.left, r.top, r.width, r.height, r.right, r.bottom]).toEqual([
			115, 75, 40, 30, 155, 105
		]);
		expect(toViewportPoint(doc.defaultView!, 1, 2)).toEqual({ x: 106, y: 57 });
	});

	it('is the identity for elements of the top document', () => {
		const div = document.createElement('div');
		document.body.appendChild(div);
		stubRect(div, 7, 8, 9, 10);
		expect(frameOffset(window)).toEqual({ x: 0, y: 0 });
		expect(viewportRect(div).left).toBe(7);
	});

	it('stops at a frame whose frameElement access throws (cross-origin parent)', () => {
		const frame = addFrame();
		const win = frame.contentWindow!;
		Object.defineProperty(win, 'frameElement', {
			get() {
				throw new DOMException('cross-origin', 'SecurityError');
			}
		});
		expect(frameOffset(win)).toEqual({ x: 0, y: 0 });
	});
});

describe('deepElementsFromPoint', () => {
	it('descends into open shadow roots, inner elements first', () => {
		const host = document.createElement('div');
		document.body.appendChild(host);
		const root = host.attachShadow({ mode: 'open' });
		const inner = document.createElement('button');
		root.appendChild(inner);
		stubHits(document, () => [host, document.body, document.documentElement]);
		stubHits(root, () => [inner, host, document.body, document.documentElement]);

		expect(deepElementsFromPoint(5, 5)).toEqual([
			inner,
			host,
			document.body,
			document.documentElement
		]);
	});

	it('descends into same-origin iframes with translated coordinates', () => {
		const frame = addFrame();
		stubRect(frame, 100, 40, 300, 200);
		const doc = frame.contentDocument!;
		const btn = doc.createElement('button');
		doc.body.appendChild(btn);
		const innerCalls: [number, number][] = [];
		stubHits(doc, (x, y) => {
			innerCalls.push([x, y]);
			return [btn, doc.body];
		});
		stubHits(document, () => [frame, document.body]);

		const hits = deepElementsFromPoint(150, 70);
		expect(innerCalls).toEqual([[50, 30]]);
		expect(hits).toEqual([btn, doc.body, frame, document.body]);
	});

	it('skips iframes whose document cannot be read (cross-origin)', () => {
		const frame = addFrame();
		Object.defineProperty(frame, 'contentDocument', {
			get() {
				throw new DOMException('cross-origin', 'SecurityError');
			}
		});
		stubHits(document, () => [frame, document.body]);
		expect(deepElementsFromPoint(1, 1)).toEqual([frame, document.body]);
	});

	it('returns an empty list when hit testing is unavailable', () => {
		expect(deepElementsFromPoint(1, 1)).toEqual([]);
	});
});

describe('deepQuerySelectorAll / deepQuerySelector', () => {
	it('finds matches inside open shadow roots (nested) and same-origin iframes', () => {
		document.body.innerHTML = '<p class="hit" id="top"></p><div id="host"></div>';
		const host = document.getElementById('host')!;
		const root = host.attachShadow({ mode: 'open' });
		root.innerHTML = '<p class="hit" id="in-shadow"></p><span id="nested-host"></span>';
		const nested = root.getElementById('nested-host')!.attachShadow({ mode: 'open' });
		nested.innerHTML = '<p class="hit" id="in-nested"></p>';
		const frame = addFrame();
		frame.contentDocument!.body.innerHTML = '<p class="hit" id="in-frame"></p>';

		const ids = deepQuerySelectorAll('.hit').map((el) => el.id);
		expect(ids.sort()).toEqual(['in-frame', 'in-nested', 'in-shadow', 'top']);
		expect(
			deepQuerySelectorAll('.hit', document, { frames: false }).map((e) => e.id)
		).not.toContain('in-frame');
		expect(deepQuerySelector('#in-nested')?.id).toBe('in-nested');
		expect(deepQuerySelector('#missing')).toBeNull();
	});

	it('throws on an invalid selector (callers report it)', () => {
		expect(() => deepQuerySelectorAll('[[')).toThrow();
	});
});

describe('composedChildren', () => {
	it('lists shadow children, then light children, then the body of a same-origin iframe', () => {
		const host = document.createElement('div');
		host.innerHTML = '<i id="light"></i>';
		document.body.appendChild(host);
		host.attachShadow({ mode: 'open' }).innerHTML = '<b id="shadow"></b>';
		expect(composedChildren(host).map((e) => e.id)).toEqual(['shadow', 'light']);

		const frame = addFrame();
		frame.contentDocument!.body.innerHTML = '<u id="framed"></u>';
		expect(composedChildren(frame).map((e) => e.id)).toEqual(['framed']);
		expect(composedChildren(frame, { frames: false })).toEqual([]);
	});
});

describe('listenInFrames', () => {
	it('attaches to existing and later-added same-origin iframes and cleans up', async () => {
		const first = addFrame();
		const calls: string[] = [];
		const stop = listenInFrames(document, [
			{ type: 'click', listener: (e) => calls.push((e.target as Element).id), capture: true }
		]);

		const a = first.contentDocument!.createElement('button');
		a.id = 'a';
		first.contentDocument!.body.appendChild(a);
		a.click();

		const second = addFrame();
		await new Promise((r) => setTimeout(r, 0)); // MutationObserver delivery
		const b = second.contentDocument!.createElement('button');
		b.id = 'b';
		second.contentDocument!.body.appendChild(b);
		b.click();

		// The top document itself is not handled by listenInFrames.
		const top = document.createElement('button');
		top.id = 'top';
		document.body.appendChild(top);
		top.click();

		expect(calls).toEqual(['a', 'b']);
		stop();
		a.click();
		b.click();
		expect(calls).toEqual(['a', 'b']);
	});

	it('skips frames whose window runs its own svelte-grab', () => {
		const frame = addFrame();
		const calls: string[] = [];
		const stop = listenInFrames(document, [{ type: 'click', listener: () => calls.push('x') }]);
		(frame.contentWindow as unknown as { __SVELTE_GRAB__: object }).__SVELTE_GRAB__ = {};
		frame.contentDocument!.body.click();
		expect(calls).toEqual([]);
		stop();
	});

	it('re-attaches after the iframe loads a new document', () => {
		const frame = addFrame();
		const calls: string[] = [];
		const stop = listenInFrames(document, [{ type: 'click', listener: () => calls.push('x') }]);
		const oldDoc = frame.contentDocument!;
		const newDoc = document.implementation.createHTMLDocument('next');
		Object.defineProperty(frame, 'contentDocument', { configurable: true, get: () => newDoc });
		frame.dispatchEvent(new Event('load'));
		newDoc.body.click();
		oldDoc.body.click();
		expect(calls).toEqual(['x']);
		stop();
	});
});
