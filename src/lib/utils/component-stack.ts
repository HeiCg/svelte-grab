/**
 * The single place that reads Svelte's dev metadata (`__svelte_meta`).
 *
 * Svelte (>= 5.35.1) attaches to every element in dev builds:
 *
 *   element.__svelte_meta = { loc: { file, line, column }, parent: DevStackEntry | null }
 *
 * where `parent` is the dev stack, nearest first. A `type: 'component'` entry
 * carries the USAGE SITE (`file/line/column` of `<Child />` in the parent file)
 * and `componentTag` (the child's tag name). Other entry types
 * (`if/each/await/key/render`) are template blocks, not components. From 5.58
 * a `render` entry also has `snippetName`.
 *
 * Every tool goes through the helpers below instead of touching
 * `__svelte_meta` directly. They are pure (no component state) so the
 * walking / naming / dedup logic can be unit tested in isolation.
 */
import type {
	SvelteMeta,
	SvelteSourceLocation,
	DevStackEntry,
	DevStackEntryType,
	StackEntry
} from '../types.js';
import { parentAcrossShadow } from './deep-dom.js';

/** Element that may carry Svelte dev metadata. */
export type SvelteMetaElement = HTMLElement & { __svelte_meta?: SvelteMeta };

/** Hard cap on dev stack length, guards against malformed / cyclic chains. */
const MAX_STACK_DEPTH = 1000;

/**
 * Extract a component name from a `.svelte` file path (`/a/Card.svelte` -> `Card`).
 * Returns `null` for non-svelte files.
 */
export function extractComponentName(filePath: string): string | null {
	const match = filePath.match(/\/([^/]+)\.svelte$/);
	return match ? match[1] : null;
}

/**
 * Read `__svelte_meta` from an element. Returns `null` when absent or not an object.
 */
export function getSvelteMeta(el: Element | null | undefined): SvelteMeta | null {
	if (!el) return null;
	const meta = (el as SvelteMetaElement).__svelte_meta;
	return meta && typeof meta === 'object' ? meta : null;
}

/**
 * Read the element's own source location (`__svelte_meta.loc`), or `null`.
 */
export function getSvelteLoc(el: Element | null | undefined): SvelteSourceLocation | null {
	const loc = getSvelteMeta(el)?.loc;
	return loc && typeof loc.file === 'string' ? loc : null;
}

/**
 * Whether the element carries a usable `__svelte_meta.loc`.
 */
export function hasSvelteLoc(el: Element | null | undefined): boolean {
	return getSvelteLoc(el) !== null;
}

export interface FindMetaElementOptions {
	/** Require `meta.loc` (default `true`). With `false`, any meta object matches. */
	requireLoc?: boolean;
}

/**
 * Find the nearest element (itself first, then ancestors) carrying Svelte meta.
 * The walk crosses open shadow roots to their host, so an element rendered
 * inside a custom element still finds its Svelte owner.
 */
export function findMetaElement(
	el: Element | null | undefined,
	options: FindMetaElementOptions = {}
): HTMLElement | null {
	const { requireLoc = true } = options;
	let current: Element | null = el ?? null;
	while (current) {
		if (requireLoc ? hasSvelteLoc(current) : getSvelteMeta(current) !== null) {
			return current as HTMLElement;
		}
		current = parentAcrossShadow(current);
	}
	return null;
}

/** One dev stack entry, classified. */
export interface DevStackItem {
	/** `'component'` for a component boundary, `'block'` for if/each/await/key/render/... */
	kind: 'component' | 'block';
	/** Raw dev stack type. */
	type: DevStackEntryType;
	/**
	 * For components: `componentTag` when present, else derived from the file
	 * name. For blocks: the component whose file contains the block.
	 */
	componentName: string | null;
	/** Snippet rendered by a `render` block (Svelte 5.58+). */
	snippetName?: string;
	/** `file/line/column` of the entry (for components: where `<Child />` is written). */
	usageSite: SvelteSourceLocation;
	/** The raw entry. */
	entry: DevStackEntry;
}

/**
 * Walk the `meta.parent` dev stack, nearest first. Entries without a file or
 * a positive line are skipped; cycles are cut.
 */
export function walkDevStack(meta: SvelteMeta | null | undefined): DevStackItem[] {
	const items: DevStackItem[] = [];
	const visited = new Set<DevStackEntry>();
	let entry: DevStackEntry | null | undefined = meta?.parent;

	while (entry && !visited.has(entry) && visited.size < MAX_STACK_DEPTH) {
		visited.add(entry);
		const { file, line } = entry;
		if (typeof file === 'string' && file && typeof line === 'number' && line > 0) {
			const isComponent = entry.type === 'component';
			items.push({
				kind: isComponent ? 'component' : 'block',
				type: entry.type,
				componentName: (isComponent && entry.componentTag) || extractComponentName(file),
				...(entry.type === 'render' && entry.snippetName ? { snippetName: entry.snippetName } : {}),
				usageSite: { file, line, column: entry.column || 0 },
				entry
			});
		}
		entry = entry.parent;
	}

	return items;
}

/**
 * Build the de-duplicated component stack for `element`.
 *
 * Walks up to the nearest element with meta, emits its own `loc` as an
 * `'element'` entry, then every dev stack entry (type kept as-is, so blocks
 * stay distinguishable). Dedup key is `file:line`.
 *
 * @param element - The DOM element to walk up from.
 * @param isExcludedPath - Predicate returning `true` for framework-internal /
 *   excluded file paths that should be filtered out of the stack.
 * @param onEntryFile - Optional callback invoked once per accepted (non-excluded,
 *   not-yet-seen) entry with its file path. SvelteGrab uses this to lazily detect
 *   the project root from the first real source file it encounters.
 * @returns The de-duplicated stack of source locations, nearest-first.
 */
export function getComponentStack(
	element: HTMLElement,
	isExcludedPath: (file: string) => boolean,
	onEntryFile?: (file: string) => void
): StackEntry[] {
	const entries: StackEntry[] = [];
	const seen = new Set<string>();

	const push = (entry: StackEntry) => {
		if (isExcludedPath(entry.file)) return;
		const key = `${entry.file}:${entry.line}`;
		if (seen.has(key)) return;
		seen.add(key);
		entries.push(entry);
		onEntryFile?.(entry.file);
	};

	const metaEl = findMetaElement(element, { requireLoc: false });
	if (!metaEl) return entries;

	const loc = getSvelteLoc(metaEl);
	if (loc) {
		const name = extractComponentName(loc.file);
		push({
			type: 'element',
			file: loc.file,
			line: loc.line,
			column: loc.column,
			...(name ? { componentName: name } : {})
		});
	}

	for (const item of walkDevStack(getSvelteMeta(metaEl))) {
		push({
			type: item.type || 'component',
			file: item.usageSite.file,
			line: item.usageSite.line,
			column: item.usageSite.column,
			...(item.componentName ? { componentName: item.componentName } : {}),
			...(item.snippetName ? { snippetName: item.snippetName } : {}),
			...(item.type === 'each' ? eachItemFields(metaEl, item.entry) : {})
		});
	}

	return entries;
}

/** Ancestors walked when looking for an each item's root element. */
const MAX_EACH_ANCESTOR_DEPTH = 200;
/** Sibling elements scanned to count the items of one each block. */
const MAX_EACH_SIBLING_SCAN = 5000;

/** Position of an element's item inside an `{#each}` block. */
export interface EachItemPosition {
	/** 0-based item position (the `i` of `{#each items as item, i}`). */
	index: number;
	/** Number of rendered items. */
	count: number;
}

/** Nearest `each` entry of a meta's dev stack, or `null`. */
function nearestEachEntry(meta: SvelteMeta): DevStackEntry | null {
	let entry = meta.parent;
	for (let depth = 0; entry && depth < MAX_STACK_DEPTH; depth++) {
		if (entry.type === 'each') return entry;
		entry = entry.parent;
	}
	return null;
}

/** Whether `target` is in the meta's dev stack. */
function devStackIncludes(meta: SvelteMeta, target: DevStackEntry): boolean {
	let entry = meta.parent;
	for (let depth = 0; entry && depth < MAX_STACK_DEPTH; depth++) {
		if (entry === target) return true;
		entry = entry.parent;
	}
	return false;
}

function sameLoc(a: SvelteSourceLocation, b: SvelteSourceLocation | null): boolean {
	return !!b && a.file === b.file && a.line === b.line && a.column === b.column;
}

/**
 * Position of `el`'s item in the `{#each}` block whose dev stack entry is
 * `eachEntry`.
 *
 * Svelte gives no index: every element rendered by one block shares the same
 * `each` entry object. So the item root is the outermost ancestor-or-self
 * whose nearest each entry is `eachEntry`; the items are its siblings with the
 * same `loc` and the same nearest each entry, in document order. Only the
 * root's parent is scanned (capped). Returns `null` when `el` is not inside
 * the block, no element is a direct item of it (e.g. only a nested each
 * renders elements), or the scan hits the cap.
 */
export function getEachItemPosition(
	el: Element | null | undefined,
	eachEntry: DevStackEntry
): EachItemPosition | null {
	let root: Element | null = null;
	let current: Element | null = el ?? null;
	for (let depth = 0; current && depth < MAX_EACH_ANCESTOR_DEPTH; depth++) {
		const meta = getSvelteMeta(current);
		if (meta) {
			if (!devStackIncludes(meta, eachEntry)) break; // left the block
			if (nearestEachEntry(meta) === eachEntry && getSvelteLoc(current)) root = current;
		}
		current = current.parentElement;
	}
	if (!root) return null;

	const rootLoc = getSvelteLoc(root)!;
	const container = root.parentElement;
	if (!container) return { index: 0, count: 1 };

	let index = -1;
	let count = 0;
	let scanned = 0;
	for (let child = container.firstElementChild; child; child = child.nextElementSibling) {
		if (++scanned > MAX_EACH_SIBLING_SCAN) return null;
		if (child === root) {
			index = count++;
			continue;
		}
		const meta = getSvelteMeta(child);
		if (meta && sameLoc(rootLoc, getSvelteLoc(child)) && nearestEachEntry(meta) === eachEntry) {
			count++;
		}
	}
	return index < 0 ? null : { index, count };
}

/** `itemIndex` / `itemCount` fields for an `each` stack entry (empty when unknown). */
function eachItemFields(
	el: Element,
	eachEntry: DevStackEntry
): Pick<StackEntry, 'itemIndex' | 'itemCount'> {
	const position = getEachItemPosition(el, eachEntry);
	return position ? { itemIndex: position.index, itemCount: position.count } : {};
}
