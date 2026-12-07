<script>
	const projects = [
		{
			name: 'decafe',
			tags: ['NextJS/TS', 'Flask'],
			header: 'My decaf compiler IR visualizer!',
			description:
				'A control flow graph visualizer for my 6.110 compiler project! Dynamically view the effect of optimizations on the intermediate representation and run the code in a virtual environment.',
			link: 'https://decafe.vishy.lol',
			source: 'https://github.com/vishaalram02/decafe'
		},
		{
			name: 'seamless-chat',
			tags: ['Modal', 'FastAPI', 'SvelteKit/TS'],
			header: 'A multilingual chat room!',
			description:
				"A distributed translation app with with real-time speech-to-speech translation powered by SeamlessM4T-V2. Deployed severless on <a href='https://modal.com' target='_blank'>Modal</a> with H100 GPUs. Check out the <a href='https://modal.com/docs/examples/seamless-chat' target='_blank'>blog post</a>.",
			link: 'https://seamless.modal.chat',
			source: 'https://github.com/modal-labs/seamless-chat'
		},
		{
			name: 'juzi',
			tags: ['SvelteKit/TS', 'Redis', 'Vercel'],
			header: 'An LLM Chinese sentence parser!',
			description:
				'A serverless webapp designed to help you break down Chinese sentences into grammatical components. Each component in the syntax tree presents its own meaning in context to help you understand the overall meaning and structure of the sentence.',
			link: 'https://juzi.vishy.lol',
			source: 'https://github.com/vishaalram02/juzi'
		},
		{
			name: 'pigeon',
			tags: ['React', 'Flask', 'Redis'],
			header: 'A RAG Email Assistant! (HackHarvard 2023)',
			description:
				'A fully functional email client built to automate email workflows. Procures relevant documents from a Redis vector database to generate responses. Built with and currently maintained by the HackMIT dev team.',
			link: 'https://pigeon.hackmit.org',
			source: 'https://github.com/techx/pigeon'
		},
		{
			name: 'qstack',
			tags: ['React/TS', 'Flask', 'Auth0'],
			header: 'A hackathon helpqueue platform!',
			description:
				'A ticket submission platform made for HackMIT 2023. Allows hackers to create tickets with technical issues which mentors can claim and provide assistance.',
			link: 'https://help.hackmit.org',
			source: 'https://github.com/techx/qstack'
		},
		{
			name: 'evil-connections',
			tags: ['SvelteKit/TS'],
			header: '😈 very evil 😈',
			description:
				'A small puzzle for HackMIT Puzzle 2024 inspiried by NYT Games. Find all 8 categories before you run out of guesses!',
			link: 'https://connections.vishy.lol',
			source: 'https://github.com/vishaalram02/connections'
		},
		{
			name: 'vishy.lol',
			tags: ['SvelteKit/JS'],
			header: 'This website ‼️',
			description:
				'Woah where am I? My lightweight personal website powered by Svelte! No unnecessary packages and plugins needed :0',
			link: 'https://vishy.lol',
			source: 'https://github.com/vishaalram02/vishy.lol'
		},
		{
			name: 'blendai',
			tags: ['React/TS', 'Flask', 'Pytorch'],
			header: 'A text-based image editor! (HTN 2022)',
			description:
				"Utilize the blended-diffusion model to selectively edit an image with a prompt. Deployed as a serverless webhook on the cloud using <a target='_blank' href='https://beam.cloud'>Beam</a>.",
			link: 'https://blendai-95173c1b3ebe.herokuapp.com/',
			source: 'https://github.com/vishaalram02/blendai'
		},
		{
			name: 'multimine',
			tags: ['React/JS', 'Express', 'MongoDB', 'SocketIO'],
			header: 'Minesweeper live !! (MIT Weblab 2022)',
			description:
				'My first webapp : ) A realtime multiplayer minesweeper app that allows you to create game lobbies and race against your friends on the same board.',
			link: 'https://multimine.vishy.lol',
			source: 'https://github.com/vishaalram02/multimine'
		}
	];
</script>

<svelte:head>
	<title>projects · Vishaal Ram</title>
</svelte:head>

<main class="page">
	<h1>projects</h1>
	<p class="faint">some things i've worked on for fun or at hackathons.</p>
	<ul class="entries">
		{#each projects as project (project.name)}
			<li>
				<div>
					<header>
						<h2><a href={project.link} target="_blank" rel="noreferrer">{project.name}</a></h2>
						<a class="faint" href={project.source} target="_blank" rel="noreferrer">source</a>
					</header>
					<p>{project.header}</p>
					<!-- eslint-disable-next-line svelte/no-at-html-tags -->
					<p class="faint">{@html project.description}</p>
					<p class="faint tags">{project.tags.join(' · ')}</p>
				</div>
				<a href={project.link} target="_blank" rel="noreferrer" tabindex="-1" aria-hidden="true">
					<img alt="" loading="lazy" src="/images/projects/{project.name}.png" />
				</a>
			</li>
		{/each}
	</ul>
</main>

<style>
	.tags {
		margin-top: 0.4rem;
	}
</style>
