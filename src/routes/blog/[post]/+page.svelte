<script>
	let { data } = $props();
</script>

<svelte:head>
	<title>{data.title} · Vishaal Ram</title>
</svelte:head>

<main class="page">
	<h1>{data.title}</h1>
	<p class="faint">{data.date} · {data.tags.join(' · ')}</p>
	<article class="prose">
		<!-- eslint-disable-next-line svelte/no-at-html-tags -->
		{@html data.html}
	</article>
</main>

<style>
	/* Long-form reading gets a proportional face; the mono stays for headings and code. */
	.prose {
		margin-top: 2.5rem;
		font-family: var(--sans);
		font-size: 17px;
		line-height: 1.65;
		overflow-wrap: break-word;
	}

	.prose :global {
		h2,
		h3 {
			margin: 2.5em 0 0.75em;
			font-family: var(--mono);
			font-size: 16.5px;
			color: var(--accent);
		}

		p,
		ul,
		ol,
		pre,
		blockquote {
			margin: 0 0 1.25em;
		}

		ul,
		ol {
			padding-left: 1.5em;
		}

		p:has(> img) {
			margin-block: 2em;
		}

		img {
			display: block;
			max-width: 100%;
			margin-inline: auto;
			border: 1px solid var(--rule);
		}

		blockquote {
			padding-left: 1em;
			border-left: 2px solid var(--rule);
			color: var(--faint);
		}

		blockquote > :last-child {
			margin-bottom: 0;
		}

		code {
			font-family: var(--mono);
			font-size: 0.8em;
		}

		:not(pre) > code {
			padding: 0.15em 0.4em;
			background: color-mix(in srgb, var(--text) 9%, var(--paper));
			-webkit-box-decoration-break: clone;
			box-decoration-break: clone;
		}

		pre {
			overflow-x: auto;
			background: color-mix(in srgb, var(--text) 6%, var(--paper));
			line-height: 1.6;
		}

		pre code {
			display: block;
			width: max-content;
			padding: 1.1rem 1.25rem;
			font-size: 13px;
		}

		/* Syntax colours come from the page's own inks, so code follows day and night. */
		.hljs-comment,
		.hljs-meta {
			color: var(--faint);
		}

		.hljs-keyword,
		.hljs-literal,
		.hljs-type,
		.hljs-name {
			color: var(--accent);
		}

		.hljs-string,
		.hljs-number {
			color: color-mix(in srgb, var(--text) 68%, var(--paper));
		}
	}
</style>
