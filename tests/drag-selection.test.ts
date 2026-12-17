// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { getElementsInDragRect } from '../src/lib/utils/drag-selection.js';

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

function stubHits(scope: Document | ShadowRoot, hits: () => Element[]): void {
	(scope as unknown as { elementsFromPoint: () => Element[] }).elementsFromPoint = hits;
}

afterEach(() => {
	document.body.innerHTML = '';
	delete (document as unknown as { elementsFromPoint?: unknown }).elementsFromPoint;
});

describe('getElementsInDragRect', () => {
	it('selects elements inside an open shadow root', () => {
		const host = document.createElement('div');
		document.body.appendChild(host);
		const root = host.attachShadow({ mode: 'open' });
		const inner = document.createElement('button');
		root.appendChild(inner);
		stubRect(host, 0, 0, 500, 500);
		stubRect(inner, 10, 10, 50, 50);
		stubHits(document, () => [host, document.body]);
		stubHits(root, () => [inner, host, document.body]);

		const picked = getElementsInDragRect(
			{ x: 0, y: 0, width: 80, height: 80 },
			(el) => el === inner
		);
		expect(picked).toEqual([inner]);
	});

	it('selects elements inside a same-origin iframe using translated boxes', () => {
		const frame = document.createElement('iframe');
		document.body.appendChild(frame);
		stubRect(frame, 200, 100, 400, 300);
		const doc = frame.contentDocument!;
		const btn = doc.createElement('button');
		doc.body.appendChild(btn);
		stubRect(btn, 10, 10, 40, 20); // viewport box: 210,110 40x20
		stubHits(document, () => [frame, document.body]);
		stubHits(doc, () => [btn, doc.body]);

		const isBtn = (el: Element) => el === btn;
		expect(getElementsInDragRect({ x: 205, y: 105, width: 60, height: 40 }, isBtn)).toEqual([btn]);
		// Same drag in the iframe's own (untranslated) coordinates misses it.
		expect(getElementsInDragRect({ x: 0, y: 0, width: 60, height: 40 }, isBtn)).toEqual([]);
	});
});
