import { error } from '@sveltejs/kit';
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import javascript from 'highlight.js/lib/languages/javascript';
import plaintext from 'highlight.js/lib/languages/plaintext';
import python from 'highlight.js/lib/languages/python';
import xml from 'highlight.js/lib/languages/xml';
import { Marked } from 'marked';
import { markedHighlight } from 'marked-highlight';
import { posts } from '#lib/posts/index.js';

for (const [name, language] of Object.entries({ bash, c, javascript, plaintext, python, xml })) {
	hljs.registerLanguage(name, language);
}

const marked = new Marked(
	markedHighlight({
		langPrefix: 'hljs language-',
		highlight: (code, lang) =>
			hljs.highlight(code, { language: hljs.getLanguage(lang) ? lang : 'plaintext' }).value
	})
);

const sources = import.meta.glob('/src/lib/posts/*.md', {
	eager: true,
	query: '?raw',
	import: 'default'
});

// Posts are rendered to HTML at build time, so the markdown and highlighting
// libraries never reach the browser.
export function load({ params }) {
	const post = posts.find((entry) => entry.slug === params.post);
	if (!post) error(404, 'Not Found');
	return { ...post, html: marked.parse(sources[`/src/lib/posts/${post.slug}.md`]) };
}
