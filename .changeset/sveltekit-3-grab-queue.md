---
'svelte-grab': minor
---

feat: SvelteKit 3 support and a queue for `watch_for_grab`.

- `svelte-grab init` and `sv add svelte-grab` import `dev` from `$app/env` on SvelteKit 3 (`$app/environment` has no types there); Kit 2 projects keep `$app/environment`.
- `svelte-grab/vite` no longer triggers Kit 3's `transform_index_html_unsupported` warning.
- `svelte-grab audit` reads SvelteKit 3 projects: secrets declared `public: true` in `src/env.ts` (no `PUBLIC_` prefix needed) and the `csp` option in `vite.config`. New rule `kit/csrf-check-disabled` for `csrf.checkOrigin: false`. Fix suggestions and the audit skill name the Kit 3 modules.
- `watch_for_grab` queues up to 20 selections sent while the agent is busy and returns them oldest first; before, a new selection replaced an unread one. A cancelled or timed-out wait no longer swallows the next selection. `/health` reports `queuedGrabs`.
- Component stacks name the snippet of a render block, `{@render row()}` (Svelte 5.58+).
