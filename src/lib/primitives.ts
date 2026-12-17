/**
 * `svelte-grab/primitives`: the building blocks of the SvelteGrab inspector,
 * for custom pickers and overlays. Framework-free (no components), built on the
 * same modules SvelteGrab uses. Dev builds only: everything reads the
 * `__svelte_meta` Svelte attaches to DOM elements in dev.
 *
 * Under the `node` condition the package resolves to `primitives.server.ts`
 * (inert stubs with the same exports).
 */
import type { StackEntry } from './types.js';
import {
	findMetaElement,
	getComponentStack as walkComponentStack,
	extractComponentName
} from './utils/component-stack.js';
import { formatForAgent } from './utils/agent-format.js';
import { getHTMLPreview } from './utils/html-preview.js';
import { createElementSelector } from './utils/element-selector.js';
import { detectDevMode, isExcludedPath, shortenPath } from './utils/shared.js';
import { freezeElementAnimations, freezeGlobalAnimations } from './utils/freeze-animations.js';
import { openInEditor as openInEditorImpl, type EditorId } from './utils/editor-link.js';

export type { StackEntry } from './types.js';
export type { EditorId } from './utils/editor-link.js';
export {
	freezePageUpdates,
	isPageUpdatesFrozen,
	type FreezePageUpdatesOptions
} from './utils/freeze-updates.js';

/** Everything svelte-grab knows about one element. */
export interface ElementContext {
	/** The element you asked about. */
	element: Element;
	/** Nearest element (itself or an ancestor) with a Svelte source location, or null. */
	owner: HTMLElement | null;
	/** Component stack, nearest first: the element's own location, then blocks and component usage sites. */
	stack: StackEntry[];
	/** Component that renders the element, or null outside Svelte components. */
	componentName: string | null;
	/** Where the element is written (`file:line:column`), or null. */
	source: { file: string; line: number; column: number } | null;
	/** Unique CSS selector for the element (prefers test ids and ARIA attributes). */
	selector: string;
	/** Short HTML preview of the element (opening tag with its key attributes and text). */
	html: string;
}

/**
 * Component stack of `element`, nearest first. Framework-internal paths
 * (`node_modules`, Svelte internals) are left out. Empty outside Svelte components.
 */
export function getComponentStack(element: Element): StackEntry[] {
	return walkComponentStack(element as HTMLElement, isExcludedPath);
}

/** Nearest element (itself first, then ancestors) carrying a Svelte source location. */
export function findSvelteOwner(element: Element | null | undefined): HTMLElement | null {
	return findMetaElement(element);
}

/** Component, source location, stack, selector and HTML preview of `element`. */
export function getElementContext(element: Element): ElementContext {
	const stack = getComponentStack(element);
	const first = stack[0];
	return {
		element,
		owner: findSvelteOwner(element),
		stack,
		componentName: first ? (first.componentName ?? extractComponentName(first.file)) : null,
		source: first ? { file: first.file, line: first.line, column: first.column } : null,
		selector: createElementSelector(element),
		html: getHTMLPreview(element as HTMLElement)
	};
}

export interface FormatElementContextOptions {
	/** Embed the HTML preview instead of a one-line element summary. Default: false */
	includeHtml?: boolean;
	/** Show project-relative paths (`src/lib/Card.svelte`). Default: true */
	shortenPaths?: boolean;
}

/**
 * The text SvelteGrab copies for a coding agent (element, component, stack
 * with `file:line`). Empty string outside Svelte components.
 */
export function formatElementContext(
	context: ElementContext | Element,
	options: FormatElementContextOptions = {}
): string {
	const ctx = isElementContext(context) ? context : getElementContext(context);
	return formatForAgent(ctx.stack, ctx.element as HTMLElement, {
		includeHtml: options.includeHtml ?? false,
		getHTMLPreview,
		extractComponentName,
		shortenPath: options.shortenPaths === false ? (file) => file : shortenPath
	});
}

function isElementContext(value: ElementContext | Element): value is ElementContext {
	return 'stack' in value && 'selector' in value && 'element' in value;
}

/**
 * Pause CSS animations/transitions, SVG animations and Web Animations: on the
 * whole page, or only on `elements` and their descendants. Returns the cleanup.
 */
export function freezeAnimations(elements?: Element[]): () => void {
	if (typeof document === 'undefined') return () => {};
	return elements ? freezeElementAnimations(elements) : freezeGlobalAnimations();
}

export interface OpenInEditorOptions {
	/** Editor for the deep-link fallback. Default: 'vscode' */
	editor?: EditorId;
	/** Absolute project root, for relative paths when it cannot be detected. */
	root?: string | null;
}

/**
 * Open `file:line:column` in the editor: through Vite's `/__open-in-editor`
 * with the `svelte-grab/vite` plugin, else the editor's deep link.
 */
export function openInEditor(
	file: string,
	line: number,
	column = 1,
	options: OpenInEditorOptions = {}
): void {
	openInEditorImpl(file, line, options.editor ?? 'vscode', options.root ?? null, { column });
}

/** True when the page is a Svelte dev build (elements carry `__svelte_meta`). Cached after the first true/false. */
export function isSvelteDevMode(): boolean {
	return typeof document !== 'undefined' && detectDevMode(false);
}
