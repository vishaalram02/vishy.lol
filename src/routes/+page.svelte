<script>
	import { resolve } from '$app/paths';
	import Scene from '#lib/Scene.svelte';
</script>

<Scene>
	<main>
		<h1>hi, i'm vishy.</h1>
		<p>
			i left <a href={resolve('/classes')}>MIT</a> and now i'm building
			<a href="https://polarbrowser.com" target="_blank" rel="noreferrer">Polar</a>, where i think
			about what work will look like a year from now. i'm interested in human-centered systems and
			technology.
		</p>
		<p>
			before that i worked on RL infra at
			<a href="https://fundamentalresearchlabs.com" target="_blank" rel="noreferrer">FRL</a>,
			serverless compute at
			<a href="https://www.modal.com/" target="_blank" rel="noreferrer">Modal</a>, and execution
			infra at <a href="https://drw.com" target="_blank" rel="noreferrer">DRW</a>.
		</p>
		<p>
			here are some <a href={resolve('/projects')}>things</a> i've made. otherwise i'm
			<a href="https://www.strava.com/athletes/107723971" target="_blank" rel="noreferrer">
				biking
			</a>,
			<a
				href="https://www.goodreads.com/user/show/135129343-vishaal-ram"
				target="_blank"
				rel="noreferrer"
			>
				reading
			</a>, listening to
			<a
				href="https://open.spotify.com/user/b1xck719vtjwh2saj01gxftku"
				target="_blank"
				rel="noreferrer"
			>
				music
			</a>, or playing volleyball.
		</p>
		<p class="faint">
			<a href="https://x.com/vishy1027" target="_blank" rel="noreferrer">x</a> ·
			<a href="https://www.linkedin.com/in/vishaal-ram-3a7503146/" target="_blank" rel="noreferrer">
				linkedin
			</a>
			· <a href="https://github.com/vishaalram02" target="_blank" rel="noreferrer">github</a>
		</p>
	</main>
</Scene>

<style>
	main {
		display: grid;
		gap: 1.1rem;
	}

	h1 {
		margin-bottom: 0.3rem;
	}
</style>
