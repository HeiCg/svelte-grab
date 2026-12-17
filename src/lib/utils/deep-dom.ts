/**
 * DOM helpers that reach past the top document's light DOM: into open shadow
 * roots (e.g. Svelte custom elements) and same-origin iframes.
 *
 * - Closed shadow roots and cross-origin iframes are never reachable: their
 *   internals are hidden by the browser. Every cross-document access is
 *   guarded, so a cross-origin frame is simply skipped.
 * - Elements from an iframe belong to another JS realm, so `instanceof
 *   HTMLElement` is false for them: use {@link isElement} / {@link isHTMLElement}.
 * - Coordinates: `getBoundingClientRect()` / `clientX` inside an iframe are
 *   relative to the iframe's viewport. {@link viewportRect} and
 *   {@link toViewportPoint} translate them to the top window's viewport.
 *
 * Svelte metadata is not read here (that is `component-stack.ts`'s job).
 */

const HTML_NS = 'http://www.w3.org/1999/xhtml';
/** Guard against pathological nesting (frames in shadow roots in frames...). */
const MAX_DEPTH = 32;

/** Viewport-space rectangle (a plain object, unlike DOMRect). */
export interface RectLike {
	top: number;
	left: number;
	right: number;
	bottom: number;
	width: number;
	height: number;
	x: number;
	y: number;
}

/** A Node that is an Element, from any realm. */
export function isElement(node: unknown): node is Element {
	return !!node && typeof node === 'object' && (node as Node).nodeType === 1;
}

/** An HTML element (not SVG/MathML), from any realm. */
export function isHTMLElement(node: unknown): node is HTMLElement {
	return isElement(node) && node.namespaceURI === HTML_NS;
}

/** A ShadowRoot, from any realm (a document fragment with a host). */
export function isShadowRoot(node: unknown): node is ShadowRoot {
	return (
		!!node &&
		typeof node === 'object' &&
		(node as Node).nodeType === 11 &&
		isElement((node as ShadowRoot).host)
	);
}

/**
 * The element an event really happened on: the first element of
 * `composedPath()` (inside open shadow roots, where `event.target` is
 * retargeted to the host). Falls back to `event.target` when the path is empty
 * (it is, once dispatch has finished).
 */
export function getEventTarget(event: Event): Element | null {
	const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
	for (const node of path) if (isElement(node)) return node;
	return isElement(event.target) ? event.target : null;
}

/** The parent element, crossing from a shadow root to its host. */
export function parentAcrossShadow(node: Node | null | undefined): Element | null {
	const parent = node?.parentNode;
	if (!parent) return null;
	if (isElement(parent)) return parent;
	if (isShadowRoot(parent)) return parent.host;
	return null;
}

/** Whether the element is an `<iframe>` / `<frame>`. */
export function isFrameElement(el: Element): el is HTMLIFrameElement {
	return el.localName === 'iframe' || el.localName === 'frame';
}

/**
 * The document of a same-origin iframe, or `null` (not a frame, cross-origin,
 * not loaded). Never throws.
 */
export function sameOriginFrameDocument(el: Element): Document | null {
	if (!isFrameElement(el)) return null;
	try {
		const doc = el.contentDocument;
		// Touch documentElement: some engines hand out a document whose members throw.
		return doc && doc.documentElement ? doc : null;
	} catch {
		return null;
	}
}

/** The open shadow root of an element, or `null` (none or closed). */
export function openShadowRoot(el: Element): ShadowRoot | null {
	try {
		return el.shadowRoot ?? null;
	} catch {
		return null;
	}
}

function frameElementOf(win: Window): Element | null {
	try {
		return win.frameElement ?? null;
	} catch {
		return null; // cross-origin parent
	}
}

function numberOr0(v: string | undefined | null): number {
	const n = parseFloat(v ?? '');
	return Number.isFinite(n) ? n : 0;
}

/** Offset of a frame element's content box (its document's viewport) in its own viewport. */
function frameContentOffset(frame: Element): { x: number; y: number } {
	const r = frame.getBoundingClientRect();
	let padX = 0;
	let padY = 0;
	try {
		const cs = frame.ownerDocument.defaultView?.getComputedStyle(frame);
		padX = numberOr0(cs?.paddingLeft);
		padY = numberOr0(cs?.paddingTop);
	} catch {
		/* no computed style (detached / exotic environment) */
	}
	const html = frame as HTMLElement;
	return {
		x: r.left + (html.clientLeft || 0) + padX,
		y: r.top + (html.clientTop || 0) + padY
	};
}

/**
 * Offset to add to a point/rect of `win`'s viewport to get `rootWin`'s
 * viewport: the sum of every same-origin frame's content-box position on the
 * way up. `{0,0}` for `rootWin` itself. CSS transforms on iframes are ignored.
 */
export function frameOffset(
	win: Window | null | undefined,
	rootWin: Window = window
): { x: number; y: number } {
	let x = 0;
	let y = 0;
	let current = win ?? null;
	for (let depth = 0; current && current !== rootWin && depth < MAX_DEPTH; depth++) {
		const frame = frameElementOf(current);
		if (!frame) break;
		const o = frameContentOffset(frame);
		x += o.x;
		y += o.y;
		current = frame.ownerDocument.defaultView;
	}
	return { x, y };
}

/** A point in `win`'s viewport, expressed in `rootWin`'s viewport. */
export function toViewportPoint(
	win: Window | null | undefined,
	x: number,
	y: number,
	rootWin: Window = window
): { x: number; y: number } {
	const o = frameOffset(win, rootWin);
	return { x: x + o.x, y: y + o.y };
}

/**
 * The event's pointer position in the top window's viewport (`clientX/Y` of an
 * event fired inside an iframe are relative to the iframe).
 */
export function eventPoint(event: MouseEvent, rootWin: Window = window): { x: number; y: number } {
	const target = getEventTarget(event);
	const win = target?.ownerDocument?.defaultView ?? null;
	return toViewportPoint(win, event.clientX, event.clientY, rootWin);
}

/** `getBoundingClientRect()` translated to the top window's viewport. */
export function viewportRect(el: Element, rootWin: Window = window): RectLike {
	const r = el.getBoundingClientRect();
	const o = frameOffset(el.ownerDocument?.defaultView, rootWin);
	const left = r.left + o.x;
	const top = r.top + o.y;
	return {
		left,
		top,
		right: left + r.width,
		bottom: top + r.height,
		width: r.width,
		height: r.height,
		x: left,
		y: top
	};
}

type HitScope = Document | ShadowRoot;

function scopeHits(scope: HitScope, x: number, y: number): Element[] {
	const s = scope as HitScope & { elementsFromPoint?: (x: number, y: number) => Element[] };
	if (typeof s.elementsFromPoint !== 'function') return [];
	try {
		const hits = s.elementsFromPoint(x, y);
		return Array.isArray(hits) ? hits : Array.from(hits ?? []);
	} catch {
		return [];
	}
}

/**
 * `elementsFromPoint` that descends into open shadow roots and same-origin
 * iframes, topmost first; elements inside a host/iframe come right before it.
 * `x`/`y` are in `root`'s viewport. Empty when hit testing is unavailable.
 */
export function deepElementsFromPoint(x: number, y: number, root: HitScope = document): Element[] {
	const out: Element[] = [];
	const seen = new Set<Element>();
	const collect = (scope: HitScope, px: number, py: number, depth: number) => {
		for (const el of scopeHits(scope, px, py)) {
			if (seen.has(el)) continue;
			if (depth < MAX_DEPTH) {
				const shadow = openShadowRoot(el);
				if (shadow && shadow !== scope) collect(shadow, px, py, depth + 1);
				const doc = sameOriginFrameDocument(el);
				if (doc) {
					const o = frameContentOffset(el);
					collect(doc, px - o.x, py - o.y, depth + 1);
				}
			}
			if (seen.has(el)) continue;
			seen.add(el);
			out.push(el);
		}
	};
	collect(root, x, y, 0);
	return out;
}

/** The topmost element at a point, looking into shadow roots and same-origin iframes. */
export function deepElementFromPoint(
	x: number,
	y: number,
	root: HitScope = document
): Element | null {
	return deepElementsFromPoint(x, y, root)[0] ?? null;
}

export interface DeepOptions {
	/** Also descend into same-origin iframes (default `true`). */
	frames?: boolean;
}

/**
 * Every scope reachable from `root` (itself first): open shadow roots, and with
 * `frames` the documents of same-origin iframes.
 */
export function reachableScopes(root: HitScope, options: DeepOptions = {}): HitScope[] {
	const frames = options.frames !== false;
	const scopes: HitScope[] = [];
	const visit = (scope: HitScope, depth: number) => {
		scopes.push(scope);
		if (depth >= MAX_DEPTH) return;
		for (const el of Array.from(scope.querySelectorAll('*'))) {
			const shadow = openShadowRoot(el);
			if (shadow) visit(shadow, depth + 1);
			if (frames) {
				const doc = sameOriginFrameDocument(el);
				if (doc) visit(doc, depth + 1);
			}
		}
	};
	visit(root, 0);
	return scopes;
}

/**
 * `querySelectorAll` across open shadow roots and same-origin iframes. Matches
 * of `root` come first, then each nested scope's. An invalid selector throws
 * (like `querySelectorAll`).
 */
export function deepQuerySelectorAll(
	selector: string,
	root: HitScope = document,
	options: DeepOptions = {}
): Element[] {
	const first = Array.from(root.querySelectorAll(selector)); // throws on a bad selector
	const out = [...first];
	for (const scope of reachableScopes(root, options).slice(1)) {
		out.push(...Array.from(scope.querySelectorAll(selector)));
	}
	return out;
}

/** First match of {@link deepQuerySelectorAll}, or `null`. */
export function deepQuerySelector(
	selector: string,
	root: HitScope = document,
	options: DeepOptions = {}
): Element | null {
	const direct = root.querySelector(selector);
	if (direct) return direct;
	for (const scope of reachableScopes(root, options).slice(1)) {
		const hit = scope.querySelector(selector);
		if (hit) return hit;
	}
	return null;
}

/**
 * Children as rendered: the open shadow root's children first, then the light
 * children; for a same-origin iframe, the children of its `<body>`.
 */
export function composedChildren(el: Element, options: DeepOptions = {}): Element[] {
	const out: Element[] = [];
	const shadow = openShadowRoot(el);
	if (shadow) out.push(...Array.from(shadow.children));
	out.push(...Array.from(el.children));
	if (options.frames !== false) {
		const body = sameOriginFrameDocument(el)?.body;
		if (body) out.push(...Array.from(body.children));
	}
	return out;
}

/** Whether a window runs its own svelte-grab instance. */
function hasOwnSvelteGrab(win: Window | null | undefined): boolean {
	try {
		return !!(win as (Window & { __SVELTE_GRAB__?: unknown }) | null)?.__SVELTE_GRAB__;
	} catch {
		return false;
	}
}

export interface FrameListener {
	type: string;
	listener: (event: Event) => void;
	capture?: boolean;
}

/**
 * Attach `listeners` to the document of every same-origin iframe under `root`
 * (in its light DOM or open shadow roots, recursively into nested frames) but
 * NOT to `root` itself. Iframes added later (MutationObserver) and documents an
 * iframe navigates to (`load`) are picked up. A frame whose window runs its
 * own svelte-grab (`window.__SVELTE_GRAB__`) handles its events itself: the
 * listeners skip it, checked at event time since that instance may mount
 * after the frame loads. Returns a cleanup removing everything.
 *
 * Iframes added later inside a shadow root are not observed (only the ones
 * present when this is called).
 */
export function listenInFrames(root: Document, listeners: FrameListener[]): () => void {
	interface Tracked {
		doc: Document | null;
		detach: () => void;
		onLoad: () => void;
	}
	const tracked = new Map<Element, Tracked>();
	let stopped = false;

	const attachDoc = (doc: Document): (() => void) => {
		const wrapped = listeners.map((l) => ({
			...l,
			fn: (event: Event) => {
				if (hasOwnSvelteGrab(doc.defaultView)) return;
				l.listener(event);
			}
		}));
		for (const w of wrapped) doc.addEventListener(w.type, w.fn, w.capture);
		const stopNested = listenInFrames(doc, listeners);
		return () => {
			stopNested();
			for (const w of wrapped) doc.removeEventListener(w.type, w.fn, w.capture);
		};
	};

	const refresh = (frame: Element) => {
		const entry = tracked.get(frame);
		if (!entry || stopped) return;
		const doc = sameOriginFrameDocument(frame);
		if (doc === entry.doc) return;
		entry.detach();
		entry.doc = doc;
		entry.detach = doc ? attachDoc(doc) : () => {};
	};

	const track = (frame: Element) => {
		if (tracked.has(frame) || !isFrameElement(frame)) return;
		const entry: Tracked = { doc: null, detach: () => {}, onLoad: () => refresh(frame) };
		tracked.set(frame, entry);
		frame.addEventListener('load', entry.onLoad);
		refresh(frame);
	};

	const untrack = (frame: Element) => {
		const entry = tracked.get(frame);
		if (!entry) return;
		frame.removeEventListener('load', entry.onLoad);
		entry.detach();
		tracked.delete(frame);
	};

	for (const frame of deepQuerySelectorAll('iframe, frame', root, { frames: false })) track(frame);

	const MO = root.defaultView?.MutationObserver ?? globalThis.MutationObserver;
	let observer: MutationObserver | null = null;
	if (typeof MO === 'function' && root.documentElement) {
		observer = new MO((mutations) => {
			let removed = false;
			for (const m of mutations) {
				if (m.removedNodes.length > 0) removed = true;
				for (const node of Array.from(m.addedNodes)) {
					if (!isElement(node)) continue;
					if (isFrameElement(node)) track(node);
					else for (const f of Array.from(node.querySelectorAll('iframe, frame'))) track(f);
				}
			}
			if (removed) {
				for (const frame of Array.from(tracked.keys())) if (!frame.isConnected) untrack(frame);
			}
		});
		observer.observe(root.documentElement, { childList: true, subtree: true });
	}

	return () => {
		stopped = true;
		observer?.disconnect();
		for (const frame of Array.from(tracked.keys())) untrack(frame);
	};
}
