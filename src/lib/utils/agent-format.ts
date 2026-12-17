/**
 * Pure agent-output formatting for SvelteGrab.
 *
 * Extracted from SvelteGrab.svelte. Turns a resolved component stack (and the
 * grabbed element) into the structured text blocks SvelteGrab copies for a
 * coding agent. Pure: the small set of helpers/flags these need (HTML preview,
 * component-name/path shorteners, the `includeHtml` flag, and a stack resolver
 * for the multi-element case) are passed in explicitly rather than closed over.
 */
import type { StackEntry } from '../types.js';

/**
 * Dependencies for {@link formatForAgent} / {@link formatMultipleForAgent}.
 * These mirror the helpers SvelteGrab already has on hand.
 */
export interface AgentFormatDeps {
	/** Whether to embed the full HTML preview (vs. a one-line element summary). */
	includeHtml: boolean;
	/** Render a compact HTML preview of an element. */
	getHTMLPreview: (element: HTMLElement) => string;
	/** Extract a component name from a source file path. */
	extractComponentName: (file: string) => string | null;
	/** Shorten an absolute source path for display. */
	shortenPath: (file: string) => string;
	/**
	 * File patterns of generic UI components (see {@link isGenericComponentFile}).
	 * Default: {@link DEFAULT_GENERIC_COMPONENT_PATTERNS}; `[]` disables collapsing.
	 */
	genericComponentPatterns?: readonly (string | RegExp)[];
}

/**
 * Default file patterns of generic UI components: shadcn-style
 * `components/ui/` folders and headless libraries (also when linked from
 * outside `node_modules`). Stack entries located in these files are
 * collapsed so they don't crowd the agent context.
 */
export const DEFAULT_GENERIC_COMPONENT_PATTERNS: readonly (string | RegExp)[] = Object.freeze([
	'/components/ui/',
	'/node_modules/',
	'/bits-ui/',
	'/melt/',
	'/@melt-ui/',
	'/@ark-ui/'
]);

/**
 * Whether `file` belongs to a generic UI component. Strings match as a
 * substring, RegExps with `test()`. Backslashes are normalised to `/` first.
 */
export function isGenericComponentFile(
	file: string,
	patterns: readonly (string | RegExp)[] = DEFAULT_GENERIC_COMPONENT_PATTERNS
): boolean {
	const path = file.replace(/\\/g, '/');
	return patterns.some((pattern) => {
		if (typeof pattern === 'string') return pattern !== '' && path.includes(pattern);
		pattern.lastIndex = 0;
		return pattern.test(path);
	});
}

/** Primitive names listed on a collapsed line before `…`. */
const MAX_PRIMITIVE_NAMES = 4;

/**
 * Format a single element's component stack for agent output.
 *
 * @param entries - The resolved component stack (nearest-first).
 * @param element - The grabbed element (optional; adds an element preview line).
 * @param deps - Formatting helpers and the `includeHtml` flag.
 * @returns The formatted multi-line agent text (empty string if no entries).
 */
export function formatForAgent(
	entries: StackEntry[],
	element: HTMLElement | null | undefined,
	deps: AgentFormatDeps
): string {
	if (entries.length === 0) return '';

	const { includeHtml, getHTMLPreview, extractComponentName, shortenPath } = deps;
	const parts: string[] = [];

	// Element info with tag and text
	if (element) {
		const tagName = element.tagName.toLowerCase();
		const role = element.getAttribute('role');
		const elementText = element.textContent?.trim();
		const truncatedText =
			elementText && elementText.length > 60 ? elementText.slice(0, 57) + '...' : elementText;

		if (includeHtml) {
			parts.push(getHTMLPreview(element));
		} else {
			const roleStr = role ? ` role="${role}"` : '';
			const textStr = truncatedText ? ` "${truncatedText}"` : '';
			parts.push(`Element: <${tagName}${roleStr}>${textStr}`);
		}
	}

	// Entries located inside generic UI components (shadcn `components/ui`,
	// headless libraries) are collapsed, unless every entry is generic.
	const patterns = deps.genericComponentPatterns ?? DEFAULT_GENERIC_COMPONENT_PATTERNS;
	const generic = entries.map((e) => isGenericComponentFile(e.file, patterns));
	const collapse = generic.some(Boolean) && !generic.every(Boolean);
	const ownerName = (e: StackEntry) => e.componentName ?? extractComponentName(e.file);

	// Component name from first entry (the grabbed element's own component).
	// Inside a primitive: the nearest app component, via the primitive it uses.
	let componentName = ownerName(entries[0]);
	let via: string | null = null;
	if (collapse && generic[0]) {
		const first = generic.indexOf(false);
		const appEntry = entries[first];
		const appComponent = extractComponentName(appEntry.file) ?? appEntry.componentName;
		if (appComponent) {
			componentName = appComponent;
			via =
				(appEntry.type === 'component' && appEntry.componentName) || ownerName(entries[first - 1]);
		}
	}
	if (componentName) {
		const viaStr = via && via !== componentName ? ` (via <${via}>)` : '';
		parts.push(`Component: <${componentName}>${viaStr}`);
	}

	// Full component stack
	if (entries.length > 1) {
		parts.push('Component Stack:');
		let n = 0;
		for (let i = 0; i < entries.length; i++) {
			if (collapse && generic[i]) {
				const names: string[] = [];
				for (; i < entries.length && generic[i]; i++) {
					const name = ownerName(entries[i]);
					if (name && !names.includes(name)) names.push(name);
				}
				i--;
				parts.push(`  … ${formatPrimitives(names)}`);
				continue;
			}
			const entry = entries[i];
			// Component entries carry the child's tag; their file is the usage site.
			// Block entries (if/each/await/key/render) are labelled as blocks.
			const name =
				blockLabel(entry.type, entry.snippetName) ||
				entry.componentName ||
				extractComponentName(entry.file) ||
				entry.file.split('/').pop() ||
				'unknown';
			const item =
				entry.type === 'each' &&
				typeof entry.itemIndex === 'number' &&
				typeof entry.itemCount === 'number'
					? ` item ${entry.itemIndex + 1} of ${entry.itemCount}`
					: '';
			parts.push(`  ${++n}. ${name}${item} (${shortenPath(entry.file)}:${entry.line})`);
		}
	} else {
		parts.push(`Defined in: ${shortenPath(entries[0].file)}:${entries[0].line}`);
	}

	return parts.join('\n');
}

/**
 * Format the "Used in / Defined in" file paths for a component stack.
 *
 * @param entries - The resolved component stack (nearest-first).
 * @param shortenPath - Shorten an absolute source path for display.
 * @returns The formatted paths text.
 */
export function formatPaths(entries: StackEntry[], shortenPath: (file: string) => string): string {
	if (entries.length === 0) return 'No Svelte component found';

	const definedIn = entries[0];
	const usedIn = entries.find((e) => e.file !== definedIn.file);

	const lines: string[] = [];
	if (usedIn) {
		lines.push(`Used in: ${shortenPath(usedIn.file)}:${usedIn.line}:${usedIn.column}`);
	}
	lines.push(`Defined in: ${shortenPath(definedIn.file)}:${definedIn.line}:${definedIn.column}`);

	return lines.join('\n');
}

/**
 * Format multiple selected elements for agent output.
 *
 * @param elements - The selected elements.
 * @param getStack - Resolve a component stack for a given element.
 * @param deps - Formatting helpers and the `includeHtml` flag.
 * @returns The combined formatted text for all elements.
 */
export function formatMultipleForAgent(
	elements: HTMLElement[],
	getStack: (element: HTMLElement) => StackEntry[],
	deps: AgentFormatDeps
): string {
	if (elements.length === 0) return '';
	if (elements.length === 1) {
		const elementStack = getStack(elements[0]);
		return formatForAgent(elementStack, elements[0], deps);
	}

	return elements
		.map((element, index) => {
			const elementStack = getStack(element);
			return `--- Element ${index + 1} ---\n${formatForAgent(elementStack, element, deps)}`;
		})
		.join('\n\n');
}

/** `2 UI primitives (Button, Slot)` for a collapsed run of generic entries. */
function formatPrimitives(names: string[]): string {
	const count = Math.max(names.length, 1);
	const label = `${count} UI primitive${count === 1 ? '' : 's'}`;
	if (names.length === 0) return label;
	const shown = names.slice(0, MAX_PRIMITIVE_NAMES).join(', ');
	return `${label} (${shown}${names.length > MAX_PRIMITIVE_NAMES ? ', …' : ''})`;
}

/** `{#each}` / `{@render row()}` label for Svelte block stack entries, or `null` for components/elements. */
export function blockLabel(type: string | undefined, snippetName?: string): string | null {
	if (!type || type === 'component' || type === 'element') return null;
	if (type === 'render') return snippetName ? `{@render ${snippetName}()}` : '{@render}';
	return `{#${type}}`;
}
