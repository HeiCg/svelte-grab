import type {
	StylePropertyInfo,
	StyleSource,
	StyleCategory,
	StyleConflict,
	StyleConflictRule
} from '../types.js';

/**
 * CSS property categories for organized display
 */
const CATEGORY_MAP: Record<string, { name: string; icon: string; properties: string[] }> = {
	'box-model': {
		name: 'Box Model',
		icon: '\u{1F4D0}',
		properties: [
			'width',
			'height',
			'min-width',
			'min-height',
			'max-width',
			'max-height',
			'padding',
			'padding-top',
			'padding-right',
			'padding-bottom',
			'padding-left',
			'margin',
			'margin-top',
			'margin-right',
			'margin-bottom',
			'margin-left',
			'border',
			'border-width',
			'border-style',
			'border-color',
			'border-top-width',
			'border-right-width',
			'border-bottom-width',
			'border-left-width',
			'border-radius',
			'border-top-left-radius',
			'border-top-right-radius',
			'border-bottom-left-radius',
			'border-bottom-right-radius',
			'box-sizing',
			'overflow',
			'overflow-x',
			'overflow-y'
		]
	},
	visual: {
		name: 'Visual',
		icon: '\u{1F3A8}',
		properties: [
			'background',
			'background-color',
			'background-image',
			'background-size',
			'background-position',
			'background-repeat',
			'color',
			'opacity',
			'visibility',
			'border-color',
			'border-style',
			'box-shadow',
			'outline',
			'outline-color',
			'outline-style',
			'outline-width',
			'cursor',
			'filter',
			'backdrop-filter',
			'mix-blend-mode'
		]
	},
	typography: {
		name: 'Typography',
		icon: '\u{1F4DD}',
		properties: [
			'font-family',
			'font-size',
			'font-weight',
			'font-style',
			'font-variant',
			'line-height',
			'letter-spacing',
			'word-spacing',
			'text-align',
			'text-decoration',
			'text-transform',
			'text-indent',
			'text-overflow',
			'text-shadow',
			'white-space',
			'word-break',
			'word-wrap',
			'overflow-wrap'
		]
	},
	layout: {
		name: 'Layout',
		icon: '\u{1F4E6}',
		properties: [
			'display',
			'position',
			'top',
			'right',
			'bottom',
			'left',
			'z-index',
			'float',
			'clear',
			'flex',
			'flex-direction',
			'flex-wrap',
			'flex-grow',
			'flex-shrink',
			'flex-basis',
			'justify-content',
			'align-items',
			'align-self',
			'align-content',
			'gap',
			'row-gap',
			'column-gap',
			'grid-template-columns',
			'grid-template-rows',
			'grid-column',
			'grid-row',
			'grid-area',
			'grid-gap',
			'transform',
			'transition',
			'animation'
		]
	}
};

/**
 * Tailwind CSS class pattern matchers
 */
const TAILWIND_PATTERNS: RegExp[] = [
	// Common Tailwind patterns
	/^(sm|md|lg|xl|2xl|hover|focus|active|disabled|dark|group-hover):/, // responsive/state prefixes
	/^(m|p|mx|my|mt|mr|mb|ml|px|py|pt|pr|pb|pl)-[\d.[\]]+/, // spacing
	/^(w|h|min-w|min-h|max-w|max-h)-[\d.[\]a-z]+/, // sizing
	/^(text|font|leading|tracking|decoration)-/, // typography
	/^(bg|from|via|to|border|ring|outline|shadow)-/, // colors/effects
	/^(flex|grid|col|row|gap|justify|items|self|content|place)-/, // layout
	/^(rounded|overflow|z|opacity|cursor|pointer-events)-?/, // misc
	/^(block|inline|hidden|visible|invisible|static|fixed|absolute|relative|sticky)$/,
	/^(sr-only|not-sr-only)$/,
	/^-?(translate|rotate|scale|skew)-/,
	/^(transition|duration|ease|delay|animate)-/
];

/**
 * Svelte scoped class pattern (class hash like svelte-1abc2de)
 */
const SVELTE_SCOPED_RE = /^s-[\w-]+$|^svelte-[\w]+$/;

/**
 * Calculate CSS specificity of a selector.
 * Returns an [id, class, type] tuple.
 *
 * NOTE: This is an approximation. It follows the spec's rules for the common
 * cases — `:where()` contributes 0, `:is()`/`:has()`/`:not()` contribute the
 * highest specificity among their arguments, IDs count as id, classes /
 * attribute selectors / (other) pseudo-classes count as class, and element /
 * pseudo-element selectors count as type — but it does not handle every exotic
 * selector form (e.g. nested combinators inside functional pseudo-classes, the
 * universal selector, or `:nth-child(... of S)`). It is good enough for the
 * "which rule won" comparison this tool performs.
 */
export function calculateSpecificity(selector: string): [number, number, number] {
	let ids = 0;
	let classes = 0;
	let types = 0;

	let working = selector;

	// :where() always contributes ZERO specificity. Strip it (and its contents)
	// before anything else so its internals are never counted.
	working = stripFunctionalPseudo(working, 'where', () => [0, 0, 0]);

	// :is(), :has() and :not() take the MAX specificity among their arguments
	// (comma-separated). Replace each with its contribution removed from the
	// string so the inner tokens aren't double-counted by the simple matches.
	for (const name of ['is', 'has', 'not']) {
		working = stripFunctionalPseudo(working, name, (inner) => {
			const [i, c, t] = maxSpecificityOfList(inner);
			ids += i;
			classes += c;
			types += t;
			return [i, c, t];
		});
	}

	// Any remaining functional pseudo-classes (e.g. :nth-child(2n+1),
	// :lang(en)). Their arguments don't add specificity themselves, but the
	// pseudo-class itself counts as one class. Drop the parenthesised argument so
	// digits like "2n" aren't mistaken for type selectors below; the `:name`
	// token that remains is counted by the pseudo-class match.
	working = working.replace(/(:[a-zA-Z][\w-]*)\([^()]*\)/g, '$1');

	// IDs
	ids += (working.match(/#[a-zA-Z][\w-]*/g) || []).length;

	// Classes
	classes += (working.match(/\.[a-zA-Z][\w-]*/g) || []).length;
	// Attribute selectors
	classes += (working.match(/\[[^\]]*\]?/g) || []).length;
	// Pseudo-classes (single colon, not pseudo-elements which use ::).
	// Excludes `where`, which has already been stripped to 0.
	classes += (working.match(/(?<!:):[a-zA-Z][\w-]*/g) || []).length;

	// Pseudo-elements (double colon) count as type.
	types += (working.match(/::[a-zA-Z][\w-]*/g) || []).length;
	// Remove pseudo-elements and pseudo-classes before counting element/type
	// selectors so their names aren't re-counted as types.
	const typeScan = working.replace(/::?[a-zA-Z][\w-]*/g, ' ');

	// Element/type selectors: an identifier at the start of a compound selector
	// (start of string or right after a combinator). Excludes the universal `*`.
	types += (typeScan.match(/(?:^|[\s>+~])([a-zA-Z][\w-]*)/g) || []).length;

	return [ids, classes, types];
}

/**
 * Replace every `:<name>( ... )` occurrence in the selector with an empty
 * string, invoking `onInner` with the (balanced) inner contents so the caller
 * can accumulate its specificity contribution. Handles one level of nested
 * parentheses, which is enough for real-world selectors.
 */
function stripFunctionalPseudo(
	selector: string,
	name: string,
	onInner: (inner: string) => [number, number, number]
): string {
	const marker = `:${name}(`;
	let result = '';
	let i = 0;
	const lower = selector.toLowerCase();
	while (i < selector.length) {
		const idx = lower.indexOf(marker, i);
		if (idx === -1) {
			result += selector.slice(i);
			break;
		}
		result += selector.slice(i, idx);
		// Find the matching closing paren starting after the opening one.
		let depth = 1;
		let j = idx + marker.length;
		for (; j < selector.length && depth > 0; j++) {
			if (selector[j] === '(') depth++;
			else if (selector[j] === ')') depth--;
		}
		const inner = selector.slice(idx + marker.length, j - 1);
		onInner(inner);
		i = j; // continue after the closing paren
	}
	return result;
}

/**
 * Given a comma-separated selector list (the inside of an :is()/:not()/:has()),
 * return the highest specificity among the alternatives.
 */
function maxSpecificityOfList(list: string): [number, number, number] {
	const parts = splitTopLevel(list, ',');
	let best: [number, number, number] = [0, 0, 0];
	for (const part of parts) {
		if (!part.trim()) continue;
		const spec = calculateSpecificity(part.trim());
		if (compareSpecificity(spec, best) > 0) best = spec;
	}
	return best;
}

/**
 * Split a string on a delimiter, ignoring delimiters inside parentheses.
 */
function splitTopLevel(input: string, delimiter: string): string[] {
	const parts: string[] = [];
	let depth = 0;
	let current = '';
	for (const ch of input) {
		if (ch === '(') depth++;
		else if (ch === ')') depth = Math.max(0, depth - 1);
		if (ch === delimiter && depth === 0) {
			parts.push(current);
			current = '';
		} else {
			current += ch;
		}
	}
	parts.push(current);
	return parts;
}

/**
 * Compare specificity values: returns positive if a wins, negative if b wins, 0 if equal
 */
export function compareSpecificity(
	a: [number, number, number],
	b: [number, number, number]
): number {
	for (let i = 0; i < 3; i++) {
		if (a[i] !== b[i]) return a[i] - b[i];
	}
	return 0;
}

/**
 * Check if a class name looks like a Tailwind utility class
 */
export function isTailwindClass(className: string): boolean {
	return TAILWIND_PATTERNS.some((re) => re.test(className));
}

/**
 * Check if a class name is a Svelte scoped class
 */
export function isSvelteScoped(className: string): boolean {
	return SVELTE_SCOPED_RE.test(className);
}

/**
 * Detect the source type of a CSS rule based on its selector and stylesheet
 */
export function detectRuleSource(rule: CSSStyleRule, sheet: CSSStyleSheet): StyleSource {
	const selector = rule.selectorText;
	const href = sheet.href || '';
	const ownerNode = sheet.ownerNode as HTMLElement | null;

	// Inline style (should not reach here, handled separately)
	if (!rule.selectorText) {
		return { type: 'inline' };
	}

	// Svelte scoped: selector contains svelte hash class
	if (selector.match(/\.s-[\w-]+|\.svelte-[\w]+/)) {
		// Try to extract file from data attribute on the style element
		const file = ownerNode?.getAttribute('data-file') ?? undefined;
		return {
			type: 'svelte-scoped',
			selector,
			file,
			specificity: calculateSpecificity(selector)
		};
	}

	// Tailwind: check if selector classes are Tailwind-like
	const selectorClasses = selector.match(/\.[\w-[\]/]+/g) || [];
	const hasTailwind = selectorClasses.some((c) => isTailwindClass(c.slice(1)));
	if (hasTailwind) {
		return {
			type: 'tailwind',
			selector,
			specificity: calculateSpecificity(selector)
		};
	}

	// External stylesheet
	if (href) {
		return {
			type: 'stylesheet',
			selector,
			file: href,
			specificity: calculateSpecificity(selector)
		};
	}

	// Internal stylesheet (in style tag)
	return {
		type: 'stylesheet',
		selector,
		specificity: calculateSpecificity(selector)
	};
}

/** CSSRule.type values (checked by number: rules from an iframe are another realm's classes). */
const STYLE_RULE = 1;
const MEDIA_RULE = 4;
const SUPPORTS_RULE = 12;

/**
 * Recursively collect CSSStyleRules from a rule list, descending into @media rules
 * that match the current viewport (`view`: the element's window)
 */
function collectStyleRules(
	ruleList: CSSRuleList,
	sheet: CSSStyleSheet,
	view: Window = window
): { rule: CSSStyleRule; sheet: CSSStyleSheet }[] {
	const results: { rule: CSSStyleRule; sheet: CSSStyleSheet }[] = [];

	for (let i = 0; i < ruleList.length; i++) {
		const rule = ruleList[i];
		if (rule.type === STYLE_RULE) {
			results.push({ rule: rule as CSSStyleRule, sheet });
		} else if (rule.type === MEDIA_RULE) {
			const media = rule as CSSMediaRule;
			try {
				if (view.matchMedia(media.conditionText ?? media.media.mediaText).matches) {
					results.push(...collectStyleRules(media.cssRules, sheet, view));
				}
			} catch {
				// Invalid media query
			}
		} else if (rule.type === SUPPORTS_RULE) {
			const supports = rule as CSSSupportsRule;
			try {
				if (CSS.supports(supports.conditionText)) {
					results.push(...collectStyleRules(supports.cssRules, sheet, view));
				}
			} catch {
				// Invalid supports query
			}
		}
	}

	return results;
}

/**
 * Stylesheets that can style `element`: those of its own document, or of the
 * open shadow root it lives in (document styles do not cross into a shadow
 * tree), plus constructed `adoptedStyleSheets`.
 */
function stylesheetsFor(element: Element): CSSStyleSheet[] {
	const root = element.getRootNode() as (Document | ShadowRoot) & {
		adoptedStyleSheets?: CSSStyleSheet[];
	};
	const sheets: CSSStyleSheet[] = [];
	if (root.styleSheets) {
		sheets.push(...Array.from(root.styleSheets));
	} else if (typeof root.querySelectorAll === 'function') {
		// Environments without ShadowRoot.styleSheets: read the <style>/<link> sheets.
		for (const node of Array.from(root.querySelectorAll('style, link[rel~="stylesheet"]'))) {
			const sheet = (node as HTMLStyleElement).sheet;
			if (sheet) sheets.push(sheet);
		}
	}
	if (Array.isArray(root.adoptedStyleSheets)) sheets.push(...root.adoptedStyleSheets);
	return sheets;
}

/**
 * Get all CSS rules that apply to an element
 */
export function getMatchingRules(
	element: HTMLElement
): { rule: CSSStyleRule; source: StyleSource; order: number }[] {
	const results: { rule: CSSStyleRule; source: StyleSource; order: number }[] = [];
	let order = 0;

	try {
		const view = element.ownerDocument?.defaultView ?? window;
		for (const sheet of stylesheetsFor(element)) {
			let rules: CSSRuleList;
			try {
				rules = sheet.cssRules;
			} catch {
				// CORS-restricted stylesheet
				continue;
			}

			const styleRules = collectStyleRules(rules, sheet, view);
			for (const { rule, sheet: ruleSheet } of styleRules) {
				try {
					if (element.matches(rule.selectorText)) {
						results.push({
							rule,
							source: detectRuleSource(rule, ruleSheet),
							order: order++
						});
					}
				} catch {
					// Invalid selector
				}
			}
		}
	} catch {
		// StyleSheet access error
	}

	return results;
}

/**
 * Analyze an element's styles and group by category
 */
/**
 * Generate a suggestion for a CSS conflict based on the rule types involved
 */
function generateConflictSuggestion(
	property: string,
	rules: StyleConflictRule[]
): string | undefined {
	const hasImportant = rules.some((r) => r.important);
	const types = new Set(
		rules.map((r) => {
			if (r.selector === '(inline)') return 'inline';
			if (r.selector.match(/\.s-[\w-]+|\.svelte-[\w]+/)) return 'scoped';
			if (TAILWIND_PATTERNS.some((re) => re.test(r.selector.replace(/^\./, '')))) return 'tailwind';
			return 'stylesheet';
		})
	);

	if (hasImportant) {
		return `!important is used on "${property}". Avoid !important — increase specificity or restructure CSS instead.`;
	}

	if (types.has('scoped') && types.has('stylesheet')) {
		return `Svelte scoped style conflicts with global CSS on "${property}". Use :global() to override scoped styles, or increase the global selector's specificity.`;
	}

	if (types.has('tailwind') && (types.has('scoped') || types.has('stylesheet'))) {
		return `Tailwind utility conflicts with custom CSS on "${property}". Prefer one approach — use @apply in your stylesheet or remove the conflicting Tailwind class.`;
	}

	if (types.has('inline')) {
		return `Inline style overrides other rules for "${property}". Move the style to a class for better maintainability.`;
	}

	return undefined;
}

export function analyzeStyles(element: HTMLElement): {
	categories: StyleCategory[];
	conflicts: StyleConflict[];
	inlineStyles: Record<string, string>;
} {
	const computed = (element.ownerDocument?.defaultView ?? window).getComputedStyle(element);
	const matchingRules = getMatchingRules(element);

	// Collect inline styles
	const inlineStyles: Record<string, string> = {};
	for (let i = 0; i < element.style.length; i++) {
		const prop = element.style[i];
		inlineStyles[prop] = element.style.getPropertyValue(prop);
	}

	// Build property -> rules map for conflict detection, tracking !important and order
	const propertyRules: Record<
		string,
		{ value: string; source: StyleSource; important: boolean; order: number }[]
	> = {};
	for (const { rule, source, order } of matchingRules) {
		for (let i = 0; i < rule.style.length; i++) {
			const prop = rule.style[i];
			const value = rule.style.getPropertyValue(prop);
			const important = rule.style.getPropertyPriority(prop) === 'important';
			if (!propertyRules[prop]) propertyRules[prop] = [];
			propertyRules[prop].push({ value, source, important, order });
		}
	}

	// Include inline styles in propertyRules for conflict detection
	for (const [prop, val] of Object.entries(inlineStyles)) {
		if (!propertyRules[prop]) propertyRules[prop] = [];
		propertyRules[prop].push({
			value: val,
			source: { type: 'inline', selector: '(inline)' },
			important: element.style.getPropertyPriority(prop) === 'important',
			order: Infinity // inline styles have highest order
		});
	}

	// Detect conflicts (properties defined in multiple rules with different values)
	const conflicts: StyleConflict[] = [];
	for (const [prop, rules] of Object.entries(propertyRules)) {
		const uniqueValues = new Set(rules.map((r) => r.value));
		if (uniqueValues.size > 1) {
			// Sort rules: !important first, then by specificity descending, then by order descending
			const sorted = [...rules].sort((a, b) => {
				if (a.important !== b.important) return a.important ? -1 : 1;
				const specA = a.source.specificity || [0, 0, 0];
				const specB = b.source.specificity || [0, 0, 0];
				const specCmp = compareSpecificity(specA, specB);
				if (specCmp !== 0) return -specCmp; // descending
				return b.order - a.order; // later rules win
			});

			const conflictRules: StyleConflictRule[] = sorted.map((r, idx) => ({
				selector: r.source.selector || '(inline)',
				value: r.value,
				specificity: r.source.specificity || [0, 0, 0],
				important: r.important,
				won: idx === 0, // first after sort is the winner
				source: r.source.file
			}));

			const suggestion = generateConflictSuggestion(prop, conflictRules);
			conflicts.push({ property: prop, rules: conflictRules, suggestion });
		}
	}

	// Build categories
	const categories: StyleCategory[] = [];
	for (const catDef of Object.values(CATEGORY_MAP)) {
		const properties: StylePropertyInfo[] = [];

		for (const propName of catDef.properties) {
			const value = computed.getPropertyValue(propName);
			if (!value || (value === 'none' && !['display', 'border', 'outline'].includes(propName)))
				continue;

			// Determine source
			let source: StyleSource = { type: 'user-agent' };

			if (inlineStyles[propName]) {
				source = { type: 'inline' };
			} else if (propertyRules[propName]) {
				// Sort and pick the winner (same logic as conflict detection)
				const sorted = [...propertyRules[propName]].sort((a, b) => {
					if (a.important !== b.important) return a.important ? -1 : 1;
					const specA = a.source.specificity || [0, 0, 0];
					const specB = b.source.specificity || [0, 0, 0];
					const specCmp = compareSpecificity(specA, specB);
					if (specCmp !== 0) return -specCmp;
					return b.order - a.order;
				});
				source = sorted[0].source;
			}

			const isOverridden = conflicts.some(
				(c) => c.property === propName && c.rules.some((r) => !r.won)
			);

			properties.push({ name: propName, value, source, isOverridden });
		}

		if (properties.length > 0) {
			categories.push({ name: catDef.name, icon: catDef.icon, properties });
		}
	}

	return { categories, conflicts, inlineStyles };
}

/**
 * Format style analysis as text for LLM
 */
export function formatStylesForAgent(
	element: HTMLElement,
	categories: StyleCategory[],
	conflicts: StyleConflict[],
	file?: string,
	line?: number
): string {
	const tag = element.tagName.toLowerCase();
	const cls = element.className ? ` class="${String(element.className).slice(0, 60)}"` : '';
	const parts: string[] = [`=== Styles for: <${tag}${cls}> ===\n`];

	for (const cat of categories) {
		parts.push(`${cat.icon} ${cat.name.toUpperCase()}:`);
		for (const prop of cat.properties) {
			const sourceStr = formatSourceStr(prop.source);
			parts.push(`  ${prop.name}: ${prop.value}${sourceStr}`);
		}
		parts.push('');
	}

	if (conflicts.length > 0) {
		parts.push('\u{1F500} DETECTED CONFLICTS:');
		for (const conflict of conflicts) {
			parts.push(`  \u26A0\uFE0F ${conflict.property}: defined in ${conflict.rules.length} places`);
			for (const rule of conflict.rules) {
				const status = rule.won ? '[WON]' : '[LOST]';
				const imp = rule.important ? ' !important' : '';
				const spec = `specificity ${rule.specificity.join(',')}`;
				parts.push(`     - ${rule.selector} \u2192 ${rule.value}${imp} ${status} - ${spec}`);
			}
			if (conflict.suggestion) {
				parts.push(`     \u{1F4A1} ${conflict.suggestion}`);
			}
		}
		parts.push('');
	}

	if (file) {
		parts.push(`\u{1F4CD} Element: ${file}${line ? ':' + line : ''}`);
	}

	return parts.join('\n');
}

/** ` → <source>` suffix used after a property value (StyleGrab, ui_inspect). */
export function formatSourceStr(source: StyleSource): string {
	switch (source.type) {
		case 'inline':
			return ' \u2192 inline style';
		case 'svelte-scoped':
			return ` \u2192 Svelte scoped${source.file ? ' (' + source.file + ')' : ''}`;
		case 'tailwind':
			return ` \u2192 Tailwind (${source.selector || ''})`;
		case 'stylesheet':
			return ` \u2192 ${source.file || 'stylesheet'}${source.selector ? ' (' + source.selector + ')' : ''}`;
		case 'inherited':
			return ' \u2192 inherited';
		case 'user-agent':
			return ' \u2192 user-agent default';
		default:
			return '';
	}
}
