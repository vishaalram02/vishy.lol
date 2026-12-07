<script>
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
</script>

<svelte:head>
	<title>{page.status} · Vishaal Ram</title>
</svelte:head>

<main class="page">
	<h1>{page.status}</h1>
	<p class="faint">{page.error?.message.toLowerCase()}. this one flew off.</p>
	<p><a href={resolve('/')}>back to the cliff</a></p>
</main>

<style>
	p + p {
		margin-top: 2.5rem;
	}
</style>
