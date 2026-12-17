# svelte-grab for coding agents

Setup, MCP tools, skills and how svelte-grab works with other MCP servers. Back to the [README](../README.md).

## Setup

`init` sets the project up for Claude Code and OpenAI Codex at once ([what it writes for each](#agent-setup)): it writes or merges the MCP config (`.mcp.json` and `.codex/config.toml`: the `svelte-grab` server, plus the official Svelte MCP), adds `svelteGrab()` from `svelte-grab/vite` to your Vite config, puts `<SvelteDevKit enableMcp />` in `src/routes/+layout.svelte` (or `src/App.svelte`), gated by `dev`, copies the [agent skills](#agent-skills) into `.claude/skills/` and `.agents/skills/` and adds a short svelte-grab section to `AGENTS.md`. It never replaces existing entries, shows a diff of what it changes and is safe to run twice. With [`sv`](https://svelte.dev/docs/cli), `npx sv add svelte-grab` does the same, and also adds `svelte-grab` (plus `@modelcontextprotocol/sdk` and `zod` when it writes `.mcp.json`) as dev dependencies, so step 1 is not needed. The add-on ships inside the `svelte-grab` package (`svelte-grab/sv`) and asks:

| Option          | Default | Question                                                                                                |
| --------------- | ------- | ------------------------------------------------------------------------------------------------------- |
| `mcpJson`       | `yes`   | Write the MCP config (`.mcp.json`; `.codex/config.toml` for Codex) so your agent starts the MCP server? |
| `svelteMcp`     | `yes`   | Also add the official Svelte MCP? (asked only with `mcpJson`)                                           |
| `playwrightMcp` | `no`    | Also add Playwright MCP? (asked only with `mcpJson`)                                                    |
| `vitePlugin`    | `yes`   | Add the svelte-grab Vite plugin?                                                                        |
| `skills`        | `yes`   | Install the svelte-grab agent skills into `.claude/skills/` (and `.agents/skills/` with `codex`)?       |
| `codex`         | `yes`   | Also set up OpenAI Codex (`.codex/config.toml`, skills in `.agents/skills/`, `AGENTS.md` section)?      |

Skip the prompts with `npx sv add svelte-grab="playwrightMcp:yes+skills:no"` (`codex:no` for Claude Code only). Running it twice changes nothing. When `@sveltejs/kit` has no version number (`latest`, `next`, `*`, `catalog:`, `workspace:*`), it reads the pnpm catalog or the project shape to pick `$app/env` (Kit 3) over `$app/environment`. What it cannot do (a Vite config it cannot edit safely, skill files a newer version no longer ships) is listed in the next steps.

The resulting `.mcp.json`:

```json
{
	"mcpServers": {
		"svelte-grab": { "type": "stdio", "command": "npx", "args": ["svelte-grab-mcp", "--stdio"] },
		"svelte": { "type": "stdio", "command": "npx", "args": ["-y", "@sveltejs/mcp"] }
	}
}
```

Add `--with-playwright-mcp` for a `playwright` entry (`npx -y @playwright/mcp@latest`). Codex gets the same servers in `.codex/config.toml`. Another client? See [Agent setup](#agent-setup).

## Works with Playwright MCP / chrome-devtools MCP

svelte-grab knows Svelte; browser drivers know the browser. Use both. Every element svelte-grab reports is stamped with `data-sg-ref`, so a ref becomes a locator for the other tool:

```
ui_find { "component": "Card" }          ->  e12 article "Pro plan" Card src/lib/Card.svelte:4
locator for Playwright / chrome-devtools ->  [data-sg-ref="e12"]
```

```js
// Anywhere Playwright code runs (a test, a script, or Playwright MCP's code tool):
await page.locator('[data-sg-ref="e12"]').click(); // real, trusted click
await page.locator('[data-sg-ref="e12"]').screenshot({ path: 'card.png' });

// chrome-devtools MCP evaluate_script / Playwright MCP browser_evaluate:
() => document.querySelector('[data-sg-ref="e12"]').getBoundingClientRect();
```

Tools that click by their own snapshot ids (chrome-devtools MCP `click { uid }`, Playwright MCP `browser_click { ref }`) need the id from their snapshot; svelte-grab gives the role and accessible name (`article "Pro plan"`) to match it.

Refs live as long as the element. After a re-render or HMR, pass the old ref to a `ui_*` tool (or call `ui_wait_for_hmr`): it is re-resolved by its stable key (`ui://<file>:<line>:<col>#<Component>...`) and the new `eN` is reported.

| Need                                                                       | Use                                          |
| -------------------------------------------------------------------------- | -------------------------------------------- |
| Real (trusted) clicks, typing, drag, file upload                           | Playwright MCP / chrome-devtools MCP         |
| Screenshots, visual diffs, several viewports or devices                    | Playwright MCP / chrome-devtools MCP         |
| Network requests, performance traces, Lighthouse                           | chrome-devtools MCP                          |
| Which component and file rendered this, and where it is used               | svelte-grab (`ui_find`, `ui_inspect`)        |
| Props, `$state` (via `inspectable()`), matched CSS rules with their source | svelte-grab (`ui_inspect`)                   |
| Did my edit land, and is the element still fine                            | svelte-grab (`ui_wait_for_hmr`, `ui_verify`) |
| Is it safe to edit this shared component                                   | svelte-grab (`ui_component_impact`)          |

`npx svelte-grab init --with-playwright-mcp` adds Playwright MCP to `.mcp.json` next to svelte-grab.

## Pairs with the official Svelte MCP (`@sveltejs/mcp`)

The [official Svelte MCP](https://svelte.dev/docs/mcp) works on code: it serves the Svelte and SvelteKit docs and runs `svelte-autofixer` on components the agent writes. svelte-grab works on the running page: what rendered, where it came from, and how it looks after the change. They do not overlap, which is why `init` adds both to `.mcp.json` (`--no-svelte-mcp` to skip it). A typical split: svelte-grab finds `SettingsCard.svelte:27` and verifies the result; the Svelte MCP answers "how do snippets work" and checks the edited component before it is saved.

## Agent skills

svelte-grab ships two [Agent Skills](https://docs.claude.com/en/docs/claude-code/skills) in the npm package (`skills/`), so the agent knows the workflow without you explaining it:

| Skill               | Use it for                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `svelte-grab`       | The core loop: `ui_snapshot -> ui_find -> ui_inspect -> ui_component_impact -> edit -> ui_wait_for_hmr -> ui_verify -> ui_profile`, refs as `[data-sg-ref]` locators for Playwright / chrome-devtools MCP, annotations, which tool when.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `svelte-grab-audit` | "Security audit", "performance audit", "what does screen X load", "is anything leaking credentials", "why is this page slow", "memory leak". A phased, per-screen workflow (recon with `npx svelte-grab audit`, then `ui_network({ reload: true })`, `ui_security_scan`, `ui_profile`, `ui_verify` and, in CDP mode, `ui_perf_metrics` / `ui_leak_check`), validation rules (`confirmed` needs reproduction evidence, `needs_validation` names the missing fact, secrets stay redacted), default budgets (50 requests, 1.5 MB, 10 third-party per screen) and three supporting files: `CHECKLIST.md` (security and performance checklists, each item mapped to the tool that checks it and its pass criteria), `REPORT-TEMPLATE.md` and `finding-schema.json`. |

Ways to get them:

- **`npx svelte-grab init`** copies both into `.claude/skills/` (Claude Code) and `.agents/skills/` (Codex) by default. `--agents claude` or `--agents codex` for one of them, `--skills-dir <dir>` for a single other directory, `--no-skills` to skip. `AGENTS.md` gets a short svelte-grab section pointing at them (see [Agent setup](#agent-setup)).
- **`npx svelte-grab skills install`** reinstalls or updates them after an upgrade (`--agents`, `--skills-dir`, `--dry-run`, `--force`). A file you edited is never overwritten: the new version is written next to it as `<file>.new` (or pass `--force` / `init --force-skills`). `svelte-grab skills list` shows what the package ships and, per file, its state in your project (`new`, `up to date`, `will update`, `edited by you`; `--skills-dir` to look elsewhere); `svelte-grab skills path` prints the packaged folder.
- **The [Skills CLI](https://github.com/vercel-labs/skills)**, straight from GitHub: `npx skills add HeiCg/svelte-grab --skill svelte-grab-audit` (or `--skill svelte-grab`).
- **`npx sv add svelte-grab`** installs them too (`skills` option, default yes).
- **MCP prompts**, zero install, any MCP client: the svelte-grab server exposes `svelte-grab-loop`, `security-audit` (optional `screen` / `url` arguments) and `performance-audit` (optional `screen`). Each returns the skill workflow with the matching checklist inlined (in Claude Code: `/mcp__svelte-grab__security-audit`).
- **Claude Code plugin**: this repo is a plugin marketplace (`.claude-plugin/`) with a `svelte-grab` plugin that bundles both skills and the MCP server (`npx svelte-grab-mcp --stdio`, so `svelte-grab` must be installed in the project): `/plugin marketplace add HeiCg/svelte-grab`, then `/plugin install svelte-grab@svelte-grab`.

Upgrades: every install writes `.svelte-grab-skills.json` in each skills folder, recording the svelte-grab version and a SHA-256 of each file as installed. After you upgrade svelte-grab, rerunning `skills install` (or `init`, or `sv add`) replaces in place every skill file you have not touched since (its hash still matches) and only falls back to `<file>.new` for files you edited. Files a newer version no longer ships are deleted when unedited and left alone (with a note) when edited; `sv add` cannot delete files, so it lists them for you instead. Without that manifest (skills installed before it existed, or a deleted manifest), a file that differs from the packaged version is treated as edited, as before. Keep the manifest under version control with the skills.

There is deliberately no `postinstall` script that drops the skills into your project: install-time scripts are a supply-chain risk and modern package managers block them by default, so installing them is always an explicit command.

The audit workflow takes ideas from [cloudflare/security-audit-skill](https://github.com/cloudflare/security-audit-skill) (phased audit, verified findings with `confirmed` / `needs_validation` verdicts, a JSON schema for findings) and [adnxy/rnsec](https://github.com/adnxy/rnsec) (zero-config, framework-specific static rules with JSON/HTML reports). To learn how HTTP traffic and its security headers look on the wire, [dstotijn/hetty](https://github.com/dstotijn/hetty) (an HTTP toolkit for security research) is a good companion; svelte-grab does not integrate it.

## Agent setup

One command, no manual steps: `npx svelte-grab init` (or `npx sv add svelte-grab`) configures Claude Code and OpenAI Codex together. Every agent that speaks MCP also gets the workflow from the server itself.

| What                       | Claude Code                                                      | Codex                                                                     | Any MCP client                                                           |
| -------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| MCP server config          | `.mcp.json` (`mcpServers`; approve the project servers on start) | `.codex/config.toml` (`[mcp_servers.svelte-grab]`; trusted projects only) | Copy the entry: `command` `npx`, `args` `["svelte-grab-mcp", "--stdio"]` |
| Skills                     | `.claude/skills/svelte-grab*/`                                   | `.agents/skills/svelte-grab*/`                                            | MCP prompts `svelte-grab-loop`, `security-audit`, `performance-audit`    |
| Project instructions       | One-line pointer appended to an existing `CLAUDE.md`             | svelte-grab section in `AGENTS.md` (created if missing)                   |                                                                          |
| Operating guide on connect | MCP server instructions                                          | MCP server instructions                                                   | MCP server instructions, for clients that load them                      |

Details:

- **MCP server instructions.** The `svelte-grab` server sends a short operating guide in its MCP `initialize` result: what svelte-grab is, the loop (`ui_snapshot -> ui_find -> ui_inspect -> ui_component_impact -> edit -> ui_wait_for_hmr -> ui_verify -> ui_profile`), ref locators for Playwright / chrome-devtools MCP, annotations and `watch_for_grab`, the audit tools, "open the app in dev first" and "secrets stay redacted". Claude Code and Codex load it into the agent's context as soon as the server connects, so the agent knows the workflow even with no skill or instruction file. It stays under 2048 characters, where Claude Code truncates server instructions.
- **`.codex/config.toml`.** Codex reads a project `.codex/config.toml` only after you trust the project (it asks on first run). `init` only appends the `[mcp_servers.<name>]` tables it does not find (each marked `# added by svelte-grab`) and never edits existing tables or keys. The `npx -y` servers get `startup_timeout_sec = 30` for their first download. Check with `codex mcp list`. For a global setup instead, `codex mcp add svelte-grab -- npx svelte-grab-mcp --stdio` writes `~/.codex/config.toml`; `init` never writes to your home directory.
- **`AGENTS.md`.** Codex reads it; Claude Code reads it only when the project has no `CLAUDE.md`. The svelte-grab section (what it is, where the skills are, the loop in five lines) is added once, behind a `<!-- svelte-grab-skills -->` marker. Without Codex, an existing `AGENTS.md` still gets the section, but a missing one is not created.
- **`CLAUDE.md`.** Never created. If it exists and does not import `@AGENTS.md`, one line pointing at the svelte-grab section and `.claude/skills/svelte-grab/SKILL.md` is appended once (`<!-- svelte-grab -->` marker).

Opting out:

| Flag (`init`)                       | Effect                                                                   |
| ----------------------------------- | ------------------------------------------------------------------------ |
| `--agents claude` (or `--no-codex`) | Claude Code only: no `.codex/`, no `.agents/skills/`, no new `AGENTS.md` |
| `--agents codex`                    | Codex only: no `.mcp.json`, no `.claude/skills/`, `CLAUDE.md` untouched  |
| `--no-mcp-json`                     | No MCP config for any agent (and no `enableMcp` in the layout)           |
| `--no-skills`                       | No skills (the `AGENTS.md` section then points at the MCP prompt)        |
| `--no-agents-md`                    | `AGENTS.md` and `CLAUDE.md` untouched                                    |

`svelte-grab skills install` takes the same `--agents`, `--no-codex` and `--no-agents-md`. In the `sv` add-on, answer `codex: no` for Claude Code only.

Other agents (not written by `init`): add the same server to their MCP config by hand. Cursor reads `.cursor/mcp.json` in the `.mcp.json` format (`{ "mcpServers": { "svelte-grab": { "command": "npx", "args": ["svelte-grab-mcp", "--stdio"] } } }`); VS Code reads `.vscode/mcp.json` under `servers`. For skills, point `--skills-dir` at the folder your agent reads.

## Human handoff: Alt+Click + prompt

When you would rather point than describe: Alt+Click an element, type the instruction in the overlay and press Cmd+Enter. With `<SvelteDevKit enableMcp />` mounted and the agent waiting on `watch_for_grab`, it receives the component stack, an HTML preview and your instruction:

```
<button class="btn-primary"> in src/lib/components/Header.svelte:42
  in src/routes/+layout.svelte:15

User instruction: Make this button bigger and change the color to blue
```

In Claude Code, say "use watch_for_grab to listen for my selections". Selections sent while the agent is busy are queued (up to 20) and returned oldest first. The overlay shows a green dot while the agent is listening and a red one when it is not. For several changes at once, use [annotation mode](components.md#annotation-mode) and let the agent read them with `ui_annotations`.

The WebSocket [Agent Relay](relay.md#agent-relay-websocket) (`svelte-grab relay`) is in maintenance mode: still supported, but new integrations should use MCP.

## MCP server reference

The recommended way to connect svelte-grab to Claude Code (and any other MCP client). `npx svelte-grab init` writes the config below into `.mcp.json` for you. The agent queries the page itself with the `ui_*` tools; the human can also hand over a selection with `watch_for_grab`, as described here.

### Tools

| Tool                   | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `watch_for_grab`       | **Blocks** until the user sends context from the browser. Returns component stack, HTML preview, and the user's instruction. Call in a loop for continuous interaction: grabs sent meanwhile are queued, oldest first.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `get_element_context`  | Returns the last grabbed context immediately (non-blocking). Context is cleared after reading.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `get_a11y_report`      | Returns the last accessibility audit from SvelteA11yReporter.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `get_style_context`    | Returns the last CSS analysis from SvelteStyleGrab.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `get_error_context`    | Returns captured console errors from SvelteErrorContext.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `get_profiler_report`  | Returns render profiling data from SvelteRenderProfiler.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `undo_last_action`     | Returns an undo instruction with the original context.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `get_session_history`  | Returns recent interactions (up to 20) with timestamps and prompts.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `list_available_tools` | Lists which tools have data available and when it was captured.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `ui_tabs`              | Lists connected browser tabs (`tabId`, url, title, focused, lastSeen, active). `ui_*` tools target the active tab (last focused, else most recently seen) unless given `tabId`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `ui_snapshot`          | Compact tree of the live UI: only elements with Svelte metadata or an a11y role/name, one line each (`eN <role/tag> "<name>" <Component> <file:line>`). Args: `scope`, `detail`, `maxNodes`, `tabId`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `ui_find`              | Finds elements by `text`, `role`, `name`, `component`, `file` or `selector` (plus `limit`, `tabId`). Returns refs with stable key, component, source, role, name, box and visibility.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `ui_inspect`           | The heavy, on-demand context for one element (`ref`: `eN` or `ui://` key). Sections COMPONENT, SOURCE, STACK, PROPS/ATTRIBUTES, STATE, LAYOUT (box, overflow, visibility), STYLES (matched rules with source, Tailwind/scoped detection), A11Y (role, name, contrast, issues) and USAGE (other instances with refs). Args: `ref`, `include` (subset of `stack`, `props`, `state`, `styles`, `layout`, `a11y`, `usage`; default all), `tabId`. Text is capped at ~8000 chars. Use `ui_snapshot`/`ui_find` first.                                                                                                                                                                                                                                                                                |
| `ui_annotations`       | The human's pending annotations ([Annotation mode](components.md#annotation-mode)): `{ annotations: [{ id, comment, refs: [{ ref, stableKey, component, source }], createdAt }], instruction }` plus the same as text. Refs are re-resolved (rebound by stable key after a re-render, `stale` when gone) and work with `ui_inspect`. Args: `clear` (mark them consumed; the tray empties), `tabId`.                                                                                                                                                                                                                                                                                                                                                                                            |
| `ui_wait_for_hmr`      | Call right after editing a file. Waits for the Vite HMR update (or full reload) touching `files` (suffix match; any update when omitted), lets the DOM settle, re-resolves every ref and returns `{ status, updated, errors, rebound: [{from,to}], lost, kept, consoleErrors, source }`. Args: `files`, `timeoutMs` (default 15000, max 55000), `since` (epoch ms, also accepts an update that already happened, from the last 20), `tabId`.                                                                                                                                                                                                                                                                                                                                                   |
| `ui_verify`            | Call after `ui_wait_for_hmr`. PASS/WARN/FAIL checks on one element: `visible` (rendered, in viewport, not covered; names the coverer), `overflow` (clipped or spilling content, page-level horizontal overflow), `console` (errors FAIL, warnings WARN since `since`, else the last HMR update), `a11y` (element-level checks), `contrast` (below 3:1 FAIL, below WCAG AA WARN). Text starts with the verdict line; `structuredContent` is `{ verdict, checks: [{ check, status, summary, details }] }`. Args: `ref`, `checks` (default all), `since`, `tabId`.                                                                                                                                                                                                                                |
| `ui_component_impact`  | Call before editing a component that may be shared, with a ref to any element it renders. Returns the definition file, instances on the page grouped by usage site, variants (instances grouped by root classes), importers from the Vite module graph (needs `svelte-grab/vite`, else "unknown") and a recommendation: edit the component for a single usage, else prefer a prop/variant or a local class at the usage site. Args: `ref`, `tabId`.                                                                                                                                                                                                                                                                                                                                            |
| `ui_profile`           | Records which components mutate the DOM for `durationMs` (default 3000, max 30000), optionally while performing an in-page `action` (`{ ref, type: "click"\|"input"\|"scroll", value?, repeat? }`, `isTrusted=false`). Verdict `HOT <Component> N mutations in Xs (burst xK)` or `QUIET`, then per component mutations, mutations/sec, bursts, kinds and the top mutated elements as refs, plus FPS and long frames. Scope with `component` or `ref`. See [Profiling with ui_profile](#profiling-with-ui_profile).                                                                                                                                                                                                                                                                             |
| `ui_perf_metrics`      | CDP mode only (see [CDP mode](#cdp-mode-ui_perf_metrics-and-ui_leak_check)). Reads `Memory.getDOMCounters` + `Performance.getMetrics` of the tab before and after an optional in-page `action` (`{ ref, type, value? }`, or `ref` alone for a click) and a settle (2 frames + `waitMs`, default 300): Nodes, JSEventListeners, Documents, JSHeapUsedSize, LayoutCount, RecalcStyleCount, ScriptDuration, TaskDuration. First line lists the changed counters, then a before/after/delta table. Without `--cdp` it returns an error saying how to enable it. Args: `action`, `ref`, `waitMs`, `tabId`.                                                                                                                                                                                          |
| `ui_leak_check`        | Runs `actions` (or one `action`) `iterations` times (default 5, max 20), e.g. `[open, close]` on a modal toggle. The page records a WeakRef + source of every Svelte element removed meanwhile; with `--cdp` the server forces GC before and after, so whatever is still alive and detached is retained: `LEAK? <Component> <file:line> retains N detached nodes (~N/iteration)`, plus growth of Nodes, JSEventListeners and JSHeapUsedSize per iteration. Verdict `LEAK SUSPECTED`, `NO LEAK DETECTED` or `INCONCLUSIVE` (always without `--cdp`: no forced GC). Args: `actions`, `action`, `iterations`, `waitMs`, `tabId`.                                                                                                                                                                  |
| `ui_network`           | What a screen loads: fetch, XHR, sendBeacon, WebSocket, EventSource and (from resource timing) scripts, CSS, images and fonts, each with its initiator (`file:line` and component of the app code that made it) and tags for SvelteKit `__data.json` / remote-function calls. Text: totals (count, bytes, by type, first- vs third-party), origins, duplicates, slowest 5, sequential chains, failed requests, one line per request. `reload: true` reloads the tab, waits for it to reconnect plus `waitMs` (default 2000) and reports the initial load. URLs are always redacted (`kind:abcd…(len N, sha xxxxxx)`); bodies only with `includeBodies` (same-origin JSON, redacted, 2 KB). Args: `reload`, `waitMs`, `since`, `filter` (`origin`, `type`, `status`), `includeBodies`, `tabId`. |
| `ui_security_scan`     | Runtime security checks, findings `{ id, check, severity, verdict, title, evidence, source?, fix }` grouped by severity: secrets in URLs and credential headers/bodies sent to third parties (from the `ui_network` buffer), JWTs/keys in Web Storage, JS-readable auth cookies, secrets on `window`, sensitive fields in SvelteKit serialized data, secret-shaped `VITE_`/`PUBLIC_` env values, response headers (CSP, nosniff, Referrer-Policy, frame-ancestors, HSTS; info on a localhost dev server), `{@html}`-style inline handlers, `target=_blank` without `rel=noopener`, mixed content. Evidence is always redacted. Args: `checks`, `tabId`.                                                                                                                                        |

The `ui_*` tools query the page live: the app must be open in dev with `<SvelteGrab/>` mounted (otherwise they return "No browser tab connected"). Refs are stamped on elements as `data-sg-ref`, so `[data-sg-ref="e12"]` works as a locator in Playwright MCP or chrome-devtools MCP for real clicks and screenshots.

### Agent runtime (page side)

With `enableMcp` (and `enableAgentRuntime`, on by default), the page also answers agent queries relayed by the MCP server: it listens for `runtime-command` events on `/events`, announces itself with `POST /runtime/hello` (on connect, focus/blur/visibility change and every 15s) and replies with `POST /runtime/result`. Dev builds only; it stays off when Svelte dev metadata is absent.

- `ui_snapshot` returns an indented outline of the page, one line per element with Svelte source info or a useful role/name: `e12 button "Save" Button src/lib/Button.svelte:11`.
- `ui_find` locates elements by `text`, `role`, `name`, `component`, `file` or `selector`.
- `ui_inspect` returns the full context of one ref: component, source, stack, props/attributes, `inspectable()` state, layout, matched styles, accessibility and other instances of the same component. A stale ref is re-resolved by its stable key and reported as rebound.
- `ui_annotations` returns the annotations collected in the page tray, with their refs registered so `ui_inspect` and `[data-sg-ref]` work on them.
- Every reported element gets a session ref (`e12`) stamped as `data-sg-ref`, so other tools (Playwright MCP, chrome-devtools-mcp) can act on it with the locator `[data-sg-ref="e12"]`. Each result also carries a stable key (`ui://<file>:<line>:<col>#<Component>[role=..,name=..][i]`) that re-resolves after re-renders.

Set `enableAgentRuntime={false}` to keep the MCP bridge without the runtime.

### Profiling with `ui_profile`

Call `ui_profile` after `ui_verify` to check that a change did not make a component hot. Svelte 5 has no component re-renders, so it counts DOM mutations attributed to the component whose markup changed (the same tracker as Alt+P, in its own headless session, so a human profiling run is not disturbed). svelte-grab's own UI and `data-sg-ref` stamps are ignored. With `action`, the click/input/scroll runs `repeat` times spread evenly over the window (run i at `i * durationMs / repeat`). A component is HOT when it has a burst: 20+ mutation batches within 1s. Long frames come from `long-animation-frame` (else `longtask`, else omitted with a note).

```
HOT HotFixture 95 mutations in 1.5s (burst x1)
ui_profile 1.5s, scope: page, action: click e1 x1 (isTrusted=false)
COMPONENTS by mutations (2 of 2):
  HotFixture 95 mutations, 63.1/s, 1 burst, 95 batches [characterData 95] src/components/fixtures/HotFixture.svelte
    top: e2 span.fx-hot-count src/components/fixtures/HotFixture.svelte:25 x94; e1 button.fx-hot-toggle src/components/fixtures/HotFixture.svelte:22 x1
  QuietTicker 1 mutation, 0.7/s, 0 bursts, 1 batch [characterData 1] src/components/fixtures/QuietTicker.svelte
FPS avg 120, min 120 (1 whole-second sample)
LONG FRAMES 0 (long-animation-frame, > 50ms)
```

### CDP mode: `ui_perf_metrics` and `ui_leak_check`

Some numbers only the browser has: DOM node and event listener counts, heap size, layout and style recalc counts, and a forced garbage collection to tell a real leak from garbage that was simply not collected yet. svelte-grab can read them over the Chrome DevTools Protocol (CDP). It is **off by default** and needs two things:

```bash
# 1. Chrome (or Chromium) with a debugging port on loopback. Recent Chrome requires a
#    non-default profile directory for remote debugging.
chrome --remote-debugging-port=9222 --user-data-dir=/tmp/svelte-grab-chrome

# 2. The MCP server pointed at it (flag or env var; loopback hosts only)
npx svelte-grab-mcp --cdp=http://127.0.0.1:9222
SVELTE_GRAB_CDP=http://127.0.0.1:9222 npx svelte-grab-mcp --stdio
```

Open the app in that Chrome window. The server talks to the page target whose URL matches the active runtime tab (`ui_tabs`), using Node's built-in `WebSocket` (Node 22+, no extra dependency). A URL whose host is not `127.0.0.1`, `localhost` or `[::1]` is rejected at startup.

- `ui_perf_metrics({ action: { ref, type: "click" } })` measures one interaction: counters before, the in-page action, 2 frames + `waitMs`, counters after.
- `ui_leak_check({ actions: [{ ref: openRef, type: "click" }, { ref: closeRef, type: "click" }], iterations: 5 })` mounts and unmounts a component 5 times. A component that keeps its elements (a module-level array, a store, a closure in a `window` listener that is never removed) shows up as retained detached nodes after GC, grouped by the root of each detached subtree:

```
LEAK SUSPECTED: 5 iterations of [click e1 -> click e2], forced GC via CDP
LEAK? LeakyFixture src/components/fixtures/LeakyFixture.svelte:23 retains 30 detached nodes (~6/iteration)
LEAK? +5 JS event listeners after GC (~1/iteration): a listener added on mount is not removed on destroy
COUNTERS after forced GC (baseline -> after, growth per iteration):
  Nodes             943 -> 1023       +80 (~16/iteration)
  JSEventListeners  70 -> 75          +5 (~1/iteration)
  JSHeapUsedSize    5.8 MB -> 6.0 MB  +182.4 KB (~36.5 KB/iteration)
PAGE TRACKING: 30 Svelte elements removed during the run, 30 still alive and detached after GC
```

Without `--cdp`, `ui_perf_metrics` returns an error with these instructions, and `ui_leak_check` still runs the page-side tracking but answers `INCONCLUSIVE (no forced GC; enable --cdp)`, listing the alive elements only as unconfirmed candidates.

**A CDP port gives full control of that browser** (every tab, cookies, script execution). Only start Chrome with `--remote-debugging-port` on a throwaway profile, never bind it to a non-loopback address and never expose it. See [Security](security.md#security).

### Vite plugin (`svelte-grab/vite`)

Optional, dev server only (`apply: 'serve'`; production builds never see it). Add it after your framework plugin:

```ts
// vite.config.ts (SvelteKit)
import { sveltekit } from '@sveltejs/kit/vite';
import { svelteGrab } from 'svelte-grab/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [sveltekit(), svelteGrab()]
});
```

```ts
// vite.config.ts (plain Vite + Svelte)
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { svelteGrab } from 'svelte-grab/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [svelte(), svelteGrab()]
});
```

What it adds:

- **HMR bridge.** A small client module forwards Vite's HMR events (`vite:beforeUpdate`, `vite:afterUpdate`, `vite:beforeFullReload`, `vite:error`) to the page as `svelte-grab:hmr` window events. It is injected into `index.html` and into every app module that imports `svelte-grab` (SvelteKit renders its own HTML). `ui_wait_for_hmr` uses `import.meta.hot` directly when Vite provides it (it does in every setup we tested, see below) and falls back to the bridge; without either it falls back to watching DOM mutations (`source: "heuristic"`, no file list).
- **Module-graph importers.** `GET /__svelte-grab/importers?file=Card.svelte` returns `{ found, matches, importers: [{ file, url }] }` from Vite's module graph (path, root-relative path or suffix). Same-origin requests only (cross-origin `Origin` / `Sec-Fetch-Site` get a 403).
- **Open in editor.** The client sets `window.__SVELTE_GRAB_VITE__ = { version, root, ... }`. SvelteGrab then opens files through Vite's built-in `/__open-in-editor` (launch-editor, which picks up the running editor or `LAUNCH_EDITOR`) with the real project root, and falls back to the `editor` deep link if that request fails. `projectRoot` is no longer needed.

Options: `svelteGrab({ hmrBridge: false, importers: false })` turns each part off.

`ui_wait_for_hmr` works without the plugin too: Vite injects `import.meta.hot` into svelte-grab's modules both when the package is pre-bundled by `optimizeDeps` (the default) and when it is excluded and served from `node_modules` (checked with Vite 6 + vite-plugin-svelte 5 and Vite 8 + vite-plugin-svelte 7).

### HTTP Endpoints

The MCP server also exposes HTTP endpoints (available in both stdio and HTTP modes):

| Method | Path              | Description                                                                                     |
| ------ | ----------------- | ----------------------------------------------------------------------------------------------- |
| `GET`  | `/health`         | Health check with server identity and agent status (no Origin/token check)                      |
| `GET`  | `/events`         | SSE stream for real-time browser status updates                                                 |
| `POST` | `/context`        | Receive context from browser                                                                    |
| `POST` | `/runtime/hello`  | Browser tab registration and heartbeat for the `ui_*` tools                                     |
| `POST` | `/runtime/result` | Browser tab answer to a `runtime-command` SSE event                                             |
| `POST` | `/mcp`            | MCP protocol endpoint (stateless Streamable HTTP; served in HTTP mode and by the stdio sidecar) |

POST bodies are capped at 2 MB. A larger body gets a `413 {"error":"Request body too large"}` response and the connection is closed.

### Port fallback and server identity

The server listens on `4723` by default (`--port=<n>` to change it). If that port is busy it tries the next ones, up to 10 ports in total (`4723`-`4732` by default), and logs the port it picked on stderr:

```
[svelte-grab mcp] Port 4723 was in use, using 4724 instead. The page finds it by probing GET /health on 4723-4732; pass mcpPort=4724 ...
```

The page follows the fallback on its own. It checks `GET /health` on `mcpPort` first; when nothing answers there, or another service does, it probes the next 9 ports and uses the first one whose `service` is `svelte-grab-mcp`, logging the port it picked in the browser console. The result is cached for the page load. Passing the port directly skips the probe:

```svelte
<SvelteGrab enableMcp mcpPort={4724} />
```

`GET /health` identifies the server, so you (or a script) can check what is answering on a port:

```json
{
	"status": "ok",
	"service": "svelte-grab-mcp",
	"version": "1.4.2",
	"port": 4724,
	"preferredPort": 4723,
	"portFallback": true,
	"hasContext": false,
	"agentWatching": false,
	"watcherCount": 0,
	"sseClients": 0
}
```

The range is exported from `svelte-grab/mcp` as `DEFAULT_MCP_PORT`, `MCP_PORT_RANGE_SIZE`, `MCP_PORT_RANGE_END` and `MCP_SERVICE_ID`.

### Alternative: HTTP mode

If you prefer not to use stdio, start the MCP server as a standalone HTTP process:

```bash
npx svelte-grab mcp
npx svelte-grab mcp --port=4723
```

Then configure Claude Code to connect via HTTP:

```json
{
	"mcpServers": {
		"svelte-grab": {
			"type": "url",
			"url": "http://localhost:4723/mcp"
		}
	}
}
```

### Programmatic usage

```typescript
import { startMcpServer } from 'svelte-grab/mcp';

// HTTP mode
const server = await startMcpServer({ port: 4723 });

// Stdio mode (for direct agent integration)
await startMcpServer({ stdio: true });
```
