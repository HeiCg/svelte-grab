# Human tools and components

The Svelte components behind the hotkeys, their props, plugins and theming. Back to the [README](../README.md).

## Human tools (hotkeys)

The browser tools behind the hotkeys. They work with or without an agent: copy context to the clipboard, or send it over MCP.

## Tools Overview

svelte-grab ships 7 specialized tools + a unified wrapper:

| Tool                     | Trigger                                                       | What it does                               |
| ------------------------ | ------------------------------------------------------------- | ------------------------------------------ |
| **SvelteGrab**           | Alt+Click                                                     | Component location stack with file:line    |
| **SvelteStateGrab**      | Alt+Shift+Click (Alt+Meta+Click in SvelteDevKit)              | Props, attributes, bound values inspection |
| **SvelteStyleGrab**      | Alt+Ctrl+Click                                                | CSS analysis with source attribution       |
| **SveltePropsTracer**    | Alt+DoubleClick                                               | Component hierarchy trace                  |
| **SvelteA11yReporter**   | Alt+RightClick (Alt+Shift+RightClick in SvelteDevKit) / Alt+A | Accessibility audit with WCAG scoring      |
| **SvelteErrorContext**   | Alt+E                                                         | Console errors/warnings with stack parsing |
| **SvelteRenderProfiler** | Alt+P                                                         | DOM mutation profiling per component       |
| **SvelteDevKit**         | (wrapper)                                                     | All tools in one component                 |

## SvelteGrab — Component Inspector

The core tool. Hold Alt, hover to see file:line tooltips, click to capture the component stack.

### Features

- **Selection mode** — Hold Alt to highlight elements with Svelte metadata
- **Multi-select** — Shift+Alt+Click to select multiple elements
- **Drag selection** — Click+drag in selection mode to box-select elements (point-sampling grid)
- **Editor integration** — Press `O` to open file in VSCode, Cursor, WebStorm, Zed, or Sublime
- **Screenshot capture** — Press `S` to capture element screenshot (requires `html-to-image`)
- **Context menu** — Right-click in selection mode for quick actions
- **Floating toolbar** — Optional draggable toolbar for common actions
- **History** — Tracks last 20 grabs with timestamps, persisted to sessionStorage
- **Arrow navigation** — Use arrow keys in selection mode to walk the component tree
- **Prompt mode** — Type instructions inline and send directly to Claude Code
- **Annotation mode** — Press `N` while selecting to note "change this" on an element or a selection, collect several, then send them as one task (see [Annotation mode](#annotation-mode))
- **Agent relay** — Send selections to Claude Code or other agents via WebSocket
- **MCP integration** — Direct bridge to Claude Code with live connection status
- **Animation freezing** — Pauses CSS animations/transitions during selection for stable captures
- **Pseudo-state preservation** — Freezes :hover/:focus states so you can grab transient UI
- **Session management** — Undo, redo, resume, and retry agent actions from the UI
- **Plugin system** — Extend with custom hooks, actions, and content transforms
- **Keyboard copy** — Cmd+C / Ctrl+C to copy in selection mode

### Props

| Prop                       | Type                                                                 | Default                              | Description                                                                                                                                                                                                                                |
| -------------------------- | -------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `modifier`                 | `'alt' \| 'ctrl' \| 'meta' \| 'shift'`                               | `'alt'`                              | Modifier key to activate                                                                                                                                                                                                                   |
| `activationMode`           | `'hold' \| 'toggle'`                                                 | `'hold'`                             | Hold modifier vs toggle on/off                                                                                                                                                                                                             |
| `autoCopyFormat`           | `'agent' \| 'paths' \| 'none'`                                       | `'agent'`                            | Clipboard format on grab                                                                                                                                                                                                                   |
| `showPopup`                | `boolean`                                                            | `true`                               | Show visual popup                                                                                                                                                                                                                          |
| `includeHtml`              | `boolean`                                                            | `true`                               | Include HTML preview in output                                                                                                                                                                                                             |
| `editor`                   | `'vscode' \| 'cursor' \| 'webstorm' \| 'zed' \| 'sublime' \| 'none'` | `'vscode'`                           | Editor for "Open in Editor"                                                                                                                                                                                                                |
| `enableScreenshot`         | `boolean`                                                            | `true`                               | Enable screenshot capture                                                                                                                                                                                                                  |
| `enableMultiSelect`        | `boolean`                                                            | `true`                               | Enable multi-selection                                                                                                                                                                                                                     |
| `enableDragSelect`         | `boolean`                                                            | `true`                               | Enable drag box selection                                                                                                                                                                                                                  |
| `enableArrowNav`           | `boolean`                                                            | `true`                               | Enable arrow key navigation                                                                                                                                                                                                                |
| `showToolbar`              | `boolean`                                                            | `false`                              | Show floating toolbar                                                                                                                                                                                                                      |
| `showContextMenu`          | `boolean`                                                            | `true`                               | Enable right-click context menu                                                                                                                                                                                                            |
| `maxHistorySize`           | `number`                                                             | `20`                                 | Max grab history entries                                                                                                                                                                                                                   |
| `forceEnable`              | `boolean`                                                            | `false`                              | Force enable if dev detection fails                                                                                                                                                                                                        |
| `theme`                    | `ThemeConfig`                                                        | —                                    | Custom theme colors                                                                                                                                                                                                                        |
| `lightTheme`               | `boolean`                                                            | `false`                              | Use light theme preset                                                                                                                                                                                                                     |
| `plugins`                  | `SvelteGrabPlugin[]`                                                 | `[]`                                 | Registered plugins                                                                                                                                                                                                                         |
| `enableAgentRelay`         | `boolean`                                                            | `false`                              | Enable WebSocket relay                                                                                                                                                                                                                     |
| `agentRelayUrl`            | `string`                                                             | `'ws://localhost:4722'`              | Relay server URL                                                                                                                                                                                                                           |
| `agentId`                  | `string`                                                             | `'claude-code'`                      | Agent identifier                                                                                                                                                                                                                           |
| `enableMcp`                | `boolean`                                                            | `false`                              | Enable MCP bridge to Claude Code                                                                                                                                                                                                           |
| `mcpPort`                  | `number`                                                             | `4723`                               | MCP server port. If the server is not there, the page probes the next 9 ports via `/health`                                                                                                                                                |
| `mcpToken`                 | `string`                                                             | —                                    | Token for an MCP server started with `SVELTE_GRAB_TOKEN` / `--token` (sent as `x-svelte-grab-token` on POSTs, `?token=` on `/events`)                                                                                                      |
| `enableAgentRuntime`       | `boolean`                                                            | `true`                               | With `enableMcp`, let coding agents query the page (`ui_snapshot`, `ui_find`, `ui_inspect`, `ui_wait_for_hmr`, ...) through the MCP server                                                                                                 |
| `freezeAnimations`         | `boolean`                                                            | `true`                               | Freeze CSS animations during selection                                                                                                                                                                                                     |
| `freezePseudoStates`       | `boolean`                                                            | `true`                               | Preserve :hover/:focus states during selection                                                                                                                                                                                             |
| `freezeUpdates`            | `boolean`                                                            | `false`                              | Hold page timers (`setTimeout`, `setInterval`, `requestAnimationFrame`) during selection so a ticking UI stays still. See [Freeze page updates](#freeze-page-updates)                                                                      |
| `enableHistoryPersistence` | `boolean`                                                            | `true`                               | Persist history to sessionStorage                                                                                                                                                                                                          |
| `enablePromptMode`         | `boolean`                                                            | `true`                               | Enable inline prompt overlay                                                                                                                                                                                                               |
| `enableAnnotations`        | `boolean`                                                            | `true`                               | Annotation mode: `N` while selecting (or "Add annotation" in the prompt overlay) stores the hovered element or the current selection with a comment                                                                                        |
| `hotkeys`                  | `'full' \| 'minimal'`                                                | `'full'`                             | Shortcut set. `'minimal'`: only Alt+Click, Shift+Alt+Click, Alt+Drag, Escape and `N`. See [Minimal hotkeys](#minimal-hotkeys)                                                                                                              |
| `reservedModifiers`        | `('ctrl' \| 'meta' \| 'shift')[]`                                    | `[]`                                 | Extra modifiers owned by other tools: an Alt+Click that also holds one is ignored (no grab, popup or multi-select). Shift keeps multi-selecting unless listed. SvelteDevKit sets it for you                                                |
| `genericComponentPatterns` | `(string \| RegExp)[]`                                               | `DEFAULT_GENERIC_COMPONENT_PATTERNS` | File patterns of generic UI components (`/components/ui/`, `/node_modules/`, `/bits-ui/`, `/melt/`, `/@melt-ui/`, `/@ark-ui/`). Their stack entries collapse in the agent output; `[]` turns it off. See [Output Formats](#output-formats) |
| `nonce`                    | `string`                                                             | page nonce                           | CSP nonce for the `<style>` tags svelte-grab injects. Default: read from `meta[property="csp-nonce"]`, then `style[nonce]`, then `script[nonce]`                                                                                           |
| `copyOnKeyboard`           | `boolean`                                                            | `true`                               | Enable Cmd+C / Ctrl+C to copy in selection mode                                                                                                                                                                                            |
| `projectRoot`              | `string`                                                             | `''`                                 | Absolute path to project root (for "Open in Editor"). Not needed with the `svelte-grab/vite` plugin, which provides it                                                                                                                     |
| `showActiveIndicator`      | `boolean`                                                            | `true`                               | Show active indicator badge                                                                                                                                                                                                                |

### Annotation mode

Collect several "change this" notes, then hand them to the agent as one task:

1. Hold Alt and hover an element, or select several (Shift+Alt+Click, Alt+Drag).
2. Press `N` (still holding Alt). An editor opens next to the cursor; you can release Alt and type the comment. Enter adds it as annotation `#1` (Shift+Enter for a new line, Esc cancels). The prompt overlay (Enter while selecting) also has an "Add annotation" button, and the multi-select bar has "Annotate".
3. Annotated elements get a numbered badge. A tray in the bottom-left corner lists the annotations: edit or delete each comment, add one instruction for all of them, or "Clear all".
4. "Send all" copies one agent text to the clipboard (per annotation: `#N`, comment, and each element's ref, component, `file:line` and `ui://` stable key) and, with `enableMcp`, posts it to the MCP server's `/context` endpoint, so `watch_for_grab` / `get_element_context` receive it.

The annotations stay pending for the agent until it reads them with `ui_annotations({ clear: true })` or you clear the tray. `N` was picked because Alt+A already opens the a11y audit in SvelteDevKit.

### Minimal hotkeys

`hotkeys="minimal"` (on SvelteGrab or SvelteDevKit) keeps only the shortcuts that point at UI: Alt+Click (point), Shift+Alt+Click (multi), Alt+Drag (region), Escape and `N` (annotate). Everything else is off: Enter, `O`, `S`, Tab, arrows, Cmd/Ctrl+C, Alt+? and the right-click menu in SvelteGrab; in SvelteDevKit also Alt+Meta+Click (state), Alt+Ctrl+Click (style), Alt+DoubleClick (tracer), Alt+Shift+RightClick / Alt+A (a11y), Alt+E (errors), Alt+P (profiler), Alt+Shift+C and Alt+?. Those tools stay mounted, so error capture keeps running and the MCP runtime can still use their logic. Each tool also takes `enableHotkeys={false}` on its own. The default (`'full'`) is unchanged.

```svelte
<SvelteDevKit enableMcp hotkeys="minimal" />
```

### Freeze page updates

`freezeUpdates` (opt-in, on SvelteGrab or SvelteDevKit) keeps a ticking UI (clock, carousel, polling list) still while you select. Svelte 5 has no public scheduler hook, so it works on the timer globals: while selection mode is on, callbacks from `setTimeout`, `setInterval` and `requestAnimationFrame` are held back and run in order when it ends. Missed interval ticks collapse into one catch-up tick, then the interval keeps going. svelte-grab's own timers are never held, and the page unfreezes by itself after 10 s.

What it cannot freeze: microtasks and promise callbacks, network callbacks (fetch, XHR, WebSocket, EventSource), DOM events, CSS (see `freezeAnimations`) and Svelte's own reactive flush. A state change from any of those still renders. Intervals are caught when they start after SvelteGrab mounts; one started earlier (at module load, before the DevKit) keeps ticking.

```svelte
<SvelteDevKit freezeUpdates />
```

### Output Formats

**Agent format** (default) — optimized for pasting into AI prompts:

```
<button class="btn-primary"> in src/lib/components/Button.svelte:23
  in src/lib/components/Form.svelte:45
  in src/routes/contact/+page.svelte:12
```

Elements rendered by an `{#each}` block say which item they are: `{#each} item 3 of 10` on the each line (`itemIndex` / `itemCount` on the stack entry, 0-based like the block's `i`). `ui_inspect` shows the same.

Generic UI components (shadcn-style `components/ui/`, headless libraries) don't crowd the stack: consecutive entries located in their files become one line, and the `Component:` line names your component:

```
Component: <SettingsForm> (via <Button>)
Component Stack:
  … 2 UI primitives (Button, Slot)
  1. Button (src/lib/SettingsForm.svelte:20)
  2. SettingsForm (src/routes/+page.svelte:4)
```

Change the list with `genericComponentPatterns` (e.g. `[...DEFAULT_GENERIC_COMPONENT_PATTERNS, '/design-system/']`, exported from `svelte-grab`). When every entry is generic the full stack is kept. `ui_inspect` uses the defaults.

**Strict CSP:** the `<style>` tags svelte-grab injects (animation freeze, a11y highlights) carry the page's nonce, or the `nonce` prop. The `svelte-grab/vite` client script carries Vite's `html.cspNonce`.

**Paths format** — simple file:line:column:

```
src/lib/components/Button.svelte:23:5
src/lib/components/Form.svelte:45:3
src/routes/contact/+page.svelte:12:1
```

## SvelteStateGrab — State Inspector

Alt+Shift+Click any element to inspect its component state.

Inside SvelteDevKit the trigger is **Alt+Meta+Click** (Meta = Cmd on macOS, Win on Windows), because Shift+Alt+Click is SvelteGrab's multi-select. DevKit falls back to Alt+Shift+Click when multi-select is off (`enableMultiSelect={false}`) or SvelteGrab is not enabled. Set `stateSecondaryModifier` on SvelteDevKit to pick the modifier yourself.

SvelteDevKit also passes these triggers to SvelteGrab as `reservedModifiers`, so Alt+Meta+Click (state) and Alt+Ctrl+Click (style) open only their own tool instead of also grabbing. Plain Alt+Click and Shift+Alt+Click are unaffected. With `hotkeys="minimal"` nothing is reserved, since those triggers are off.

**Shows:** Props, HTML attributes, data attributes, bound values (form inputs, text content), child component count, and component location.

```svelte
<SvelteStateGrab />
```

| Prop                | Type                          | Default   | Description              |
| ------------------- | ----------------------------- | --------- | ------------------------ |
| `modifier`          | modifier key                  | `'alt'`   | Primary modifier         |
| `secondaryModifier` | `'shift' \| 'ctrl' \| 'meta'` | `'shift'` | Secondary modifier       |
| `maxDepth`          | `number`                      | `3`       | Max object nesting depth |
| `maxStringLength`   | `number`                      | `200`     | Truncate long strings    |

Handles circular references, functions, DOM elements, Maps, and Sets safely.

## SvelteStyleGrab — CSS Inspector

Alt+Ctrl+Click to analyze computed styles with source attribution.

**Detects style sources:** inline styles, Svelte-scoped (`svelte-XXXX`), Tailwind classes, external CSS, inherited, and user-agent defaults. Calculates CSS specificity and identifies overridden properties and conflicts.

```svelte
<SvelteStyleGrab />
```

| Prop                | Type                                                               | Default   | Description              |
| ------------------- | ------------------------------------------------------------------ | --------- | ------------------------ |
| `modifier`          | modifier key                                                       | `'alt'`   | Primary modifier         |
| `secondaryModifier` | `'shift' \| 'ctrl' \| 'meta'`                                      | `'ctrl'`  | Secondary modifier       |
| `showCategories`    | `('box-model' \| 'visual' \| 'typography' \| 'layout' \| 'all')[]` | `['all']` | Which categories to show |

**Categories:** Box Model (width, height, padding, margin, border), Visual (background, color, opacity, shadow), Typography (font, line-height, text-align), Layout (display, position, flex, grid, z-index).

## SveltePropsTracer — Hierarchy Tracer

Alt+DoubleClick to trace the full component hierarchy from any element to root.

Shows the complete tree with file:line locations, depth indicators, and visual connectors. Warns about deep nesting (>5 levels) and suggests using Context API or stores.

Inside SvelteDevKit a double-click starts with an Alt+Click, which SvelteGrab grabs right away (there is no click delay on Alt+Click). DevKit makes SvelteGrab skip the second click (`yieldDoubleClick`) and closes the SvelteGrab popup as soon as the tracer opens (the tracer's `onTrace` callback calls SvelteGrab's `dismiss()`). The first click's grab still lands in the history, and its clipboard copy is replaced by the trace.

```svelte
<SveltePropsTracer />
```

## SvelteA11yReporter — Accessibility Auditor

Alt+RightClick an element to audit it, or Alt+A to audit the entire page.

Inside SvelteDevKit the element audit is **Alt+Shift+RightClick**, because Alt+RightClick is SvelteGrab's selection-mode context menu (Shift+Alt+Click multi-select is left-button only, so the two never meet). DevKit passes Shift to SvelteGrab as `reservedContextMenuModifiers`, so that combo opens only the audit. DevKit keeps plain Alt+RightClick when SvelteGrab or its context menu (`showContextMenu={false}`) is off. Alt+A is unchanged.

**Checks:** WCAG color contrast (AA/AAA), missing alt text, unlabeled form inputs, ARIA attribute validity, heading hierarchy, focus order, and semantic HTML usage. Returns an accessibility score (0-100) with categorized issues (Critical / Warnings / Passes) and fix suggestions with code examples.

```svelte
<SvelteA11yReporter />
```

| Prop                | Type                          | Default | Description                                                                                           |
| ------------------- | ----------------------------- | ------- | ----------------------------------------------------------------------------------------------------- |
| `includeSubtree`    | `boolean`                     | `true`  | Audit child elements too                                                                              |
| `secondaryModifier` | `'shift' \| 'ctrl' \| 'meta'` | none    | Extra modifier the element audit also requires (`'shift'`: Alt+Shift+RightClick). Alt+A is unaffected |

## SvelteErrorContext — Error Capture

Alt+E to view captured errors and warnings.

Intercepts `console.error`, `console.warn`, uncaught exceptions, and unhandled promise rejections. Parses stack traces (Chrome, Firefox, Safari), deduplicates repeated errors, correlates with Svelte components, and detects common error patterns with fix suggestions.

```svelte
<SvelteErrorContext />
```

| Prop                | Type      | Default | Description              |
| ------------------- | --------- | ------- | ------------------------ |
| `maxErrors`         | `number`  | `50`    | Max captured errors      |
| `bufferMinutes`     | `number`  | `5`     | Error retention window   |
| `filterNodeModules` | `boolean` | `true`  | Hide node_modules frames |

## SvelteRenderProfiler — Performance Profiler

Alt+P to start a profiling session (default 10 seconds).

Uses MutationObserver to track DOM mutations, correlates them with Svelte components, and detects render bursts (20+ renders in 1 second). Heat-colored display: green (0-10), orange (10-20), yellow (20-50), red (50+).

```svelte
<SvelteRenderProfiler />
```

| Prop              | Type     | Default | Description                        |
| ----------------- | -------- | ------- | ---------------------------------- |
| `profileDuration` | `number` | `10`    | Profiling duration in seconds      |
| `burstThreshold`  | `number` | `20`    | Renders to trigger burst detection |
| `burstWindow`     | `number` | `1000`  | Burst detection window in ms       |

## SvelteDevKit — All-in-One

Single component that includes all 7 tools. Selectively enable/disable tools:

```svelte
<script>
	import { SvelteDevKit } from 'svelte-grab';
</script>

<!-- All tools enabled by default -->
<SvelteDevKit />

<!-- Only specific tools -->
<SvelteDevKit enabledTools={['grab', 'state', 'a11y']} />

<!-- With Claude Code integration -->
<SvelteDevKit enableMcp />
```

Accepts all SvelteGrab props plus:

| Prop                     | Type                          | Default                                    | Description                                                                                                                                                        |
| ------------------------ | ----------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `enabledTools`           | `DevKitTool[]`                | all tools                                  | Which tools to activate                                                                                                                                            |
| `hotkeys`                | `'full' \| 'minimal'`         | `'full'`                                   | `'minimal'` turns off every tool trigger except Alt+Click, Shift+Alt+Click, Alt+Drag, Escape and `N`; the tools stay mounted ([Minimal hotkeys](#minimal-hotkeys)) |
| `stateSecondaryModifier` | `'shift' \| 'ctrl' \| 'meta'` | `'meta'` with multi-select, else `'shift'` | StateGrab trigger modifier (Alt+Meta+Click by default, so it does not collide with Shift+Alt+Click multi-select)                                                   |
| `styleSecondaryModifier` | `'shift' \| 'ctrl' \| 'meta'` | `'ctrl'`                                   | StyleGrab trigger modifier (Alt+Ctrl+Click)                                                                                                                        |

Available tools: `'grab'`, `'state'`, `'style'`, `'props'`, `'a11y'`, `'errors'`, `'profiler'`

## Primitives (`svelte-grab/primitives`)

Building blocks for a custom picker or overlay, without the components: the same component-stack walk, agent text, freezes and open-in-editor SvelteGrab uses. Dev builds only (they read `__svelte_meta`); under SSR the entry resolves to inert stubs.

```ts
import {
	isSvelteDevMode,
	getElementContext,
	formatElementContext,
	freezePageUpdates,
	openInEditor
} from 'svelte-grab/primitives';

document.addEventListener('click', (event) => {
	if (!event.altKey || !isSvelteDevMode()) return;
	const unfreeze = freezePageUpdates();
	const ctx = getElementContext(event.target as Element);
	console.log(ctx.componentName, ctx.source, ctx.selector); // 'Card', { file, line, column }, 'button[data-testid="buy"]'
	navigator.clipboard.writeText(formatElementContext(ctx));
	if (ctx.source) openInEditor(ctx.source.file, ctx.source.line, ctx.source.column);
	unfreeze();
});
```

Also exported: `getComponentStack(el)`, `findSvelteOwner(el)` (nearest element with a Svelte source location), `freezeAnimations(elements?)` (returns its cleanup) and `isPageUpdatesFrozen()`.

## Plugin System

Extend SvelteGrab with custom hooks, context menu actions, and content transforms.

```typescript
import type { SvelteGrabPlugin } from 'svelte-grab';

const myPlugin: SvelteGrabPlugin = {
	name: 'my-plugin',
	version: '1.0.0',

	hooks: {
		onElementGrab(element, stack) {
			console.log('Grabbed:', element, stack);
		},
		beforeCopy(context) {
			return context.content + '\n// Added by my-plugin';
		}
	},

	actions: [
		{
			id: 'my-action',
			label: 'My Action',
			icon: '...',
			onAction: ({ element, stack }) => {
				/* ... */
			}
		}
	],

	setup(api) {
		// Access the SvelteGrab API
	},

	teardown() {
		// Cleanup
	}
};
```

```svelte
<SvelteGrab plugins={[myPlugin]} />
```

### Available Hooks

| Hook                 | When it fires                                   |
| -------------------- | ----------------------------------------------- |
| `onActivate`         | Selection mode activated                        |
| `onDeactivate`       | Selection mode deactivated                      |
| `onElementHover`     | Element hovered in selection mode               |
| `onElementGrab`      | Element grabbed (clicked)                       |
| `onSelectionChange`  | Multi-selection changes                         |
| `beforeCopy`         | Before clipboard copy (return string to modify) |
| `afterCopy`          | After clipboard copy                            |
| `beforeAgentSend`    | Before sending to agent relay                   |
| `afterAgentResponse` | After agent responds                            |

## Global API

SvelteGrab exposes a programmatic API on `window.__SVELTE_GRAB__`:

```typescript
window.__SVELTE_GRAB__.activate(); // Enable selection mode
window.__SVELTE_GRAB__.deactivate(); // Disable selection mode
window.__SVELTE_GRAB__.toggle(); // Toggle selection mode
window.__SVELTE_GRAB__.isActive(); // Check if active
window.__SVELTE_GRAB__.grab(element); // Get component stack
window.__SVELTE_GRAB__.copyElement(el); // Copy element to clipboard
window.__SVELTE_GRAB__.getHistory(); // Get grab history
window.__SVELTE_GRAB__.getSelectedElements(); // Get multi-selected elements
window.__SVELTE_GRAB__.clearSelection(); // Clear multi-selection
window.__SVELTE_GRAB__.registerPlugin(plugin); // Register a plugin
```

## Keyboard Shortcuts

| Shortcut                 | Action                                                                                                           |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| **Alt+Click**            | Grab component stack                                                                                             |
| **Shift+Alt+Click**      | Multi-select element                                                                                             |
| **Alt+Meta+Click**       | Inspect component state (SvelteDevKit; Meta = Cmd/Win)                                                           |
| **Alt+Shift+Click**      | Inspect component state (standalone SvelteStateGrab)                                                             |
| **Alt+Ctrl+Click**       | Analyze CSS styles                                                                                               |
| **Alt+DoubleClick**      | Trace component hierarchy                                                                                        |
| **Alt+RightClick**       | Audit accessibility (standalone SvelteA11yReporter); in SvelteDevKit, SvelteGrab's context menu (selection mode) |
| **Alt+Shift+RightClick** | Audit accessibility (SvelteDevKit)                                                                               |
| **Alt+A**                | Audit entire page accessibility                                                                                  |
| **Alt+E**                | View captured errors                                                                                             |
| **Alt+P**                | Profile renders                                                                                                  |
| **O**                    | Open in editor (when popup visible)                                                                              |
| **S**                    | Screenshot element (when popup visible)                                                                          |
| **Arrow keys**           | Navigate component tree (selection mode)                                                                         |
| **Tab**                  | Open prompt overlay (selection mode)                                                                             |
| **Cmd/Ctrl+C**           | Copy hovered element (selection mode)                                                                            |
| **N**                    | Annotate the hovered element or the selection (selection mode)                                                   |
| **Cmd/Ctrl+Enter**       | Send prompt to agent                                                                                             |
| **Escape**               | Close popup / exit selection mode                                                                                |

With `hotkeys="minimal"` only Alt+Click, Shift+Alt+Click, Alt+Drag, `N` and Escape remain ([Minimal hotkeys](#minimal-hotkeys)).

## Theming

All tools share the same two-prop theme system:

- **`lightTheme`** — selects the base preset (dark by default, light when `true`)
- **`theme`** — overrides individual colors on top of the chosen preset

```svelte
<!-- Dark theme (default) -->
<SvelteGrab />

<!-- Light theme -->
<SvelteGrab lightTheme />

<!-- Light theme with custom accent -->
<SvelteGrab lightTheme theme={{ accent: '#ff6b35' }} />

<!-- Custom colors on dark base -->
<SvelteGrab
	theme={{
		background: '#0d1117',
		border: '#30363d',
		text: '#c9d1d9',
		accent: '#58a6ff'
	}}
/>
```

Available theme keys: `background`, `border`, `text`, `accent`.

## How It Works

Svelte 5 attaches `__svelte_meta` to DOM elements in development mode containing:

- `loc.file` — Source filename
- `loc.line` — Line number
- `loc.column` — Column number
- `parent` — Link to parent component's metadata

SvelteGrab walks up this metadata tree to build the full component hierarchy. All tools auto-disable in production builds where `__svelte_meta` is absent.

### Shadow DOM and iframes

The tools also reach Svelte elements inside **open shadow roots** (Svelte custom elements, or a component `mount()`ed into a shadow root) and inside **same-origin iframes** (a second Svelte dev app or content written into the frame):

- Alt+Click and the other Alt+Click tools resolve the real element (`event.composedPath()`), and a meta-less node inside a shadow root falls back to the Svelte element hosting it. Listeners are attached to same-origin iframe documents too, including iframes added or navigated later; a frame running its own svelte-grab is left to it. Highlights are offset by the iframe's position.
- `ui_find`, `ui_snapshot`, `ui_inspect` and refs descend into both. `[data-sg-ref]` stays on the element: Playwright's CSS selectors pierce open shadow roots, and for a match inside an iframe `ui_find` adds `frame=<selector>` (use it with `frameLocator`).

Limits: closed shadow roots and cross-origin iframes are not reachable (the browser hides them). Iframes added later inside a shadow root, CSS transforms on iframes, and page-wide audits (Alt+A, `ui_verify` page overflow) stay with the top document.

## Optional Dependencies

| Package                          | Required for                                                   |
| -------------------------------- | -------------------------------------------------------------- |
| `html-to-image`                  | Screenshot capture                                             |
| `ws`                             | Agent relay server                                             |
| `@anthropic-ai/claude-agent-sdk` | Claude Code relay provider                                     |
| `@openai/codex-sdk`              | Codex relay provider                                           |
| `@modelcontextprotocol/sdk`      | MCP protocol transport (stdio/StreamableHTTP)                  |
| `zod`                            | MCP tool schemas (install next to `@modelcontextprotocol/sdk`) |
| `vite`                           | The optional `svelte-grab/vite` plugin                         |
