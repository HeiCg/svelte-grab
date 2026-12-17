---
'svelte-grab': minor
---

feat: open Shadow DOM and same-origin iframe support.

- Alt+Click (and the StateGrab, StyleGrab, PropsTracer and A11y element triggers) resolve the element inside an open shadow root through `composedPath()` instead of the retargeted host; a meta-less node in a shadow root falls back to its Svelte host.
- The Alt+Click tools listen on same-origin iframe documents (existing, added later or navigated), skipping frames that run their own svelte-grab. Hover, selection and annotation boxes and drag selection are translated by the iframe's position.
- `ui_find` / `ui_snapshot` / `ui_inspect`, refs, stable keys and `ui_verify`'s coverage check descend into open shadow roots and same-origin iframes. `ui_find` reports `frame` for matches inside an iframe; boxes are in the top viewport.
- Persisted grab history selectors chain through shadow hosts and iframes (`host >>> button`); StyleGrab reads the shadow root's or iframe's stylesheets.
- Closed shadow roots and cross-origin iframes stay out of reach.
