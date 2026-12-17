---
'svelte-grab': minor
---

feat: `{#each}` item index, collapsed generic UI components and CSP nonce support.

- Elements rendered by an `{#each}` block report their item: `{#each} item 3 of 10` in the Alt+Click agent text and in `ui_inspect` (`itemIndex` / `itemCount` on the stack entry).
- Generic UI components (shadcn `components/ui/`, bits-ui, melt, Ark UI) collapse into one `… N UI primitives (Button, Slot)` line, and `Component:` names your component (`<SettingsForm> (via <Button>)`). New SvelteGrab / SvelteDevKit prop `genericComponentPatterns` and export `DEFAULT_GENERIC_COMPONENT_PATTERNS`.
- Injected `<style>` tags carry the page's CSP nonce (or the new `nonce` prop), and the `svelte-grab/vite` client script carries Vite's `html.cspNonce`.
