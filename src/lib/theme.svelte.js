import { browser } from '$app/env';

// app.html picks the starting theme before first paint; this mirrors and changes it.
let night = $state(browser && document.documentElement.dataset.theme === 'night');

export const theme = {
	get night() {
		return night;
	},
	toggle() {
		night = !night;
		const name = night ? 'night' : 'day';
		document.documentElement.dataset.theme = name;
		localStorage.setItem('theme', name);
	}
};
