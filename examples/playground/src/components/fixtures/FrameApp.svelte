<script lang="ts">
	let count = $state(0);
</script>

<!-- Root of the same-origin iframe page (frame.html, e2e/deep-dom.spec.ts). -->
<div class="fx-frame-app" data-testid="fx-frame-app">
	<p class="fx-frame-text" data-testid="fx-frame-text">Inside the same-origin iframe</p>
	<button data-testid="fx-frame-button" onclick={() => count++}>Frame clicks: {count}</button>
</div>

<style>
	.fx-frame-app {
		font-family: ui-sans-serif, system-ui, sans-serif;
		padding: 8px;
	}
	.fx-frame-text {
		margin: 0 0 8px;
	}
</style>
