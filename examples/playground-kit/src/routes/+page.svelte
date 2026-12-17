<script lang="ts">
	const fruits = ['Apple', 'Pear'];
</script>

<h1>SvelteKit 3</h1>

{#snippet row(name: string)}
	<li>{name}</li>
{/snippet}

<ul>
	{#each fruits as fruit (fruit)}
		{@render row(fruit)}
	{/each}
</ul>
