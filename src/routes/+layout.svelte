<script>
	import '../app.css';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { themes } from '#lib/palette.js';
	import { theme } from '#lib/theme.svelte.js';

	let { children } = $props();

	const links = [
		{ href: '/projects', name: 'projects' },
		{ href: '/classes', name: 'classes' }
	];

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
	<nav>
		{#each links as link (link.href)}
			<a
				href={resolve(link.href)}
				aria-current={page.url.pathname.startsWith(link.href) ? 'page' : undefined}
			>
				{link.name}
			</a>
		{/each}
		<button class="orb" onclick={theme.toggle} aria-label="switch between day and night"></button>
	</nav>
</header>

{@render children()}

<style>
	header {
		position: relative;
		z-index: 1;
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 2rem;
		height: var(--header);
		padding: 0 var(--gutter);
	}

	nav {
		display: flex;
		align-items: center;
		gap: clamp(1rem, 3vw, 2rem);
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

	/* A small sun by day, a moon by night. */
	.orb {
		width: 11px;
		height: 11px;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: var(--orb);
		cursor: pointer;
		transition: transform 0.2s;
	}

	.orb:hover {
		transform: scale(1.35);
	}
</style>
