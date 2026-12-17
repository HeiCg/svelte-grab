<script lang="ts">
	// e2e/freeze-updates.spec.ts (`?freezeUpdates=1`): a ticking UI that
	// `freezeUpdates` holds still while the grab modifier is down. One interval
	// and one requestAnimationFrame loop, both started on mount.
	import { onMount } from 'svelte';

	let ticks = $state(0);
	let frames = $state(0);

	onMount(() => {
		const id = setInterval(() => ticks++, 50);
		let raf = requestAnimationFrame(function loop() {
			frames++;
			raf = requestAnimationFrame(loop);
		});
		return () => {
			clearInterval(id);
			cancelAnimationFrame(raf);
		};
	});
</script>

<p class="fx-freeze" data-testid="fx-freeze-ticker">
	ticks: <span data-testid="fx-freeze-ticks">{ticks}</span>, frames:
	<span data-testid="fx-freeze-frames">{frames}</span>
</p>

<style>
	.fx-freeze {
		color: #4b5563;
		font-size: 14px;
	}
</style>
