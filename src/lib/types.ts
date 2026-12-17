/**
 * A source location as Svelte reports it in dev metadata.
 */
export interface SvelteSourceLocation {
	file: string;
	line: number;
	column: number;
}

/**
 * Svelte internal metadata attached to elements in dev mode (Svelte >= 5.35.1).
 *
 * `loc` is where the element is written; `parent` is the dev stack (nearest
 * block/component first), `null` at the root.
 */
export interface SvelteMeta {
	loc: SvelteSourceLocation;
	parent: DevStackEntry | null;
}

/**
 * Kind of a dev stack entry. `'component'` marks a component boundary; the
 * others are template blocks. Open-ended so newer Svelte types still type-check.
 */
export type DevStackEntryType =
	'component' | 'if' | 'each' | 'await' | 'key' | 'render' | (string & {});

/**
 * Internal stack entry from Svelte's dev metadata.
 *
 * For `type: 'component'`, `file/line/column` is the USAGE SITE (the parent
 * file where `<Child />` is written) and `componentTag` is the child's tag name.
 */
export interface DevStackEntry {
	type: DevStackEntryType;
	file: string;
	line: number;
	column: number;
	parent: DevStackEntry | null;
	componentTag?: string;
	/** Name of the rendered snippet, on `type: 'render'` entries (Svelte 5.58+). */
	snippetName?: string;
}

/**
 * Processed stack entry with component location info
 */
export interface StackEntry {
	/** `'element'` for the grabbed element, otherwise the dev stack entry type. */
	type: string;
	file: string;
	line: number;
	column: number;
	/**
	 * Component name for this entry: the tag of a component entry, otherwise
	 * the component whose file contains the location.
	 */
	componentName?: string;
	/** Snippet rendered by a `'render'` entry (Svelte 5.58+). */
	snippetName?: string;
	/**
	 * On an `'each'` entry: 0-based position of the grabbed element's item in
	 * the rendered list (the `i` of `{#each items as item, i}`), derived from
	 * the DOM. Absent when it cannot be determined.
	 */
	itemIndex?: number;
	/** On an `'each'` entry: number of rendered items of the block (with `itemIndex`). */
	itemCount?: number;
}

/**
 * History entry for tracking grabbed elements
 */
export interface HistoryEntry {
	timestamp: number;
	stack: StackEntry[];
	htmlPreview: string;
	componentName: string | null;
}

/**
 * Theme configuration for SvelteGrab UI.
 *
 * Use `lightTheme` to select the base preset (dark or light), then use `theme`
 * to override individual colors on top of the chosen preset.
 *
 * Example: `<SvelteGrab lightTheme theme={{ accent: '#ff6b35' }} />`
 */
export interface ThemeConfig {
	background?: string;
	border?: string;
	text?: string;
	accent?: string;
}

/** Shortcut set of SvelteGrab / SvelteDevKit (see `hotkeys`). */
export type HotkeysMode = 'full' | 'minimal';

/**
 * Props for the SvelteGrab component
 */
export interface SvelteGrabProps {
	/** Keyboard modifier to trigger grab. Default: 'alt' */
	modifier?: 'alt' | 'ctrl' | 'meta' | 'shift';
	/** Auto-copy format when element is grabbed */
	autoCopyFormat?: 'agent' | 'paths' | 'none';
	/** Show visual popup. Set to false for clipboard-only mode */
	showPopup?: boolean;
	/** Force enable even if dev detection fails */
	forceEnable?: boolean;
	/** Include HTML preview in output. Default: true */
	includeHtml?: boolean;
	/** Editor to open files in. Default: 'vscode' */
	editor?:
		'vscode' | 'cursor' | 'webstorm' | 'zed' | 'sublime' | 'idea' | 'phpstorm' | 'pycharm' | 'none';
	/** Enable Cmd+C / Ctrl+C to copy in selection mode. Default: true */
	copyOnKeyboard?: boolean;
	/** Enable screenshot capture (requires html-to-image). Default: true */
	enableScreenshot?: boolean;
	/** Skip embedding web fonts in screenshots; faster, but fallback font metrics can overflow and clip text. Default: true */
	screenshotSkipFonts?: boolean;
	/** Pixel ratio for screenshot capture. Defaults to the device pixel ratio. */
	screenshotPixelRatio?: number;
	/** Enable multi-selection mode. Default: true */
	enableMultiSelect?: boolean;
	/** Project root path for opening files in editor. Required for "Open in editor" to work correctly. */
	projectRoot?: string;
	/** Custom theme colors */
	theme?: ThemeConfig;
	/** Use light theme preset. Default: false */
	lightTheme?: boolean;
	/** Show active indicator badge. Default: true */
	showActiveIndicator?: boolean;
	/** Maximum history entries to keep. Default: 20 */
	maxHistorySize?: number;
	/** Plugins to register. Default: [] */
	plugins?: SvelteGrabPlugin[];
	/** Activation mode: 'hold' requires holding modifier, 'toggle' toggles on modifier press. Default: 'hold' */
	activationMode?: 'hold' | 'toggle';
	/** Show floating toolbar. Default: false */
	showToolbar?: boolean;
	/** Show context menu on right-click in selection mode. Default: true */
	showContextMenu?: boolean;
	/** Enable agent relay WebSocket connection. Default: false */
	enableAgentRelay?: boolean;
	/** WebSocket URL for agent relay. Default: 'ws://localhost:4722' */
	agentRelayUrl?: string;
	/** Agent ID to use for relay requests. Default: 'claude-code' */
	agentId?: string;
	/** Enable arrow key navigation in selection mode. Default: true */
	enableArrowNav?: boolean;
	/** Enable click+drag box selection. Default: true */
	enableDragSelect?: boolean;
	/** Enable auto-send to MCP server on grab. Default: false */
	enableMcp?: boolean;
	/**
	 * Port for MCP HTTP server. Default: 4723. If the server is not there (or
	 * another service answers), the page probes `GET /health` on the next 9
	 * ports and uses the first svelte-grab server it finds.
	 */
	mcpPort?: number;
	/**
	 * Token for an MCP server started with `SVELTE_GRAB_TOKEN` / `--token`.
	 * Sent as the `x-svelte-grab-token` header on POSTs and as `?token=` on the
	 * `/events` stream. Default: none
	 */
	mcpToken?: string;
	/**
	 * Let coding agents query this page through the MCP server (`ui_snapshot`,
	 * `ui_find`): the page listens for `runtime-command` events on the server's
	 * SSE stream and stamps `data-sg-ref` on the elements it reports. Only
	 * active together with `enableMcp`, and only in dev builds. Default: true
	 */
	enableAgentRuntime?: boolean;
	/** Freeze CSS animations/transitions while selection mode is active. Default: true */
	freezeAnimations?: boolean;
	/** Freeze :hover/:focus pseudo-states while selection mode is active. Default: true */
	freezePseudoStates?: boolean;
	/**
	 * Hold back page timers while selection mode is active, so a ticking UI does
	 * not change under the cursor: `setTimeout` / `setInterval` callbacks and
	 * `requestAnimationFrame` frames run (in order) when selection ends; missed
	 * interval ticks collapse into one. Cannot freeze microtasks, promises,
	 * network callbacks (fetch/XHR/WebSocket), DOM events or Svelte's own
	 * reactive flush. Unfreezes by itself after 10 s. Default: false
	 */
	freezeUpdates?: boolean;
	/** Persist grab history to sessionStorage for cross-navigation reacquisition. Default: true */
	enableHistoryPersistence?: boolean;
	/** Enable prompt/input mode (Enter key opens textarea for context). Default: true */
	enablePromptMode?: boolean;
	/**
	 * Annotation mode: while selecting, press N (or "Add annotation" in the
	 * prompt overlay) to store the hovered element, or the current multi /
	 * region selection, with a comment as annotation #N. A tray lists them
	 * (edit, delete, clear all, global instruction) and "Send all" copies one
	 * agent text and, with `enableMcp`, posts it to the MCP server. Agents read
	 * them with the `ui_annotations` tool. Default: true
	 */
	enableAnnotations?: boolean;
	/**
	 * Shortcut set. `'full'`: every shortcut (current behavior). `'minimal'`:
	 * only Alt+Click (point), Shift+Alt+Click (multi), Alt+Drag (region),
	 * Escape and N (annotate); Enter (prompt), O, S, Tab, arrows, Cmd/Ctrl+C,
	 * Alt+? and the right-click menu are off. Default: 'full'
	 */
	hotkeys?: HotkeysMode;
	/**
	 * Extra modifiers that belong to other tools. A modifier+click (or
	 * right-click / drag start) that also holds one of these is ignored: no
	 * grab, no popup, no multi-select, no preventDefault, so e.g. Alt+Ctrl+Click
	 * reaches only StyleGrab. Shift keeps multi-selecting unless listed. An
	 * entry equal to `modifier` is ignored. SvelteDevKit sets this from the
	 * StateGrab / StyleGrab triggers in `hotkeys="full"`. Default: []
	 */
	reservedModifiers?: ('ctrl' | 'meta' | 'shift')[];
	/**
	 * Extra modifiers that belong to another tool's right-click trigger, on top
	 * of `reservedModifiers`: a right-click holding one of these opens no
	 * context menu (and is not preventDefault-ed). SvelteDevKit sets `['shift']`
	 * while SvelteA11yReporter's element audit is Alt+Shift+RightClick.
	 * Default: []
	 */
	reservedContextMenuModifiers?: ('ctrl' | 'meta' | 'shift')[];
	/**
	 * Ignore the second click of a double-click (`event.detail >= 2`) so
	 * Modifier+DoubleClick reaches only SveltePropsTracer. The first click still
	 * grabs at once (no click delay); SvelteDevKit then calls `dismiss()` when
	 * the tracer opens. SvelteDevKit sets it while the tracer's trigger is live.
	 * Default: false
	 */
	yieldDoubleClick?: boolean;
	/**
	 * File patterns of generic UI components (shadcn-style `components/ui`,
	 * headless libraries). Stack entries located in these files collapse into
	 * one `… N UI primitives (Button, Slot)` line in the agent output, and the
	 * `Component:` line names the nearest app component (`<SettingsForm> (via
	 * <Button>)`). Strings match as a substring of the path, RegExps with
	 * `test()`. `[]` turns collapsing off. When every entry is generic the full
	 * stack is kept. Default: `DEFAULT_GENERIC_COMPONENT_PATTERNS`
	 * (`/components/ui/`, `/node_modules/`, `/bits-ui/`, `/melt/`,
	 * `/@melt-ui/`, `/@ark-ui/`)
	 */
	genericComponentPatterns?: (string | RegExp)[];
	/**
	 * CSP nonce put on the `<style>` elements svelte-grab injects (animation
	 * freeze, a11y highlights). Default: read from the page
	 * (`meta[property="csp-nonce"]`, then `style[nonce]`, then `script[nonce]`)
	 */
	nonce?: string;
}

// ============================================================
// Svelte-State-Grab Types
// ============================================================

export interface ChildComponentInfo {
	name: string;
	file: string;
	count: number;
}

export interface InspectableStateInstance {
	/** Display label, e.g. `"Counter #2"`. */
	label: string;
	/** 1-based instance number among live instances sharing the name. */
	instance: number;
	/** Snapshot of the values passed to `inspectable()`. */
	values: Record<string, unknown>;
}

export interface ComponentStateInfo {
	componentName: string | null;
	file: string;
	line: number;
	props: Record<string, unknown>;
	attributes: Record<string, string>;
	dataAttributes: Record<string, string>;
	boundValues: Record<string, unknown>;
	/** Values of the first matching `inspectable()` instance (legacy single view). */
	inspectableState?: Record<string, unknown>;
	/** Every matching `inspectable()` instance (one per mounted component instance). */
	inspectableInstances?: InspectableStateInstance[];
	childComponentCount: number;
	childComponents: ChildComponentInfo[];
	elementTag: string;
}

export interface StateSnapshot {
	timestamp: number;
	componentName: string | null;
	file: string;
	state: Record<string, unknown>;
}

export interface StateDiff {
	key: string;
	oldValue: unknown;
	newValue: unknown;
}

export interface SvelteStateGrabProps {
	/** Primary modifier key to activate state inspection. Default: 'alt' */
	modifier?: 'alt' | 'ctrl' | 'meta' | 'shift';
	/** Secondary modifier combined with primary (e.g. Alt+Shift+Click). Default: 'shift'. Different from StyleGrab's 'ctrl' to avoid conflicts. */
	secondaryModifier?: 'shift' | 'ctrl' | 'meta';
	/** Force enable even if Svelte dev metadata is not detected. Default: false */
	forceEnable?: boolean;
	/** Show visual popup with state details. Default: true */
	showPopup?: boolean;
	/** Custom theme color overrides, applied on top of the light/dark preset. */
	theme?: ThemeConfig;
	/** Use the light theme preset instead of dark. Default: false */
	lightTheme?: boolean;
	/** Maximum object nesting depth for serialization. Default: 3 */
	maxDepth?: number;
	/** Maximum string length before truncation. Default: 200 */
	maxStringLength?: number;
	/** Maximum number of state snapshots to keep. Default: 5 */
	maxSnapshots?: number;
	/**
	 * Trigger shortcuts of this tool (Alt+{key}). `false` keeps the tool mounted
	 * (its logic still serves the MCP runtime) but ignores its trigger; Escape
	 * still closes an open popup. SvelteDevKit sets it from `hotkeys`. Default: true
	 */
	enableHotkeys?: boolean;
}

// ============================================================
// Svelte-Style-Grab Types
// ============================================================

export interface StylePropertyInfo {
	name: string;
	value: string;
	source: StyleSource;
	isOverridden: boolean;
}

export interface StyleSource {
	type: 'inline' | 'svelte-scoped' | 'tailwind' | 'stylesheet' | 'user-agent' | 'inherited';
	selector?: string;
	file?: string;
	specificity?: [number, number, number];
}

export interface StyleCategory {
	name: string;
	icon: string;
	properties: StylePropertyInfo[];
}

export interface StyleConflict {
	property: string;
	rules: StyleConflictRule[];
	suggestion?: string;
}

export interface StyleConflictRule {
	selector: string;
	value: string;
	specificity: [number, number, number];
	important: boolean;
	won: boolean;
	source?: string;
}

export interface SvelteStyleGrabProps {
	/** Primary modifier key to activate style inspection. Default: 'alt' */
	modifier?: 'alt' | 'ctrl' | 'meta' | 'shift';
	/** Secondary modifier combined with primary (e.g. Alt+Ctrl+Click). Default: 'ctrl'. Different from StateGrab's 'shift' to avoid conflicts. */
	secondaryModifier?: 'shift' | 'ctrl' | 'meta';
	/** Force enable even if Svelte dev metadata is not detected. Default: false */
	forceEnable?: boolean;
	/** Show visual popup with style analysis. Default: true */
	showPopup?: boolean;
	/** Custom theme color overrides, applied on top of the light/dark preset. */
	theme?: ThemeConfig;
	/** Use the light theme preset instead of dark. Default: false */
	lightTheme?: boolean;
	/** Which CSS categories to display. Default: ['all'] */
	showCategories?: ('box-model' | 'visual' | 'typography' | 'layout' | 'all')[];
	/**
	 * Trigger shortcuts of this tool (Alt+{key}). `false` keeps the tool mounted
	 * (its logic still serves the MCP runtime) but ignores its trigger; Escape
	 * still closes an open popup. SvelteDevKit sets it from `hotkeys`. Default: true
	 */
	enableHotkeys?: boolean;
}

// ============================================================
// Svelte-Props-Tracer Types
// ============================================================

export interface PropTraceNode {
	file: string;
	line: number;
	column: number;
	componentName: string | null;
	/** Component depth (block nodes share the depth of their enclosing node). */
	depth: number;
	/** `'element'` (DOM element), `'component'` (component boundary) or `'block'` (if/each/...). */
	kind?: 'element' | 'component' | 'block';
	/** Dev stack type for block nodes (`'if'`, `'each'`, ...). */
	blockType?: string;
	/** Snippet rendered by a `render` block (Svelte 5.58+). */
	snippetName?: string;
	propsProxy?: Record<string, string>;
}

export interface PropTrace {
	chain: PropTraceNode[];
	elementTag: string;
	elementPreview: string;
}

export interface SveltePropsTracerProps {
	/** Primary modifier key to activate hierarchy tracing. Default: 'alt' */
	modifier?: 'alt' | 'ctrl' | 'meta' | 'shift';
	/** Secondary modifier (unused for PropsTracer, which triggers on DoubleClick). Default: 'shift' */
	secondaryModifier?: 'shift' | 'ctrl' | 'meta';
	/**
	 * Called after Alt+DoubleClick builds a trace. SvelteDevKit uses it to close
	 * the SvelteGrab popup the double-click's first click opened.
	 */
	onTrace?: (trace: PropTrace) => void;
	/** Force enable even if Svelte dev metadata is not detected. Default: false */
	forceEnable?: boolean;
	/** Show visual popup with the component trace. Default: true */
	showPopup?: boolean;
	/** Custom theme color overrides, applied on top of the light/dark preset. */
	theme?: ThemeConfig;
	/** Use the light theme preset instead of dark. Default: false */
	lightTheme?: boolean;
	/**
	 * Trigger shortcuts of this tool (Alt+{key}). `false` keeps the tool mounted
	 * (its logic still serves the MCP runtime) but ignores its trigger; Escape
	 * still closes an open popup. SvelteDevKit sets it from `hotkeys`. Default: true
	 */
	enableHotkeys?: boolean;
}

// ============================================================
// Svelte-A11y-Reporter Types
// ============================================================

export interface A11yIssue {
	severity: 'critical' | 'warning' | 'info';
	rule: string;
	message: string;
	elementHtml: string;
	file?: string;
	line?: number;
	fix: string;
	fixCode?: string;
	why?: string;
	element?: HTMLElement;
}

export interface A11yReport {
	critical: A11yIssue[];
	warnings: A11yIssue[];
	passes: string[];
	score: number;
	elementTag: string;
	file?: string;
	line?: number;
}

export interface SvelteA11yReporterProps {
	/** Primary modifier key to activate accessibility audit. Default: 'alt' */
	modifier?: 'alt' | 'ctrl' | 'meta' | 'shift';
	/**
	 * Extra modifier the element-level audit also requires, e.g. `'shift'` for
	 * Alt+Shift+RightClick. Unset: plain Alt+RightClick. Alt+A (full page) is
	 * unaffected. SvelteDevKit sets `'shift'` while SvelteGrab's selection-mode
	 * context menu (Alt+RightClick) is on. Default: undefined
	 */
	secondaryModifier?: 'shift' | 'ctrl' | 'meta';
	/** Force enable even if Svelte dev metadata is not detected. Default: false */
	forceEnable?: boolean;
	/** Show visual popup with audit results. Default: true */
	showPopup?: boolean;
	/** Custom theme color overrides, applied on top of the light/dark preset. */
	theme?: ThemeConfig;
	/** Use the light theme preset instead of dark. Default: false */
	lightTheme?: boolean;
	/** Also audit child elements within the selected element. Default: true */
	includeSubtree?: boolean;
	/**
	 * Trigger shortcuts of this tool (Alt+{key}). `false` keeps the tool mounted
	 * (its logic still serves the MCP runtime) but ignores its trigger; Escape
	 * still closes an open popup. SvelteDevKit sets it from `hotkeys`. Default: true
	 */
	enableHotkeys?: boolean;
}

// ============================================================
// Svelte-Error-Context Types
// ============================================================

export interface ParsedStackFrame {
	functionName: string;
	file: string;
	line: number;
	column: number;
}

export interface CapturedError {
	id: string;
	type: 'error' | 'warning' | 'unhandled-rejection';
	message: string;
	timestamp: number;
	count: number;
	stack: ParsedStackFrame[];
	svelteFile?: string;
	svelteLine?: number;
	componentName?: string;
	sourceContext?: { lines: { num: number; text: string; isCurrent: boolean }[] };
}

export interface SvelteErrorContextProps {
	/** Primary modifier key to view captured errors. Default: 'alt' */
	modifier?: 'alt' | 'ctrl' | 'meta' | 'shift';
	/** Secondary modifier (errors use Alt+E shortcut). Default: 'shift' */
	secondaryModifier?: 'shift' | 'ctrl' | 'meta';
	/** Force enable even if Svelte dev metadata is not detected. Default: false */
	forceEnable?: boolean;
	/** Show visual popup with error details. Default: true */
	showPopup?: boolean;
	/** Custom theme color overrides, applied on top of the light/dark preset. */
	theme?: ThemeConfig;
	/** Use the light theme preset instead of dark. Default: false */
	lightTheme?: boolean;
	/** Maximum number of errors to capture and retain. Default: 50 */
	maxErrors?: number;
	/** Time window in minutes after which old errors are discarded. Default: 5 */
	bufferMinutes?: number;
	/** Hide stack frames from node_modules for cleaner traces. Default: true */
	filterNodeModules?: boolean;
	/**
	 * Trigger shortcuts of this tool (Alt+{key}). `false` keeps the tool mounted
	 * (its logic still serves the MCP runtime) but ignores its trigger; Escape
	 * still closes an open popup. SvelteDevKit sets it from `hotkeys`. Default: true
	 */
	enableHotkeys?: boolean;
}

// ============================================================
// Svelte-Render-Profiler Types
// ============================================================

export interface RenderEvent {
	componentFile: string;
	componentName: string;
	timestamp: number;
	type: 'mutation' | 'attribute' | 'childList' | 'characterData';
	mutationCount: number;
}

export interface ComponentProfile {
	file: string;
	name: string;
	renderCount: number;
	firstRender: number;
	lastRender: number;
	burstCount: number;
	averageInterval: number;
}

export interface RenderBurst {
	componentName: string;
	file: string;
	count: number;
	startTime: number;
	endTime: number;
	duration: number;
}

export interface SvelteRenderProfilerProps {
	/** Primary modifier key to start profiling. Default: 'alt' */
	modifier?: 'alt' | 'ctrl' | 'meta' | 'shift';
	/** Secondary modifier (profiler uses Alt+P shortcut). Default: 'shift' */
	secondaryModifier?: 'shift' | 'ctrl' | 'meta';
	/** Force enable even if Svelte dev metadata is not detected. Default: false */
	forceEnable?: boolean;
	/** Show visual popup with profiling results. Default: true */
	showPopup?: boolean;
	/** Custom theme color overrides, applied on top of the light/dark preset. */
	theme?: ThemeConfig;
	/** Use the light theme preset instead of dark. Default: false */
	lightTheme?: boolean;
	/** Duration of a profiling session in seconds. Default: 10 */
	profileDuration?: number;
	/** Minimum number of renders in a burst window to trigger burst detection. Default: 20 */
	burstThreshold?: number;
	/** Time window in milliseconds for burst detection. Default: 1000 */
	burstWindow?: number;
	/**
	 * Trigger shortcuts of this tool (Alt+{key}). `false` keeps the tool mounted
	 * (its logic still serves the MCP runtime) but ignores its trigger; Escape
	 * still closes an open popup. SvelteDevKit sets it from `hotkeys`. Default: true
	 */
	enableHotkeys?: boolean;
}

// ============================================================
// SvelteDevKit Types
// ============================================================

export type DevKitTool = 'grab' | 'state' | 'style' | 'props' | 'a11y' | 'errors' | 'profiler';

export interface SvelteDevKitProps {
	modifier?: 'alt' | 'ctrl' | 'meta' | 'shift';
	forceEnable?: boolean;
	theme?: ThemeConfig;
	lightTheme?: boolean;
	enabledTools?: DevKitTool[];
	editor?:
		'vscode' | 'cursor' | 'webstorm' | 'zed' | 'sublime' | 'idea' | 'phpstorm' | 'pycharm' | 'none';
	projectRoot?: string;
	/** Plugins to register. Default: [] */
	plugins?: SvelteGrabPlugin[];
	/** Activation mode: 'hold' requires holding modifier, 'toggle' toggles on modifier press. Default: 'hold' */
	activationMode?: 'hold' | 'toggle';
	/** Show floating toolbar. Default: false */
	showToolbar?: boolean;
	/** Show context menu on right-click in selection mode. Default: true */
	showContextMenu?: boolean;
	/** Enable agent relay WebSocket connection. Default: false */
	enableAgentRelay?: boolean;
	/** WebSocket URL for agent relay. Default: 'ws://localhost:4722' */
	agentRelayUrl?: string;
	/** Agent ID to use for relay requests. Default: 'claude-code' */
	agentId?: string;
	/** Enable arrow key navigation in selection mode. Default: true */
	enableArrowNav?: boolean;
	/** Enable click+drag box selection. Default: true */
	enableDragSelect?: boolean;
	/** Enable auto-send to MCP server on grab. Default: false */
	enableMcp?: boolean;
	/**
	 * Port for MCP HTTP server. Default: 4723. If the server is not there (or
	 * another service answers), the page probes `GET /health` on the next 9
	 * ports and uses the first svelte-grab server it finds.
	 */
	mcpPort?: number;
	/**
	 * Token for an MCP server started with `SVELTE_GRAB_TOKEN` / `--token`.
	 * Sent as the `x-svelte-grab-token` header on POSTs and as `?token=` on the
	 * `/events` stream. Default: none
	 */
	mcpToken?: string;
	/**
	 * Let coding agents query this page through the MCP server (`ui_snapshot`,
	 * `ui_find`): the page listens for `runtime-command` events on the server's
	 * SSE stream and stamps `data-sg-ref` on the elements it reports. Only
	 * active together with `enableMcp`, and only in dev builds. Default: true
	 */
	enableAgentRuntime?: boolean;

	// SvelteGrab props forwarding
	/** Auto-copy format when element is grabbed. Default: 'agent' */
	autoCopyFormat?: 'agent' | 'paths' | 'none';
	/** Show visual popup. Default: true */
	showPopup?: boolean;
	/** Include HTML preview in output. Default: true */
	includeHtml?: boolean;
	/** Enable Cmd+C / Ctrl+C to copy in selection mode. Default: true */
	copyOnKeyboard?: boolean;
	/** Enable screenshot capture (requires html-to-image). Default: true */
	enableScreenshot?: boolean;
	/** Skip embedding web fonts in screenshots; faster, but fallback font metrics can overflow and clip text. Default: true */
	screenshotSkipFonts?: boolean;
	/** Pixel ratio for screenshot capture. Defaults to the device pixel ratio. */
	screenshotPixelRatio?: number;
	/** Enable multi-selection mode. Default: true */
	enableMultiSelect?: boolean;
	/** Show active indicator badge. Default: true */
	showActiveIndicator?: boolean;
	/** Maximum history entries to keep. Default: 20 */
	maxHistorySize?: number;

	// Sub-tool config props
	/**
	 * Secondary modifier for StateGrab. Default: 'meta' (Alt+Meta+Click) when
	 * SvelteGrab is enabled with multi-select, since Shift+Alt+Click is
	 * multi-select; otherwise 'shift' (Alt+Shift+Click, the standalone default).
	 */
	stateSecondaryModifier?: 'shift' | 'ctrl' | 'meta';
	/** Secondary modifier for StyleGrab. Default: 'ctrl' */
	styleSecondaryModifier?: 'shift' | 'ctrl' | 'meta';
	/** Maximum number of state snapshots. Default: 5 */
	maxSnapshots?: number;
	/** Profile duration in seconds. Default: 10 */
	profileDuration?: number;
	/** Minimum mutations to trigger burst detection. Default: 20 */
	burstThreshold?: number;
	/** Time window for burst detection in ms. Default: 1000 */
	burstWindow?: number;
	/** Maximum errors to capture. Default: 50 */
	maxErrors?: number;
	/** Error buffer time in minutes. Default: 5 */
	bufferMinutes?: number;
	/** Filter node_modules from error stacks. Default: true */
	filterNodeModules?: boolean;
	/** Style categories to show. Default: ['all'] */
	showCategories?: ('box-model' | 'visual' | 'typography' | 'layout' | 'all')[];
	/** Include subtree in a11y analysis. Default: true */
	includeSubtree?: boolean;
	/** Freeze CSS animations/transitions while selection mode is active. Default: true */
	freezeAnimations?: boolean;
	/** Freeze :hover/:focus pseudo-states while selection mode is active. Default: true */
	freezePseudoStates?: boolean;
	/**
	 * Hold back page timers while selection mode is active, so a ticking UI does
	 * not change under the cursor: `setTimeout` / `setInterval` callbacks and
	 * `requestAnimationFrame` frames run (in order) when selection ends; missed
	 * interval ticks collapse into one. Cannot freeze microtasks, promises,
	 * network callbacks (fetch/XHR/WebSocket), DOM events or Svelte's own
	 * reactive flush. Unfreezes by itself after 10 s. Default: false
	 */
	freezeUpdates?: boolean;
	/** Persist grab history to sessionStorage. Default: true */
	enableHistoryPersistence?: boolean;
	/** Enable prompt/input mode. Default: true */
	enablePromptMode?: boolean;
	/** Annotation mode in SvelteGrab (N while selecting; see SvelteGrabProps). Default: true */
	enableAnnotations?: boolean;
	/**
	 * Shortcut set. `'full'`: every tool's shortcuts (current behavior).
	 * `'minimal'`: only Alt+Click (point), Shift+Alt+Click (multi), Alt+Drag
	 * (region), Escape and N (annotate). The other tools' triggers (Alt+Meta+
	 * Click state, Alt+Ctrl+Click style, Alt+DoubleClick tracer,
	 * Alt+Shift+RightClick / Alt+A a11y, Alt+E errors, Alt+P profiler) and
	 * DevKit's Alt+Shift+C / Alt+? are off; those tools stay mounted so the MCP
	 * runtime can still use them. In `'full'` mode DevKit keeps the tools apart:
	 * Alt+DoubleClick does not leave a SvelteGrab popup open, and the A11y
	 * element audit is Alt+Shift+RightClick (Alt+RightClick is SvelteGrab's
	 * selection-mode context menu; plain Alt+RightClick when SvelteGrab or its
	 * context menu is off). Default: 'full'
	 */
	hotkeys?: HotkeysMode;
	/** Generic UI component file patterns (see SvelteGrabProps). Default: DEFAULT_GENERIC_COMPONENT_PATTERNS */
	genericComponentPatterns?: (string | RegExp)[];
	/** CSP nonce for injected `<style>` elements (see SvelteGrabProps). Default: read from the page */
	nonce?: string;
}

// ============================================================
// Plugin System Types
// ============================================================

export interface SvelteGrabPlugin {
	/** Unique plugin name */
	name: string;
	/** Plugin version */
	version?: string;
	/** Lifecycle hooks */
	hooks?: PluginHooks;
	/** Context menu actions contributed by this plugin */
	actions?: ContextMenuAction[];
	/** Called when plugin is registered */
	setup?: (api: SvelteGrabAPI) => void;
	/** Called when plugin is unregistered */
	teardown?: () => void;
}

export interface PluginHooks {
	/** Called when SvelteGrab activates */
	onActivate?: () => void;
	/** Called when SvelteGrab deactivates */
	onDeactivate?: () => void;
	/** Called when an element is hovered in selection mode */
	onElementHover?: (element: HTMLElement) => void;
	/** Called when an element is grabbed/clicked */
	onElementGrab?: (element: HTMLElement, stack: StackEntry[]) => void;
	/** Called when elements are selected */
	onSelectionChange?: (elements: HTMLElement[]) => void;
	/** Transform content before copy */
	beforeCopy?: (context: CopyContext) => string | void;
	/** Called after content is copied */
	afterCopy?: (context: CopyContext) => void;
	/** Transform content before sending to agent */
	beforeAgentSend?: (context: AgentContext) => AgentContext | void;
	/** Called after agent response */
	afterAgentResponse?: (response: string) => void;
}

// ============================================================
// Context Menu Types
// ============================================================

export interface ContextMenuAction {
	/** Unique action ID */
	id: string;
	/** Display label */
	label: string;
	/** Icon character/emoji */
	icon?: string;
	/** Keyboard shortcut hint */
	shortcut?: string;
	/** Action handler */
	onAction: (context: ActionContext) => void;
	/** Whether action is visible */
	isVisible?: (context: ActionContext) => boolean;
	/** Whether action is enabled */
	isEnabled?: (context: ActionContext) => boolean;
	/** If true, renders as a divider instead of a button */
	divider?: boolean;
}

export interface ActionContext {
	/** The primary hovered/targeted element */
	element: HTMLElement;
	/** All selected elements */
	selectedElements: HTMLElement[];
	/** Svelte metadata for the element */
	meta: SvelteMeta | null;
	/** Component stack */
	stack: StackEntry[];
}

// ============================================================
// Agent Types
// ============================================================

export interface AgentContext {
	/** Content items to send */
	content: string[];
	/** User prompt text */
	prompt: string;
	/** Number of selected elements */
	selectedCount: number;
}

export interface AgentHistoryEntry {
	/** User prompt text */
	prompt: string;
	/** Content sent with the request */
	content: string[];
	/** Agent result (if completed) */
	result?: string;
	/** Agent error (if failed) */
	error?: string;
	/** Timestamp of the interaction */
	timestamp: number;
}

export interface AgentSession {
	/** Session ID */
	id: string;
	/** Prompts sent in this session */
	prompts: string[];
	/** Results received in this session */
	results: string[];
	/** Errors received in this session */
	errors: string[];
	/** Timestamps for each interaction */
	timestamps: number[];
	/** Current session status */
	status: 'idle' | 'pending' | 'done' | 'error';
}

export interface CopyContext {
	/** Copy format */
	format: 'agent' | 'paths' | 'html';
	/** Elements being copied */
	elements: HTMLElement[];
	/** Formatted content */
	content: string;
}

// ============================================================
// Global API Types
// ============================================================

export interface SvelteGrabAPI {
	/** Activate selection mode */
	activate: () => void;
	/** Deactivate selection mode */
	deactivate: () => void;
	/** Toggle selection mode */
	toggle: () => void;
	/** Check if selection mode is active */
	isActive: () => boolean;
	/** Programmatically grab an element */
	grab: (element: HTMLElement) => StackEntry[];
	/** Copy element info to clipboard */
	copyElement: (element: HTMLElement, format?: 'agent' | 'paths') => Promise<boolean>;
	/** Register a plugin */
	registerPlugin: (plugin: SvelteGrabPlugin) => void;
	/** Get grab history */
	getHistory: () => HistoryEntry[];
	/** Get currently selected elements */
	getSelectedElements: () => HTMLElement[];
	/** Clear current selection */
	clearSelection: () => void;
}
