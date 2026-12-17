/**
 * CSP nonce for the `<style>` elements svelte-grab injects at runtime
 * (animation freeze, a11y highlights). Pages with a strict `style-src
 * 'nonce-…'` policy block a style element without the page's nonce.
 *
 * The nonce comes from the `nonce` prop of SvelteGrab / SvelteDevKit when
 * set, else from the page: `meta[property="csp-nonce"]` (Vite's
 * `html.cspNonce`), then `style[nonce]`, then `script[nonce]`. Browsers hide
 * the nonce attribute after parsing, so the `.nonce` property is read first.
 */

const NONCE_SOURCES = ['meta[property="csp-nonce"]', 'style[nonce]', 'script[nonce]'] as const;

let override: { nonce: string } | null = null;
let discovered: string | null = null;

function readNonce(el: Element): string {
	const prop = (el as HTMLElement).nonce;
	if (typeof prop === 'string' && prop) return prop;
	return el.getAttribute('nonce') ?? '';
}

/**
 * The nonce to put on injected styles, or `undefined` when none is known.
 * A nonce found on the page is cached; when none is found the next call
 * looks again.
 */
export function getPageNonce(): string | undefined {
	if (override) return override.nonce;
	if (discovered) return discovered;
	if (typeof document === 'undefined') return undefined;
	for (const selector of NONCE_SOURCES) {
		for (const el of document.querySelectorAll(selector)) {
			const nonce = readNonce(el);
			if (nonce) {
				discovered = nonce;
				return nonce;
			}
		}
	}
	return undefined;
}

/**
 * Use `nonce` (the component prop) instead of the page's. Returns a release
 * function that restores page discovery, unless a newer override replaced it.
 * An empty / missing `nonce` sets nothing.
 */
export function setCspNonce(nonce: string | undefined | null): () => void {
	if (!nonce) return () => {};
	const token = { nonce };
	override = token;
	return () => {
		if (override === token) override = null;
	};
}

/** Set `el.nonce` to the known nonce (if any) and return `el`. */
export function applyNonce<T extends HTMLElement>(el: T): T {
	const nonce = getPageNonce();
	if (nonce) el.nonce = nonce;
	return el;
}

/** Forget the cached page nonce and any override (tests). */
export function resetCspNonceCache(): void {
	discovered = null;
	override = null;
}
