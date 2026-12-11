<script>
	import '../app.css';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { themes } from '#lib/palette.js';

	let { children } = $props();

	// The canvas and the page share one set of inks; expose them to CSS.
	const inks = (name) =>
		Object.entries(themes[name])
			.map(([key, value]) => `--${key}:${value}`)
			.join(';');
	const style = `<style>:root{${inks('day')}}:root[data-theme='night']{${inks('night')}}</style>`;
</script>

<svelte:head>
	<title>Vishaal Ram</title>
	<meta name="description" content="Vishaal Ram's personal website!" />
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html style}
</svelte:head>

<header>
	<a class="home" href={resolve('/')} aria-current={page.url.pathname === '/' ? 'page' : undefined}>
		vishy
	</a>
</header>

{@render children()}

<style>
	header {
		position: relative;
		z-index: 1;
		display: flex;
		align-items: center;
		height: var(--header);
		padding: 0 var(--gutter);
	}

	a {
		color: var(--faint);
		text-decoration: none;
	}

	a:hover,
	a[aria-current] {
		color: var(--text);
	}

	.home[aria-current] {
		visibility: hidden;
	}
</style>
