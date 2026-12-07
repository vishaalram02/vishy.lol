<script>
	import { resolve } from '$app/paths';
	import { posts } from '#lib/posts/index.js';
</script>

<svelte:head>
	<title>blog · Vishaal Ram</title>
</svelte:head>

<main class="page">
	<h1>blog</h1>
	<ul class="entries">
		{#each posts as post (post.slug)}
			{@const href = resolve('/blog/[post]', { post: post.slug })}
			<li>
				<div>
					<h2><a {href}>{post.title}</a></h2>
					<p class="faint">{post.date} · {post.tags.join(' · ')}</p>
					<p>{post.description}</p>
				</div>
				<a {href} tabindex="-1" aria-hidden="true">
					<img alt="" src="/images/blog/{post.slug}.png" />
				</a>
			</li>
		{/each}
	</ul>
</main>
