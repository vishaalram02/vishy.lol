// The whole site is drawn with these inks. `paper` → `depth` is the tonal ramp the
// landscape is shaded along; the rest are spot colours, most of them plumage.
export const themes = {
	day: {
		paper: '#f4ecd8',
		depth: '#232f57',
		text: '#232f57',
		accent: '#f0602c',
		orb: '#f0602c',
		foam: '#fffdf6',
		// the air low over the horizon, and the water at our feet
		haze: '#f3dcc0',
		sea: '#a6b2c6',
		// puffin: white underparts and their shadow, black upperparts and their sheen
		light: '#fffdf6',
		shade: '#c3c2cb',
		dark: '#141a2e',
		sheen: '#3d4a70',
		cheek: '#e8e4dc',
		underwing: '#6f7994',
		// bill: slate base, a pale stripe, orange running to red at the tip
		slate: '#56678d',
		yolk: '#f6cf6b',
		ember: '#d63c28',
		// the leg on the far side, a shade deeper than the accent
		shank: '#de4d29',
		// the colour the low sun lays along whatever faces it
		glow: '#ffae70',
		// northern lights, which only show by night
		aurora: '#7cf2b6'
	},
	night: {
		paper: '#16224a',
		depth: '#04060f',
		text: '#cdd6ee',
		accent: '#f0602c',
		orb: '#eef1fb',
		foam: '#6f81b8',
		haze: '#243467',
		sea: '#0b1330',
		light: '#dfe6f8',
		shade: '#5d6a96',
		dark: '#03040a',
		sheen: '#141c3a',
		cheek: '#b9c3de',
		underwing: '#1d2748',
		slate: '#35436b',
		yolk: '#c7a85f',
		ember: '#a93a2c',
		shank: '#c94c2c',
		glow: '#b9c6ee',
		aurora: '#7cf2b6'
	}
};

const TONES = 7;
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((c, i) => c + (b[i] - c) * t);
const css = (c, alpha = 1) => `rgb(${c.map(Math.round).join(' ')} / ${alpha})`;
const pairs = Object.entries(themes.day).map(([name, hex]) => [
	name,
	rgb(hex),
	rgb(themes.night[name])
]);

/**
 * The inks at a point between day (0) and night (1), as CSS colours.
 * `tone(t)` shades from paper (0) to the deepest rock (7); `clear(name)` is an
 * ink at zero opacity, for gradients that fade out.
 */
export function inks(dusk) {
	const now = Object.fromEntries(pairs.map(([name, a, b]) => [name, mix(a, b, dusk)]));
	const colours = Object.fromEntries(Object.entries(now).map(([name, c]) => [name, css(c)]));
	colours.tone = (t) => css(mix(now.paper, now.depth, t / TONES));
	colours.clear = (name) => css(now[name], 0);
	return colours;
}
