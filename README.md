# svelte-grab

[![version](https://img.shields.io/npm/v/svelte-grab?style=flat&colorA=000000&colorB=000000)](https://npmjs.com/package/svelte-grab)
[![downloads](https://img.shields.io/npm/dt/svelte-grab.svg?style=flat&colorA=000000&colorB=000000)](https://npmjs.com/package/svelte-grab)

Give coding agents eyes into your Svelte app.

svelte-grab runs inside your Svelte 5 app in dev and answers your coding agent over MCP. For any element on the page it gives the component, the `file:line` to edit, the props, state, styles and accessibility. After the edit, it checks that the page still looks right. The agent stops grepping for "the button in the header" and goes straight to `src/lib/Header.svelte:42`.

## Quick Start

Run this at your project root:

```bash
npx sv add svelte-grab
```

Or, without `sv`:

```bash
npm install -D svelte-grab @modelcontextprotocol/sdk zod
npx svelte-grab init
```

Both set up Claude Code and Codex: the MCP config (svelte-grab plus the official Svelte MCP), the Vite plugin, `<SvelteDevKit enableMcp />` in your layout and the agent skills. Then start the dev server, open the app and start your agent.

## How It Works

The agent queries the live page itself:

```
ui_snapshot -> ui_find -> ui_inspect -> (edit) -> ui_wait_for_hmr -> ui_verify
```

```
> ui_find { "text": "Save" }
e14 button "Save" Button src/lib/components/Button.svelte:11 box=612,388 96x36

> ui_component_impact { "ref": "e14" }
<Button> used 6 times on this page, imported by 3 files.
Prefer a prop at the usage site src/routes/settings/SettingsCard.svelte:27.

  (agent edits SettingsCard.svelte:27)

> ui_wait_for_hmr { "files": ["SettingsCard.svelte"] }
HMR update applied: src/routes/settings/SettingsCard.svelte (e14 -> e52)

> ui_verify { "ref": "e52" }
PASS visible, overflow, console, a11y, contrast 7.1:1

(output shortened)
```

You can also point instead of describing: hold **Alt**, click an element, type an instruction and press **Cmd+Enter**. The agent gets it through `watch_for_grab`:

```
<button class="btn-primary"> in src/lib/components/Header.svelte:42
  in src/routes/+layout.svelte:15

User instruction: Make this button bigger and change the color to blue
```

Without an agent, Alt+Click copies the same context to the clipboard.

## Tools

| Tool                                    | What it answers                                                |
| --------------------------------------- | -------------------------------------------------------------- |
| `ui_snapshot`, `ui_find`                | What is on the page, and which component and file rendered it  |
| `ui_inspect`                            | Props, state, matched CSS with its source, layout, a11y        |
| `ui_component_impact`                   | Is it safe to edit this shared component                       |
| `ui_wait_for_hmr`, `ui_verify`          | Did the edit land, and does the element still look right       |
| `ui_profile`, `ui_network`              | Which components re-render, what a screen loads and from where |
| `ui_security_scan`, `svelte-grab audit` | Leaked secrets, unsafe cookies and headers, public env vars    |
| `ui_perf_metrics`, `ui_leak_check`      | Chrome counters and detached-node leaks (with `--cdp`)         |
| `watch_for_grab`, `ui_annotations`      | What the human pointed at, with their instruction              |

Every element comes with a `[data-sg-ref="eN"]` locator, so Playwright MCP or chrome-devtools MCP can click or screenshot it. Shadow DOM (open) and same-origin iframes are supported.

## Manual Installation

```bash
npm install -D svelte-grab @modelcontextprotocol/sdk zod
```

Add the Vite plugin (optional; it adds HMR events, the module graph and open-in-editor):

```ts
// vite.config.ts
import { sveltekit } from '@sveltejs/kit/vite';
import { svelteGrab } from 'svelte-grab/vite';

export default { plugins: [sveltekit(), svelteGrab()] };
```

Mount the dev kit in `src/routes/+layout.svelte` (or `src/App.svelte`):

```svelte
<script>
	import { dev } from '$app/env'; // '$app/environment' on SvelteKit 2
	import { SvelteDevKit } from 'svelte-grab';
	let { children } = $props();
</script>

{@render children()}
{#if dev}<SvelteDevKit enableMcp />{/if}
```

Register the MCP server in `.mcp.json`:

```json
{ "mcpServers": { "svelte-grab": { "command": "npx", "args": ["svelte-grab-mcp", "--stdio"] } } }
```

## Build your own

Build a custom picker from `svelte-grab/primitives`:

```ts
import { getElementContext, formatElementContext, openInEditor } from 'svelte-grab/primitives';

document.addEventListener('click', (event) => {
	if (!event.altKey) return;
	const ctx = getElementContext(event.target as Element);
	navigator.clipboard.writeText(formatElementContext(ctx));
	if (ctx.source) openInEditor(ctx.source.file, ctx.source.line, ctx.source.column);
});
```

## Docs

- [Coding agents](docs/agents.md): setup, every MCP tool, skills, Playwright MCP, Vite plugin
- [Human tools](docs/components.md): hotkeys, components and props, plugins, theming, primitives
- [CLI and static audit](docs/cli.md)
- [Security](docs/security.md): the MCP server is loopback-only, with an Origin allowlist and an optional token
- [Agent runtime spec](docs/agent-runtime-spec.md) and the [relay](docs/relay.md) (maintenance mode)

## Requirements

Svelte 5.35.1+, Node.js 22.12+ for the CLI and MCP server. Dev builds only: every tool turns itself off in production.

## Contributing

See the [Contributing Guide](CONTRIBUTING.md).

## License

MIT
