<script lang="ts">
	let count = $state(0);
</script>

<!--
	Rendered inside an open shadow root by ShadowHost. Inline styles: the
	component's scoped CSS goes to the document head, which does not reach
	into a shadow tree.
-->
<div data-testid="fx-shadow-inner" style="padding: 8px; border: 1px dashed #6366f1">
	<button data-testid="fx-shadow-button" onclick={() => count++}>Shadow clicks: {count}</button>
</div>
