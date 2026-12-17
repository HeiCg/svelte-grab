/**
 * CSS selector generation for element reacquisition.
 *
 * Used by history persistence to relocate previously-grabbed elements
 * after page navigation or reload.
 *
 * Elements inside an open shadow root or a same-origin iframe get a chained
 * selector (internal format, not valid CSS): one segment per scope, joined by
 * ` >>> `. Each segment before the last selects the shadow host or iframe in
 * its own scope, e.g. `sg-demo[data-testid="host"] >>> button` or
 * `iframe#preview >>> #save`. `reacquireElement` resolves it back.
 */
import {
	isHTMLElement,
	isShadowRoot,
	openShadowRoot,
	sameOriginFrameDocument
} from './deep-dom.js';

/** Joins the per-scope segments of a chained selector. */
export const DEEP_SELECTOR_SEPARATOR = ' >>> ';

/** Document or shadow root an element's selector segment is unique in. */
type Scope = Document | ShadowRoot;

/** `CSS.escape`, with a conservative fallback where it is missing (jsdom). */
function cssEscape(value: string): string {
	if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(value);
	let out = value.replace(/[^a-zA-Z0-9_\u00A0-\uFFFF-]/g, (c) => `\\${c}`);
	// A leading digit (optionally after "-") must be a code point escape.
	if (/^\d/.test(out)) out = `\\3${out[0]} ${out.slice(1)}`;
	else if (/^-\d/.test(out)) out = `-\\3${out[1]} ${out.slice(2)}`;
	return out;
}

/**
 * Ordered list of attributes to try when building a unique selector.
 * These are commonly used as stable test/accessibility identifiers.
 */
const SELECTOR_ATTRIBUTES = [
	'data-testid',
	'data-test-id',
	'data-test',
	'data-cy',
	'data-qa',
	'aria-label',
	'role',
	'name',
	'title',
	'alt'
] as const;

/** Maximum attribute value length to consider for selector generation */
const MAX_ATTR_VALUE_LENGTH = 100;

/**
 * Check whether a selector matches exactly one element in the scope.
 */
function isUnique(selector: string, scope: Scope): boolean {
	try {
		return scope.querySelectorAll(selector).length === 1;
	} catch {
		return false;
	}
}

/** The document or shadow root containing the element. */
function scopeOf(element: Element): Scope {
	const root = element.getRootNode();
	return isShadowRoot(root) || (root as Node).nodeType === 9 ? (root as Scope) : document;
}

/**
 * The element whose scope encloses `element`'s: the shadow host, or the
 * iframe of a same-origin document other than the top one. `null` at the top.
 */
function enclosingBoundary(element: Element): Element | null {
	const root = element.getRootNode();
	if (isShadowRoot(root)) return root.host;
	if ((root as Node).nodeType !== 9 || root === document) return null;
	try {
		return (root as Document).defaultView?.frameElement ?? null;
	} catch {
		return null; // cross-origin parent
	}
}

/**
 * Generate a CSS selector that uniquely identifies the given element.
 *
 * Uses a 3-tier strategy:
 * 1. ID-based selector (`#id`)
 * 2. Attribute-based selector (`tag[attr="value"]`)
 * 3. Structural path (`tag:nth-child(n) > tag:nth-child(n)`)
 *
 * Inside shadow roots / same-origin iframes the result is a chained selector
 * (see the module comment).
 */
export function createElementSelector(element: Element): string {
	const segments: string[] = [];
	for (let el: Element | null = element; el; el = enclosingBoundary(el)) {
		segments.unshift(selectorInScope(el));
	}
	return segments.join(DEEP_SELECTOR_SEPARATOR);
}

/**
 * Chained selector of the iframe holding `element` (for frame-aware locators,
 * e.g. Playwright's `frameLocator`), or `null` for the top document.
 */
export function frameSelector(element: Element): string | null {
	const doc = element.ownerDocument;
	if (!doc || doc === document) return null;
	let frame: Element | null = null;
	try {
		frame = doc.defaultView?.frameElement ?? null;
	} catch {
		frame = null;
	}
	return frame ? createElementSelector(frame) : null;
}

/** Selector unique within the element's own document or shadow root. */
function selectorInScope(element: Element): string {
	const scope = scopeOf(element);

	// Tier 1: ID selector
	if (element.id) {
		const selector = `#${cssEscape(element.id)}`;
		if (isUnique(selector, scope)) {
			return selector;
		}
	}

	// Tier 2: Attribute-based selector
	const tag = element.tagName.toLowerCase();
	for (const attr of SELECTOR_ATTRIBUTES) {
		const value = element.getAttribute(attr);
		if (value && value.length <= MAX_ATTR_VALUE_LENGTH) {
			const selector = `${tag}[${attr}="${cssEscape(value)}"]`;
			if (isUnique(selector, scope)) {
				return selector;
			}
		}
	}

	// Tier 3: Structural nth-child path
	return buildStructuralSelector(element);
}

/**
 * Build a structural selector by walking up the DOM, using
 * `tag:nth-child(n)` at each level until we reach an element
 * with an id, the body element or the top of a shadow root.
 */
function buildStructuralSelector(element: Element): string {
	const parts: string[] = [];
	const doc = element.ownerDocument ?? document;
	let current: Element | null = element;

	while (current && current !== doc.body && current !== doc.documentElement) {
		const tag = current.tagName.toLowerCase();

		// If this ancestor has an id, anchor there
		if (current.id && current !== element) {
			parts.unshift(`#${cssEscape(current.id)}`);
			break;
		}

		const parentNode: Node | null = current.parentNode;
		const parent: Element | null = current.parentElement;
		if (!parent) {
			// Top-level child of a shadow root: index among the root's children.
			if (isShadowRoot(parentNode)) {
				const index = Array.from(parentNode.children).indexOf(current) + 1;
				parts.unshift(`${tag}:nth-child(${index})`);
			} else {
				parts.unshift(tag);
			}
			break;
		}

		// Calculate nth-child index (1-based)
		const siblings = Array.from(parent.children);
		const index = siblings.indexOf(current) + 1;
		parts.unshift(`${tag}:nth-child(${index})`);

		current = parent;
	}

	return parts.join(' > ');
}

/**
 * Attempt to relocate an element using a previously-generated selector
 * (plain or chained through shadow roots / iframes).
 *
 * Returns the first matching HTMLElement, or null if not found or
 * the selector is invalid.
 */
export function reacquireElement(selector: string): HTMLElement | null {
	if (!selector) return null;
	try {
		const segments = selector.split(DEEP_SELECTOR_SEPARATOR);
		let scope: Scope | null = document;
		let el: Element | null = null;
		for (let i = 0; i < segments.length; i++) {
			if (!scope) return null;
			el = scope.querySelector(segments[i]);
			if (!el) return null;
			if (i < segments.length - 1) {
				scope = openShadowRoot(el) ?? sameOriginFrameDocument(el);
			}
		}
		return isHTMLElement(el) ? el : null;
	} catch {
		return null;
	}
}
