# CLI and static audit

Back to the [README](../README.md).

## Static audit

`npx svelte-grab audit` is a zero-config static security scanner for Svelte and SvelteKit projects. It is the static half of the `ui_security_scan` runtime checks: same finding shape, same mandatory redaction, no extra dependencies (regex plus the Svelte compiler's `parse`, already a peer).

```bash
npx svelte-grab audit                          # text report grouped by severity
npx svelte-grab audit --json                   # JSON report on stdout (for agents)
npx svelte-grab audit --json audit.json --html audit.html
npx svelte-grab audit --ci                     # exit 1 on a confirmed high finding
npx svelte-grab audit --ci --min-severity medium --deps
```

It walks the project (skipping `node_modules`, `dist`, `build`, `.svelte-kit`, `.git`, `coverage`, `.gitignore` matches, test files and files over 1 MB) and runs these rules:

| Rule                                | Severity                                    | Verdict                                | What it flags                                                                                                                                                                                                                                                                   |
| ----------------------------------- | ------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `secrets/client-exposure`           | high (provider keys), medium (other)        | confirmed / needs_validation           | Secret-shaped values (Stripe, AWS, GitHub, OpenAI, Anthropic, Slack, Supabase `service_role`, private keys, ...) in client-reachable code. Server-only code (any `server` path segment such as `$lib/server`, `*.server.*`, `+server.*`, `*.remote.*`) is never client exposure |
| `secrets/hardcoded-server`          | medium / low                                | needs_validation                       | The same secrets hardcoded in server-only or tooling code                                                                                                                                                                                                                       |
| `env/public-secret`                 | high                                        | confirmed                              | Secret-shaped values in `.env*` files (scanned even when gitignored) under `PUBLIC_` / `VITE_` keys or keys declared `public: true` in `src/env.ts` (SvelteKit 3); without a value, secret-named declarations (needs_validation). Supabase `anon` keys are skipped              |
| `svelte/html-non-literal`           | medium                                      | needs_validation                       | `{@html expr}` where `expr` is not a string literal or an obvious sanitizer call                                                                                                                                                                                                |
| `svelte/target-blank-noopener`      | low                                         | confirmed (static href)                | `target="_blank"` to an external URL without `rel="noopener"` / `noreferrer`                                                                                                                                                                                                    |
| `svelte/inline-handler-string`      | low                                         | confirmed                              | `on*="..."` string handlers on DOM elements                                                                                                                                                                                                                                     |
| `kit/load-overexposure`             | medium                                      | needs_validation                       | `+page.server` / `+layout.server` `load` returning (or spreading) a DB row fetched without field selection                                                                                                                                                                      |
| `kit/action-no-auth`                | medium                                      | needs_validation                       | Form actions without an obvious auth check (`locals.user`, `getRequestEvent().locals`, `redirect(30x)`, `error(401/403)`, `requireAuth()`-style helpers)                                                                                                                        |
| `kit/remote-no-auth`                | medium                                      | needs_validation                       | Remote `command(...)` / `form(...)` from `$app/server` without an obvious auth check                                                                                                                                                                                            |
| `kit/csrf-trusted-origins-wildcard` | high                                        | confirmed                              | `csrf.trustedOrigins` containing `'*'`                                                                                                                                                                                                                                          |
| `kit/csrf-check-disabled`           | high                                        | confirmed                              | `csrf.checkOrigin: false`                                                                                                                                                                                                                                                       |
| `kit/csp-missing`                   | low                                         | confirmed                              | No `csp` option (`sveltekit()` in `vite.config` on Kit 3, `kit` in `svelte.config` on Kit 2) and no server file sets `Content-Security-Policy`                                                                                                                                  |
| `js/eval`                           | medium                                      | confirmed                              | `eval(` / `new Function(`                                                                                                                                                                                                                                                       |
| `js/postmessage-no-origin`          | medium                                      | confirmed / needs_validation           | `message` listeners on `window` (or `<svelte:window onmessage>`) whose handler never reads `origin`                                                                                                                                                                             |
| `storage/token-in-web-storage`      | medium (localStorage), low (sessionStorage) | confirmed                              | Tokens written to Web Storage under token-ish keys                                                                                                                                                                                                                              |
| `deps/advisory`                     | npm severity                                | confirmed for `svelte` / `@sveltejs/*` | Only with `--deps`: `npm audit --json` (60 s timeout); skipped with a note otherwise                                                                                                                                                                                            |

Each finding is `{ id, rule, severity, verdict, title, evidence, file, line, column, source, fix }`; `id` is stable across runs. Evidence never contains a full secret (`stripe-secret-key:sk_l…(len 32, sha 3f9a1c)`). The JSON report is validated against a JSON Schema (draft 2020-12) before it is written; print it with `npx svelte-grab audit --schema`. `needs_validation` findings are leads for an agent or a human to confirm or reject; only `confirmed` ones fail `--ci`.

## CLI

```bash
npx svelte-grab <command> [options]
```

| Command                      | Description                                                                                                                                                                                              |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `init`                       | Set up the project for Claude Code and Codex: MCP config, Vite plugin, SvelteDevKit in the root layout, skills, `AGENTS.md` (flags below)                                                                |
| `add <provider>`             | Add an agent provider (claude-code, cursor, copilot, codex)                                                                                                                                              |
| `remove <provider>`          | Remove an agent provider                                                                                                                                                                                 |
| `configure`                  | Interactive configuration (activation key, editor, ports, theme)                                                                                                                                         |
| `relay`                      | Start the WebSocket relay server (maintenance mode)                                                                                                                                                      |
| `mcp`                        | Start the MCP server                                                                                                                                                                                     |
| `skills install\|list\|path` | Install or update the [agent skills](agents.md#agent-skills) in `.claude/skills/` and `.agents/skills/` (`--agents`, `--skills-dir`, `--force`, `--dry-run`), list them, or print the packaged directory |
| `audit`                      | Static security scan (see [Static audit](#static-audit) and the flags below)                                                                                                                             |
| `help`                       | Show help                                                                                                                                                                                                |

### `audit`

| Flag                     | Default | Description                                                                                               |
| ------------------------ | ------- | --------------------------------------------------------------------------------------------------------- |
| `--path <dir>`           | `.`     | Project root to scan                                                                                      |
| `--json [file]`          |         | Write the JSON report to `file`; without a file (or `-`), print JSON to stdout instead of the text report |
| `--html <file>`          |         | Write a single-file HTML report (inline CSS, no external assets)                                          |
| `--ci`                   | off     | No colors; exit code 1 when a `confirmed` finding is at or above `--min-severity`, else 0                 |
| `--min-severity <level>` | `high`  | CI threshold: `high`, `medium` or `low`                                                                   |
| `--deps`                 | off     | Also run `npm audit --json` for dependency advisories                                                     |
| `--schema`               |         | Print the report JSON Schema and exit                                                                     |

Without `--ci` the exit code is 0 whatever the findings; usage errors exit 2. The command wraps a library function, `audit(options)` (`src/cli/audit/index.ts`), that returns the report and never exits the process.

### `init`

| Step                     | What it does                                                                                                                                                                                                                                          | Opt out                                                                                              |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Agents                   | Claude Code and Codex by default; each step below writes only the files of the selected agents ([Agent setup](agents.md#agent-setup)).                                                                                                                | `--agents claude`, `--agents codex`, `--no-codex`                                                    |
| `.mcp.json`              | Claude Code. Merges the `svelte-grab` server (`npx svelte-grab-mcp --stdio`) and the official Svelte MCP (`npx -y @sveltejs/mcp`) into `mcpServers`. Existing entries are never replaced; an invalid file is left alone with an error. Prints a diff. | `--no-mcp-json`, `--no-svelte-mcp` (or `--with-svelte-mcp=false`)                                    |
| `.codex/config.toml`     | Codex. Appends a `[mcp_servers.<name>]` table for each of the same servers it does not find; existing tables and keys are never edited. Prints a diff.                                                                                                | `--no-mcp-json`, `--no-codex`                                                                        |
| Playwright MCP           | Adds a `playwright` entry (`npx -y @playwright/mcp@latest`).                                                                                                                                                                                          | off unless `--with-playwright-mcp`                                                                   |
| `vite.config.(ts\|js)`   | Adds `import { svelteGrab } from 'svelte-grab/vite'` and `svelteGrab()` right after `sveltekit(...)` / `svelte(...)` when the config has a plain `plugins: [...]` array. Any other shape is left untouched and the two lines to add are printed.      | `--no-vite-plugin`                                                                                   |
| Root component           | SvelteKit: `src/routes/+layout.svelte` (created if missing), wrapped in `{#if dev}` from `$app/env` (Kit 3) or `$app/environment` (Kit 2). Vite + Svelte: end of `src/App.svelte`. Skipped when the file already imports `svelte-grab`.               |                                                                                                      |
| Agent skills             | Copies `skills/svelte-grab` and `skills/svelte-grab-audit` into `.claude/skills/` (Claude Code) and `.agents/skills/` (Codex). Identical files are skipped; a file you edited gets the new version next to it as `<file>.new`.                        | `--no-skills`; `--skills-dir <dir>` for one other target; `--force-skills` to overwrite edited files |
| `AGENTS.md`, `CLAUDE.md` | Adds the svelte-grab section to `AGENTS.md` once (created when Codex is selected). Appends a one-line pointer to an existing `CLAUDE.md` that does not import `AGENTS.md`.                                                                            | `--no-agents-md`                                                                                     |
| `enableMcp`              | Set on the injected `<SvelteDevKit />` only when `.mcp.json` or `.codex/config.toml` declares the `svelte-grab` server after the run (added now or already there). With `--no-mcp-json` the page does not try to reach an MCP server.                 |                                                                                                      |

`init` also lists the dev dependencies still missing from `package.json` (`svelte-grab`, plus `@modelcontextprotocol/sdk` and `zod` when MCP is configured) with the install command for your package manager. `--dry-run` prints every diff and writes nothing. Running it again changes nothing.

```bash
npx svelte-grab init                     # Claude Code + Codex: MCP config, Vite plugin, layout, skills
npx svelte-grab init --dry-run           # Preview changes without writing
npx svelte-grab init --agents claude     # Claude Code only (or --agents codex)
npx svelte-grab init --with-playwright-mcp --no-vite-plugin
npx svelte-grab skills install           # Update the skills (both agents) after an upgrade
npx svelte-grab add cursor               # Add Cursor agent provider
npx svelte-grab remove copilot           # Remove Copilot provider
npx svelte-grab configure                # Interactive configuration
npx svelte-grab relay --provider=cursor  # Start relay with Cursor provider
npx svelte-grab mcp --stdio              # Start MCP server for Claude Code
npx svelte-grab audit --ci --html audit.html  # Static security scan for CI
```
