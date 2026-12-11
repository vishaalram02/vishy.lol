<script>
	import { onMount } from 'svelte';
	import { createWorld } from '#lib/scene/world.js';
	import { theme } from '#lib/theme.svelte.js';

	/** The cliff, the sea and the puffins, with the page's words set in the open sky. */
	let { children } = $props();

	let stage;
	let canvas;
	let text;
	let retheme;
	let sun = $state(null); // where the orb is in the picture, once there is one

	onMount(() => {
		const ctx = canvas.getContext('2d');
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		let world;
		// (`?at=2026-06-21T04:00` looks in on the colony at some other time)
		const asked = Date.parse(new URLSearchParams(location.search).get('at') ?? '');
		const shift = Number.isNaN(asked) ? 0 : asked - Date.now();
		let frameRequest;
		let last = performance.now();

		// The landscape is composed for the stage and around the words, so a new
		// size (or a reflow of the text) means a new one.
		function build() {
			const { clientWidth: width, clientHeight: height } = stage;
			const words = {
				right: text.offsetLeft + text.offsetWidth,
				bottom: text.offsetTop + text.offsetHeight
			};
			const same = world?.W === width && world.H === height;
			if (same && world.words.right === words.right && world.words.bottom === words.bottom) return;
			const sharpness = Math.min(devicePixelRatio, 2);
			canvas.width = width * sharpness;
			canvas.height = height * sharpness;
			ctx.setTransform(sharpness, 0, 0, sharpness, 0, 0);
			world = createWorld(width, height, { night: theme.night, words, now: Date.now() + shift });
			sun = world.orb;
			world.draw(ctx);
		}

		function tick(now) {
			frameRequest = requestAnimationFrame(tick);
			let dt = Math.min(0.1, (now - last) / 1000);
			last = now;
			world.setNight(theme.night);
			for (; dt > 1e-4; dt -= 1 / 120) world.step(Math.min(dt, 1 / 120));
			world.draw(ctx);
		}

		const pointAt = (event) => {
			const box = canvas.getBoundingClientRect();
			return [event.clientX - box.left, event.clientY - box.top];
		};
		const move = (event) => world.move(...pointAt(event));
		const leave = () => world.leave();
		function press(event) {
			if (event.target.closest('a, button, .placard')) return;
			world.press(...pointAt(event));
		}

		const resizing = new ResizeObserver(build);
		resizing.observe(stage);
		resizing.observe(text);
		build();

		if (still) {
			retheme = (dark) => {
				if ((world.dusk === 1) === dark) return;
				world = null;
				build();
			};
			return () => resizing.disconnect();
		}

		frameRequest = requestAnimationFrame(tick);
		addEventListener('pointermove', move);
		addEventListener('pointerdown', press);
		document.documentElement.addEventListener('pointerleave', leave);
		return () => {
			cancelAnimationFrame(frameRequest);
			resizing.disconnect();
			removeEventListener('pointermove', move);
			removeEventListener('pointerdown', press);
			document.documentElement.removeEventListener('pointerleave', leave);
		};
	});

	// With motion reduced nothing is animating, so a theme change redraws the still.
	$effect(() => retheme?.(theme.night));
</script>

<div class="stage" bind:this={stage}>
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
	<div class="words" bind:this={text}>
		{@render children()}
	</div>
	<!-- The sun is the switch between day and night: a button laid over it. -->
	{#if sun}
		<button
			class="sun"
			type="button"
			aria-label="switch between day and night"
			style:left="{sun.x - sun.r}px"
			style:top="{sun.y - sun.r}px"
			style:width="{2 * sun.r}px"
			onclick={theme.toggle}
		></button>
	{/if}
	<div class="placard">
		<button type="button" aria-label="about this picture" aria-describedby="placard">
			<svg viewBox="0 0 17 17" fill="none" stroke="currentColor" aria-hidden="true">
				<circle cx="8.5" cy="8.5" r="7" />
				<path d="M8.5 7.75v4.5" stroke-linecap="round" />
				<circle cx="8.5" cy="5.25" r="0.5" fill="currentColor" />
			</svg>
		</button>
		<p id="placard" role="tooltip">
			<span class="title">puffins on a cliff</span>
			inspired by my trip to Iceland hiking the
			<a
				href="https://www.fi.is/en/hiking-trails/trails/view/laugavegur"
				target="_blank"
				rel="noreferrer"
			>
				Laugavegur trail
			</a>
			<span class="made">
				this site was made with
				<span class="pair">
					<a href="https://svelte.dev" target="_blank" rel="noreferrer">svelte</a> ❤️
				</span>
			</span>
		</p>
	</div>
</div>

<style>
	/* Fills the screen, tucked up behind the site header. */
	.stage {
		position: relative;
		min-height: 100svh;
		margin-top: calc(-1 * var(--header));
		overflow: hidden;
	}

	canvas {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}

	.words {
		position: relative;
		max-width: 31rem;
		box-sizing: content-box;
		padding: calc(var(--header) + clamp(1rem, 7vh, 5rem)) var(--gutter) 0;
	}

	/* The picture's title, behind a small mark in the corner of the rock. The mark is
	   set in whole pixels so its thin lines stay sharp. */
	.placard {
		--inset: 20px;
		position: absolute;
		right: var(--inset);
		bottom: var(--inset);
	}

	.sun {
		position: absolute;
		aspect-ratio: 1;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: none;
		cursor: pointer;
		-webkit-tap-highlight-color: transparent;
	}

	.sun:focus-visible {
		outline: 1px solid var(--text);
		outline-offset: 4px;
	}

	.placard button {
		display: block;
		/* a comfortable target around a small mark */
		margin: -12px;
		padding: 12px;
		border: 0;
		background: none;
		color: var(--foam);
		opacity: 0.7;
		transition: opacity 0.2s;
	}

	svg {
		display: block;
		width: 17px;
		height: 17px;
	}

	[role='tooltip'] {
		position: absolute;
		right: 0;
		bottom: calc(100% + 12px);
		width: max-content;
		max-width: min(23rem, 100vw - 2 * var(--inset));
		padding: 0.7rem 0.9rem;
		border: 1px solid var(--rule);
		background: var(--paper);
		color: var(--faint);
		opacity: 0;
		visibility: hidden;
		transition:
			opacity 0.2s,
			visibility 0.2s;
	}

	/* (so that the pointer can cross from the mark onto the card without leaving both) */
	[role='tooltip']::after {
		content: '';
		position: absolute;
		inset: 100% 0 auto;
		height: 14px;
	}

	.title {
		display: block;
		color: var(--text);
	}

	.made {
		display: block;
		margin-top: 0.5rem;
	}

	/* (on a narrow screen the heart goes to the next line with the word, not alone) */
	.pair {
		white-space: nowrap;
	}

	/* The card shows while the pointer or the keyboard is on the mark, and stays
	   while either is on the card itself, so the link in it can be reached. */
	.placard:is(:hover, :focus-within) button {
		opacity: 1;
	}

	.placard:is(:hover, :focus-within) [role='tooltip'] {
		opacity: 1;
		visibility: visible;
	}

	/* On a tall screen the picture goes under the words; leave it room, and let
	   the page grow past the screen if it has to. */
	@media (max-aspect-ratio: 1/1) {
		.stage {
			padding-bottom: 27rem;
		}
	}
</style>
