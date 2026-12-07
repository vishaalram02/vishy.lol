<script>
	const subjects = [
		{
			name: 'computer science',
			classes: [
				{ name: 'Algorithm Engineering', number: '6.5060' },
				{ name: 'Computer Language Engineering', number: '6.110' },
				{ name: 'Operating Systems Engineering', number: '6.1810' },
				{ name: 'Software Performance Engineering', number: '6.1060' },
				{ name: 'Distributed Systems', number: '6.5800' },
				{ name: 'Computer Systems Engineering', number: '6.1800' },
				{ name: 'Assembly and C', number: '6.1900' },
				{ name: '[Grader] Design and Analysis of Algorithms', number: '6.1220' }
			]
		},
		{
			name: 'math',
			classes: [
				{ name: 'Elliptic Curves', number: '18.783' },
				{ name: 'Algebraic Combinatorics', number: '18.212' },
				{ name: 'Combinatorial Theory', number: '18.217' },
				{ name: 'Statistics for Applications', number: '18.650' },
				{ name: 'Abstract Algebra', number: '18.701' }
			]
		},
		{
			name: 'humanities',
			classes: [
				{ name: 'Calligraphy', number: '21G.111' },
				{ name: 'Taiwan Abroad', number: '21G.S04' },
				{ name: 'Infant and Early Childhood Cognition', number: '9.85' },
				{ name: 'Computational Psycholinguistics', number: '9.19' },
				{ name: 'Introduction to Western Music', number: '21M.011' },
				{ name: 'Dynastic China', number: '21H.151' }
			]
		}
	];
</script>

<svelte:head>
	<title>classes · Vishaal Ram</title>
</svelte:head>

<main class="page">
	<h1>classes</h1>
	<p class="faint">some of my favorite classes.</p>
	{#each subjects as subject (subject.name)}
		<section>
			<h2>{subject.name}</h2>
			<ul>
				{#each subject.classes as course (course.number)}
					<li>
						<span>{course.name}</span>
						<span class="leader"></span>
						<span class="faint">{course.number}</span>
					</li>
				{/each}
			</ul>
		</section>
	{/each}
</main>

<style>
	section {
		margin-top: 3rem;
	}

	h2 {
		margin-bottom: 0.75rem;
		color: var(--accent);
	}

	ul {
		list-style: none;
	}

	li {
		display: flex;
		align-items: baseline;
		gap: 0.75rem;
	}

	/* a dotted rule running from the class to its number, like a contents page */
	.leader {
		flex: 1;
		min-width: 1rem;
		border-bottom: 1px dotted var(--faint);
		opacity: 0.6;
	}
</style>
