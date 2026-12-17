<script lang="ts">
	import { mount, unmount } from 'svelte';
	import ShadowInner from './ShadowInner.svelte';

	/**
	 * Attach an open shadow root and mount a Svelte component into it, the way
	 * a Svelte custom element renders. A plain element (no Svelte meta) sits
	 * next to it: grabbing that one falls back to this host's source location.
	 */
	function shadow(node: HTMLElement) {
		const root = node.attachShadow({ mode: 'open' });
		const app = mount(ShadowInner, { target: root });
		const raw = document.createElement('span');
		raw.setAttribute('data-testid', 'fx-shadow-raw');
		raw.style.cssText = 'display:inline-block;margin-top:6px;padding:4px;background:#fef3c7';
		raw.textContent = 'Plain node in the shadow root';
		root.appendChild(raw);
		return {
			destroy() {
				void unmount(app);
			}
		};
	}
</script>

<!-- Open shadow root with Svelte content (e2e/deep-dom.spec.ts). -->
<div class="fx-shadow-host" data-testid="fx-shadow-host" use:shadow></div>
