<script lang="ts">
	import { dev } from '$app/env';
	import { page } from '$app/state';
	import { SvelteDevKit } from 'svelte-grab';
	let { children } = $props();

	const mcpPort = $derived(Number(page.url.searchParams.get('mcpPort')) || undefined);
</script>

{@render children()}

{#if dev}
	<SvelteDevKit enableMcp {mcpPort} />
{/if}
