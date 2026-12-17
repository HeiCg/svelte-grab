---
'svelte-grab': minor
---

feat: freeze page updates while selecting, `svelte-grab/primitives`, and a Kit 3 fix for `sv add`.

- New opt-in `freezeUpdates` prop (SvelteGrab and SvelteDevKit): while selection mode is on, page `setTimeout` / `setInterval` / `requestAnimationFrame` callbacks are held back and run in order afterwards (missed interval ticks collapse into one), so a ticking UI stays still under the cursor. svelte-grab's own timers are never held; auto-unfreezes after 10 s. Microtasks, promises, network callbacks and Svelte's reactive flush are not frozen.
- New `svelte-grab/primitives` entry for custom pickers: `getElementContext`, `formatElementContext`, `getComponentStack`, `findSvelteOwner`, `freezeAnimations`, `freezePageUpdates`, `openInEditor`, `isSvelteDevMode` (inert stubs under SSR).
- `npx sv add svelte-grab`: a `@sveltejs/kit` range without a version number (`latest`, `next`, `*`, `x`, `catalog:`, `catalog:<name>`, `workspace:*`) no longer falls back to Kit 2's `$app/environment` on Kit 3 projects: dist-tags count as Kit 3, `catalog:` reads `pnpm-workspace.yaml`, and otherwise the Kit 3 project shape (no `svelte.config.*`, options in `sveltekit({ ... })`) decides.
