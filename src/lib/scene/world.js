import { inks, themes } from '../palette.js';
import { createColony } from './colony.js';
import { buildLandscape } from './landscape.js';
import { drawPuffin, traceShadow } from './puffin.js';
import { clamp, mulberry32, noise, smooth } from './rand.js';

const { sin, cos, abs, hypot, exp, PI } = Math;

// Safari paints a gradient at next to no opacity (a hundred-thousandth, say) as
// solid white. Nothing fainter than this is worth drawing anyway.
const FAINT = 0.004;

// We look across the water at a low angle: anything lying on it is this much as
// deep, to the eye, as it is wide.
const LIE = 0.36;

/** One viewport's worth of cliff, sea and puffins, drawn as flat vector shapes. */
export function createWorld(W, H, { seed = 4, night = false, words, now = Date.now() } = {}) {
	const land = buildLandscape(W, H, seed, words);
	const colony = createColony(land, { night, now });
	const { u, horizon, orb } = land;
	const sea = H - horizon;
	// The picture keeps the time of day it is opened at: the swell, the lights and
	// what passes through are wherever that hour has them.
	let time = (now / 1000) % 3600;
	let dusk = night ? 1 : 0; // 0 is day, 1 is night
	let dark = night;

	// The pointer, for the grass, which leans the way it has lately been moving.
	const pointer = { x: -1e4, y: -1e4, wind: 0 };

	const trace = (points) => {
		const path = new Path2D();
		points.forEach((p, i) => (i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)));
		path.closePath();
		return path;
	};
	const shapes = (list) => list.map((shape) => ({ ...shape, path: trace(shape.points) }));
	const rock = (mass) => ({
		outline: trace(mass.outline),
		tone: mass.tone,
		facets: shapes(mass.facets),
		turf: shapes(mass.turf)
	});
	const cliff = rock(land.cliff);
	const stack = rock(land.stack);
	const boulders = shapes(land.boulders);
	const isles = shapes(land.isles);

	// Paper tooth: a square of fine specks, some pale and some dark, to tile over the picture.
	const speck = new OffscreenCanvas(160, 160).getContext('2d');
	const specks = speck.createImageData(160, 160);
	const scatter = mulberry32(seed + 2);
	for (let i = 0; i < specks.data.length; i += 4) {
		const v = scatter() * 2 - 1;
		specks.data.fill(v > 0 ? 255 : 0, i, i + 3);
		specks.data[i + 3] = 255 * 0.05 * abs(v);
	}
	speck.putImageData(specks, 0, 0);
	const tooth = speck.createPattern(speck.canvas, 'repeat');

	function drawRock(ctx, ink, mass) {
		ctx.save();
		ctx.clip(mass.outline);
		ctx.fillStyle = ink.tone(mass.tone);
		ctx.fill(mass.outline);
		ctx.lineWidth = 1;
		for (const facet of mass.facets) {
			// stroked in its own colour so neighbouring planes meet without a seam
			ctx.fillStyle = ctx.strokeStyle = ink.tone(facet.tone);
			ctx.fill(facet.path);
			ctx.stroke(facet.path);
		}
		for (const patch of mass.turf) {
			ctx.fillStyle = ink.tone(patch.tone);
			ctx.fill(patch.path);
		}
		ctx.restore();
	}

	// The sun sinks as dusk passes ½ and comes back up as the moon.
	const orbUp = () => abs(cos(PI * dusk));
	const orbY = () => orb.y + (1 - orbUp()) * (horizon - orb.y + orb.r);

	// A soft pool of one ink, strongest at its centre and gone by rx, ry.
	// Nested fades, so it falls away quickly and then lingers.
	function glow(ctx, ink, name, x, y, rx, ry, strength) {
		const fade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
		fade.addColorStop(0, ink[name]);
		fade.addColorStop(1, ink.clear(name));
		ctx.fillStyle = fade;
		for (const [size, share] of [
			[1, 0.3],
			[0.6, 0.3],
			[0.3, 0.4]
		]) {
			ctx.save();
			ctx.translate(x, y);
			ctx.scale(rx * size, ry * size);
			ctx.globalAlpha = strength * share;
			ctx.fillRect(-1, -1, 2, 2);
			ctx.restore();
		}
		ctx.globalAlpha = 1;
	}

	// A sliver of light lying on the water: fullest in the middle, drawn out to a point at each end.
	function sliver(ctx, x, y, half, thick) {
		ctx.moveTo(x - half, y);
		ctx.quadraticCurveTo(x, y - thick, x + half, y);
		ctx.quadraticCurveTo(x, y + thick, x - half, y);
	}

	// How far down the water lies something `near` of the way from the horizon to our feet.
	const afloat = (near) => horizon + sea * near ** 1.7;

	// Everything that holds still: the sky and the orb in it, the far land, and the
	// water with the light lying on it. All of it is washes that fade into each other.
	function paintBackdrop(ctx, ink) {
		const up = orbUp();
		const y = orbY();

		// paper behind the words, warming into haze low down
		const air = ctx.createLinearGradient(0, horizon - H * 0.3, 0, horizon);
		air.addColorStop(0, ink.paper);
		air.addColorStop(1, ink.haze);
		ctx.fillStyle = air;
		ctx.fillRect(0, 0, W, horizon);

		ctx.save();
		ctx.beginPath();
		ctx.rect(0, 0, W, horizon);
		ctx.clip();
		glow(ctx, ink, 'glow', orb.x, y, orb.r * 5, orb.r * 5, 0.5);
		ctx.beginPath();
		ctx.arc(orb.x, y, orb.r, 0, PI * 2);
		ctx.fillStyle = ink.orb;
		ctx.fill();
		ctx.restore();

		// far headlands, their feet lost in the haze
		for (const isle of isles) {
			const fade = ctx.createLinearGradient(0, isle.top, 0, horizon);
			fade.addColorStop(0, ink.tone(isle.tone));
			fade.addColorStop(1, ink.haze);
			ctx.fillStyle = fade;
			ctx.fill(isle.path);
		}

		// water: deep at our feet, paling into the same haze far out
		ctx.fillStyle = ink.sea;
		ctx.fillRect(0, horizon, W, sea);
		const mist = ctx.createLinearGradient(0, horizon, 0, H);
		mist.addColorStop(0, ink.haze);
		mist.addColorStop(1, ink.clear('haze'));
		ctx.fillStyle = mist;
		ctx.globalAlpha = 0.85;
		ctx.fillRect(0, horizon, W, sea);

		// the orb's light gathers low in the air and along the far water, most of
		// all while it is down
		glow(ctx, ink, 'glow', orb.x, horizon, W * 0.42, H * 0.2, 1 - 0.5 * up);

		ctx.save();
		ctx.beginPath();
		ctx.rect(0, horizon, W, sea);
		ctx.clip();

		// and runs toward us in a soft column, brightest under the orb
		glow(ctx, ink, 'orb', orb.x, horizon, orb.r * 2.2, sea * 1.1, 0.4 * up);
		glow(ctx, ink, 'orb', orb.x, horizon, orb.r * 0.9, sea * 0.45, 0.55 * up);

		// brushwork: long faint strokes, pale and dark
		const stroke = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
		stroke.addColorStop(0, ink.foam);
		stroke.addColorStop(1, ink.clear('foam'));
		const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
		shade.addColorStop(0, ink.depth);
		shade.addColorStop(1, ink.clear('depth'));
		for (const mark of land.strokes) {
			ctx.save();
			ctx.translate(mark.x, afloat(mark.near));
			ctx.scale(mark.length, mark.thick);
			ctx.fillStyle = mark.dark ? shade : stroke;
			ctx.globalAlpha = (mark.dark ? 0.04 : 0.09) * mark.weight;
			ctx.fillRect(-1, -1, 2, 2);
			ctx.restore();
		}

		// the headland's shadow on the water at its foot
		glow(ctx, ink, 'depth', land.shadow.x, land.shadow.y, land.shadow.rx, land.shadow.ry, 0.5);

		// the tooth of the paper showing through the wash, as fine as the screen allows
		tooth.setTransform(new DOMMatrix().scale(1 / ctx.getTransform().a));
		ctx.fillStyle = tooth;
		ctx.globalAlpha = 1 - 0.5 * dusk;
		ctx.fillRect(0, horizon, W, sea);
		ctx.restore();
	}

	// The backdrop only changes with the light, so by day and by night it is painted
	// once, pixel for pixel as sharp as whatever it is being drawn on, and kept.
	let kept;
	function drawBackdrop(ctx, ink) {
		if (dusk % 1) return paintBackdrop(ctx, ink);
		const sharpness = ctx.getTransform().a;
		if (kept?.dusk !== dusk || kept.sharpness !== sharpness) {
			const canvas = new OffscreenCanvas(Math.ceil(W * sharpness), Math.ceil(H * sharpness));
			const paint = canvas.getContext('2d');
			paint.scale(sharpness, sharpness);
			paintBackdrop(paint, ink);
			kept = { canvas, dusk, sharpness };
		}
		const { width, height } = kept.canvas;
		ctx.drawImage(kept.canvas, 0, 0, width / sharpness, height / sharpness);
	}

	// Northern lights: curtains of pale green hanging low over the far water, each a
	// row of rays. They fold slowly along their length, and swell and fade.
	// They are painted small, a ray to a pixel, and laid over the sky enlarged. That
	// runs each ray softly into the next; drawn side by side at full size, the joins
	// between them show, and differently in every browser.
	const RAY = 1.5 * u; // how wide one ray is
	// the brighter curtain stops short of the orb; a fainter one runs on behind it
	const curtains = [
		{ from: -0.05 * W, to: orb.x - 1.5 * orb.r, rise: 0.07, tall: 0.36, strength: 0.5 },
		{ from: 0.12 * W, to: land.lip.x, rise: 0.14, tall: 0.3, strength: 0.22 }
	];
	const veil = {
		left: -0.05 * W,
		top: horizon * 0.64 - H * 0.17, // as high as the tallest ray can reach
		cols: Math.ceil((land.lip.x + 0.05 * W) / RAY),
		rows: 72
	};
	const veilPaint = new OffscreenCanvas(veil.cols, veil.rows).getContext('2d');
	const rays = veilPaint.createImageData(veil.cols, veil.rows);
	const green = [1, 3, 5].map((i) => parseInt(themes.night.aurora.slice(i, i + 2), 16));
	for (let i = 0; i < rays.data.length; i += 4) rays.data.set(green, i);

	function drawAurora(ctx, ink, out) {
		const swell = 0.35 + 0.65 * noise(time / 18, 3);
		const lit = []; // where the brighter curtain stands over the water, and how bright
		const drop = (horizon - veil.top) / veil.rows; // how much sky one pixel of it covers
		for (let col = 0; col < veil.cols; col++) {
			const x = veil.left + (col + 0.5) * RAY;
			const along = x / (50 * u);
			const hung = curtains.map((curtain, n) => {
				const sway = 0.02 * sin(along * 1.9 + time * 0.06 + n * 2) + 0.008 * sin(along * 6);
				// bright where the curtain folds back on itself, and fading out at either end
				const fold = noise(along * 2.6 + time * 0.1, n);
				const ends =
					smooth(curtain.from, curtain.from + 0.14 * W, x) *
					smooth(curtain.to, curtain.to - 0.14 * W, x);
				return {
					foot: horizon - H * (curtain.rise + sway),
					tall: horizon * curtain.tall * (0.5 + 0.5 * noise(along * 7 - time * 0.15, n + 9)),
					bright: out * swell * curtain.strength * ends * (0.2 + 0.8 * fold * fold)
				};
			});
			for (let row = 0; row < veil.rows; row++) {
				const y = veil.top + (row + 0.5) * drop;
				let glowing = 0;
				for (const { foot, tall, bright } of hung) {
					// a ray comes up quickly from its foot and thins away to its tip
					const up = (foot - y) / tall;
					if (up <= 0 || up >= 1) continue;
					glowing += (1 - glowing) * bright * Math.min(up / 0.16, (1 - up) / 0.84);
				}
				rays.data[4 * (row * veil.cols + col) + 3] = 255 * glowing;
			}
			if (col % 8 === 0 && hung[0].bright > 0.02) lit.push({ x, bright: hung[0].bright });
		}
		veilPaint.putImageData(rays, 0, 0);
		ctx.drawImage(veilPaint.canvas, veil.left, veil.top, veil.cols * RAY, horizon - veil.top);
		// Their light on the water: a wash far out, and more of it under each bright
		// fold, running toward us. (Wide enough to run together, not stand in a row.)
		ctx.save();
		ctx.beginPath();
		ctx.rect(0, horizon, W, sea);
		ctx.clip();
		glow(ctx, ink, 'aurora', W * 0.3, horizon, W * 0.4, sea * 0.3, 0.14 * out * swell);
		for (const fold of lit)
			glow(ctx, ink, 'aurora', fold.x, horizon, 26 * RAY, sea * 0.5, fold.bright * 0.3);
		ctx.restore();
	}

	// A shooting star now and then: a short bright stroke down the sky, clear of the
	// words. When, where and which way are down to the time.
	function drawMeteor(ctx, ink, out) {
		const SPAN = 19;
		const slot = Math.floor(time / SPAN);
		const dice = (n) => noise(slot, n);
		const through = (time - slot * SPAN - dice(32) * (SPAN - 2)) / 0.8;
		if (dice(31) > 0.4 || through < 0 || through > 1) return;
		const x0 = W * (0.05 + 0.85 * dice(33));
		const y0 = horizon * (0.04 + 0.5 * dice(34));
		if (words && x0 < words.right + 30 * u && y0 < words.bottom + 30 * u) return;
		const slant = 0.35 + 0.5 * dice(35);
		const way = dice(36) < 0.5 ? -1 : 1;
		const head = (45 + 40 * dice(37)) * u * (1 - (1 - through) ** 2);
		const tail = Math.max(0, head - 18 * u * sin(PI * through));
		const at = (far) => [x0 + way * cos(slant) * far, y0 + sin(slant) * far];
		const streak = ctx.createLinearGradient(...at(tail), ...at(head));
		streak.addColorStop(0, ink.clear('light'));
		streak.addColorStop(1, ink.light);
		ctx.strokeStyle = streak;
		ctx.lineWidth = 0.32 * u;
		ctx.lineCap = 'round';
		ctx.globalAlpha = out * sin(PI * through) ** 0.6;
		if (ctx.globalAlpha < FAINT) return (ctx.globalAlpha = 1);
		ctx.beginPath();
		ctx.moveTo(...at(tail));
		ctx.lineTo(...at(head));
		ctx.stroke();
		ctx.globalAlpha = 1;
	}

	// Far out, once in a while, a whale: its breath hanging over the water, a long
	// back rolling through, and the tail lifted clear as it goes down.
	function drawWhale(ctx, ink) {
		const SPAN = 47;
		const slot = Math.floor(time / SPAN);
		const dice = (n) => noise(slot, n);
		const t = time - slot * SPAN - dice(42) * (SPAN - 9);
		if (dice(41) > 0.55 || t < 0 || t > 8) return;
		const [from, to] = W < H ? [0.28, 0.5] : [0.07, 0.45];
		const way = dice(44) < 0.5 ? -1 : 1;
		const s = 0.6 * u;
		const x = W * (from + (to - from) * dice(43)) + way * 2 * s * t;
		const y = afloat(0.1);
		const rolled = smooth(0.4, 1.6, t) * smooth(5.2, 3.8, t);
		const raised = smooth(4.6, 5.6, t) * smooth(7.8, 6.6, t);
		ctx.save();
		ctx.beginPath();
		ctx.rect(0, 0, W, y);
		ctx.clip();
		ctx.fillStyle = ink.tone(4.4);
		ctx.beginPath();
		ctx.ellipse(x, y + (2.4 - 2 * rolled) * s, 6.5 * s, 2 * s, 0, 0, PI * 2);
		ctx.fill();
		// the flukes, on their stalk
		const [tx, ty] = [x + way * 5 * s, y + (1 - raised) * 6 * s];
		ctx.beginPath();
		ctx.moveTo(tx - 0.7 * s, ty + 2 * s);
		ctx.quadraticCurveTo(tx - 0.3 * s, ty - 2.2 * s, tx - 3.3 * s, ty - 4.4 * s);
		ctx.quadraticCurveTo(tx - 1.1 * s, ty - 4.5 * s, tx, ty - 3.4 * s);
		ctx.quadraticCurveTo(tx + 1.1 * s, ty - 4.5 * s, tx + 3.3 * s, ty - 4.4 * s);
		ctx.quadraticCurveTo(tx + 0.3 * s, ty - 2.2 * s, tx + 0.7 * s, ty + 2 * s);
		ctx.fill();
		ctx.restore();
		// the water it breaks, and its breath
		ctx.fillStyle = ink.foam;
		ctx.globalAlpha = 0.7 * Math.max(rolled, raised);
		ctx.beginPath();
		sliver(ctx, x + way * 2 * s, y, 9 * s, 0.6 * s);
		ctx.fill();
		const breath = smooth(0.2, 0.7, t) * smooth(3.4, 1, t);
		const risen = (3 + 3 * smooth(0.2, 2.5, t)) * s;
		glow(ctx, ink, 'foam', x - way * 3.5 * s, y - risen, (1.5 + 0.5 * t) * s, risen, 0.8 * breath);
	}

	// What moves over it, all of it slowly: northern lights, stars, swell, and the orb's path.
	function drawLight(ctx, ink) {
		const out = clamp((dusk - 0.55) / 0.45, 0, 1);
		if (out) drawAurora(ctx, ink, out);
		if (out) drawMeteor(ctx, ink, out);
		ctx.fillStyle = ink.light;
		for (const star of out ? land.stars : []) {
			ctx.globalAlpha = out * (0.6 + 0.3 * sin(time * star.rate + star.phase));
			ctx.beginPath();
			ctx.arc(star.x, star.y, star.r, 0, PI * 2);
			ctx.fill();
		}

		// Things on the water set out from the horizon and drift to our feet, coming
		// up out of the haze and going again before they reach us.
		const drift = (depth, period) => {
			const near = (depth + time / period) % 1;
			return { near, y: afloat(near), show: smooth(0, 0.08, near) * smooth(1, 0.6, near) };
		};

		// swell, as broad pools of light rolling in
		for (const pool of land.swell) {
			const { near, y, show } = drift(pool.depth, 70);
			glow(ctx, ink, 'foam', pool.x, y, W * 0.28 * pool.span, (1.5 + 9 * near) * u, 0.3 * show);
		}

		// the stack darkens the water beneath it, rippling at the edges
		const { x, y, half, reach } = land.mirror;
		const shade = ctx.createLinearGradient(0, y, 0, y + reach);
		shade.addColorStop(0, ink.depth);
		shade.addColorStop(1, ink.clear('depth'));
		ctx.fillStyle = shade;
		ctx.globalAlpha = 0.22;
		ctx.beginPath();
		const edge = (n, side) => {
			const v = abs(n) / 12;
			const ripple = sin(v * 9 - time * 0.8 + side) * v * 1.6 * u;
			ctx.lineTo(x + side * half * (0.92 - 0.2 * v) + ripple, y + reach * v);
		};
		for (let n = 0; n <= 12; n++) edge(n, -1);
		for (let n = -12; n <= 0; n++) edge(n, 1);
		ctx.fill();

		// the orb's path: slivers of its light, crowded far out and loosening as they near
		const up = orbUp();
		for (const glint of land.glints) {
			const { near, y, show } = drift(glint.depth, 90);
			const spread = orb.r * (0.3 + 0.9 * near);
			const breath = 0.8 + 0.2 * sin(time * 0.5 + glint.phase);
			ctx.fillStyle = glint.pale ? ink.glow : ink.orb;
			ctx.globalAlpha = (glint.pale ? 0.5 : 0.7) * show * up;
			ctx.beginPath();
			sliver(
				ctx,
				orb.x + glint.aside * spread * 0.8,
				y,
				spread * glint.span * breath,
				(0.22 + 0.75 * near) * u * (0.6 + 0.4 * glint.span) * (glint.pale ? 1.5 : 1)
			);
			ctx.fill();
		}
		ctx.globalAlpha = 1;
		drawWhale(ctx, ink);
	}

	// Shadows. A canvas only blurs the shadow it gives a shape, so each one is drawn
	// far above the picture and its shadow thrown back down into place. Throw and
	// blur are measured in the canvas's own pixels.
	const ALOFT = 2 * H;
	function shadowing(ctx, ink) {
		ctx.save();
		ctx.shadowColor = ink.depth;
		ctx.shadowOffsetY = ALOFT * ctx.getTransform().a;
	}
	function castShadow(ctx, pose, strength, blur, cast) {
		ctx.globalAlpha = strength;
		ctx.shadowBlur = blur * ctx.getTransform().a;
		traceShadow(ctx, pose, (v) => {
			const [x, y] = cast(v);
			return [x, y - ALOFT];
		});
		ctx.fill();
	}

	// A bird in the air throws its shadow on the water under it, wings beating: sharp
	// and dark when it skims the waves, soft and nearly gone from high up. With the
	// orb down there is nothing to cast one.
	function drawShadows(ctx, ink, poses) {
		shadowing(ctx, ink);
		for (const pose of poses) {
			const { x, size } = pose;
			const water = land.waterAt(size / land.bird);
			const height = Math.max(0, water - pose.y) / size; // in body lengths
			const strength = (0.34 * (1 - pose.gear) * orbUp()) / (1 + 0.06 * height);
			if (strength <= 0 || pose.hidden) continue;
			castShadow(ctx, pose, strength, (0.035 + 0.009 * height) * size, (v) => [
				x + v[0] * size,
				water - v[2] * LIE * size
			]);
		}
		ctx.restore();
	}

	// On the rock the light is low and from the orb's side, so a bird's shadow is
	// drawn out along the ground away from it, and one near the cliff's face throws
	// its shape on the rock behind: closer and sharper as it comes in to a ledge.
	function drawLandShadows(ctx, ink, poses, mass, depth) {
		const lit = orbUp();
		if (!lit) return;
		shadowing(ctx, ink);
		ctx.clip(mass.outline);
		const onCliff = depth === 0;
		for (const pose of poses) {
			if (pose.hidden || pose.water !== null || abs(pose.depth - depth) > 1.5 * land.bird) continue;
			const { x, y, size } = pose;
			const away = x < orb.x ? -1 : 1;
			const turf = land.crestAt(x) + 0.6 * u;
			const overTurf = onCliff && x > land.lip.x && y < turf;
			const ground = pose.feet?.y ?? (overTurf ? turf : null);
			const height = ground === null ? Infinity : (ground - y) / size;
			if (height < 3) {
				// (the turf climbs, and the shadow with it)
				const slope = overTurf ? (land.crestAt(x + 2 * u) - land.crestAt(x - 2 * u)) / (4 * u) : 0;
				const high = Math.max(0, height - 0.6);
				castShadow(ctx, pose, (0.3 * lit) / (1 + high), (0.03 + 0.05 * high) * size, (v) => {
					const up = Math.max(0, v[1] + height);
					const along = v[0] + away * 1.5 * up;
					return [x + along * size, ground + (slope * along - (v[2] - 0.4 * up) * 0.2) * size];
				});
			}
			const gap = onCliff && y > land.lip.y ? (land.faceAt(y) + 0.8 * u - x) / size : -1;
			if (gap > 0 && gap < 3.5) {
				const strength = 0.28 * lit * smooth(3.5, 1.2, gap);
				castShadow(ctx, pose, strength, (0.04 + 0.05 * gap) * size, (v) => [
					x + (gap + 0.35 + v[0]) * size,
					y + (0.12 * gap - v[1]) * size
				]);
			}
		}
		ctx.restore();
	}

	// Broken water, where a bird has come down, gone under or run across the surface:
	// a pale sliver that spreads and is gone.
	function drawFoam(ctx, ink) {
		ctx.fillStyle = ink.foam;
		for (const mark of colony.foam()) {
			ctx.globalAlpha = 0.8 * (1 - mark.age) ** 1.5;
			ctx.beginPath();
			sliver(ctx, mark.x, mark.y, mark.half * (0.5 + 1.1 * mark.age), mark.half * LIE * 0.5);
			ctx.fill();
		}
		ctx.globalAlpha = 1;
	}

	// A bird on the water: its reflection darkens the surface, the water hides what
	// is under it and laps pale along its sides, and under way it draws a wake.
	function drawSwimmer(ctx, ink, pose) {
		const { x, water, size } = pose;
		glow(ctx, ink, 'depth', x, water + 0.1 * size, 0.62 * size, 0.2 * size, 0.4);
		ctx.save();
		ctx.beginPath();
		ctx.rect(x - 2 * size, water - 3 * size, 4 * size, 3 * size);
		ctx.clip();
		drawPuffin(ctx, pose, ink);
		ctx.restore();
		// (side-on it is a body length at the waterline; head-on, rather less)
		const beam = (0.3 + 0.2 * abs(cos(pose.yaw))) * size;
		const way = clamp(pose.speed / (0.45 * land.bird), 0, 1);
		ctx.fillStyle = ink.foam;
		ctx.beginPath();
		sliver(ctx, x, water, beam * (0.9 + 0.1 * sin(time * 2.3 + x)), 0.04 * size);
		ctx.globalAlpha = 0.75;
		ctx.fill();
		for (const astern of way ? [0.7, 1.15, 1.7] : []) {
			ctx.beginPath();
			sliver(
				ctx,
				x - cos(pose.yaw) * astern * size,
				water + sin(pose.yaw) * astern * size * LIE,
				beam * (0.5 + 0.25 * astern),
				0.03 * size
			);
			ctx.globalAlpha = (0.5 * way) / astern;
			ctx.fill();
		}
		ctx.globalAlpha = 1;
	}

	function drawShore(ctx, ink) {
		for (const boulder of boulders) {
			ctx.fillStyle = ink.tone(boulder.tone);
			ctx.fill(boulder.path);
		}
		// a pale line where the water laps at stone
		ctx.fillStyle = ink.foam;
		ctx.globalAlpha = 0.8;
		ctx.beginPath();
		for (const wash of land.foam) {
			const lap = 0.85 + 0.15 * sin(time * 0.7 + wash.phase);
			sliver(ctx, wash.x, wash.y, wash.half * lap, 0.45 * u);
		}
		ctx.fill();
		ctx.globalAlpha = 1;

		// Nests: a few bents of dry grass pressed into a cup. In one there may be an
		// egg, which cracks as its time comes, or what is left of its shell.
		ctx.lineCap = 'round';
		for (const nest of colony.nests()) {
			const { x, y, size } = nest;
			if (nest.lined > 0.01) {
				ctx.strokeStyle = ink.tone(3.5);
				ctx.lineWidth = 0.26 * u;
				ctx.globalAlpha = nest.lined;
				ctx.beginPath();
				for (const [from, to, sag] of [
					[-0.4, 0.33, 0.1],
					[-0.31, 0.41, 0.06],
					[-0.44, 0.1, 0.07],
					[-0.08, 0.45, 0.08],
					[-0.36, -0.02, 0.03],
					[0.06, 0.37, 0.03]
				]) {
					ctx.moveTo(x + from * size, y - 0.03 * size);
					ctx.quadraticCurveTo(
						x + ((from + to) / 2) * size,
						y + (2 * sag - 0.03) * size,
						x + to * size,
						y - 0.03 * size
					);
				}
				ctx.stroke();
				ctx.globalAlpha = 1;
			}
			const [rx, ry] = [0.16 * size, 0.125 * size];
			const shell = ctx.createLinearGradient(-rx, -ry, rx, ry);
			shell.addColorStop(0.25, ink.light);
			shell.addColorStop(1, ink.shade);
			ctx.fillStyle = shell;
			// (white on pale turf: a fine line round it keeps it from being lost)
			ctx.strokeStyle = ink.tone(3.6);
			ctx.lineWidth = 0.14 * u;
			if (nest.egg) {
				ctx.save();
				ctx.translate(x, y - 0.85 * ry);
				ctx.rotate(nest.tip - 0.2);
				ctx.beginPath();
				ctx.ellipse(0, 0, rx, ry, 0, 0, PI * 2);
				ctx.fill();
				ctx.stroke();
				if (nest.crack > 0) {
					ctx.strokeStyle = ink.tone(5.5);
					ctx.globalAlpha = nest.crack;
					ctx.beginPath();
					ctx.moveTo(-0.5 * rx, -0.75 * ry);
					for (const [cx, cy] of [
						[-0.2, -0.2],
						[-0.45, 0.05],
						[0, 0.2],
						[-0.15, 0.6]
					].slice(0, 1 + Math.ceil(3 * nest.crack)))
						ctx.lineTo(cx * rx, cy * ry);
					ctx.stroke();
				}
				ctx.restore();
			}
			// the two halves of it, tipped over to either side
			for (const side of nest.shell > FAINT ? [-1, 1] : []) {
				ctx.save();
				ctx.translate(x + side * 0.3 * size, y - 0.4 * ry);
				ctx.rotate(side * 1.1);
				ctx.globalAlpha = nest.shell;
				ctx.beginPath();
				ctx.ellipse(0, 0, 0.75 * rx, 0.8 * ry, 0, 0, PI);
				ctx.closePath();
				ctx.fill();
				ctx.stroke();
				ctx.restore();
			}
		}

		ctx.lineWidth = 0.3 * u;
		for (const blade of land.blades) {
			// swaying on its own, and bending with the pointer as it brushes past
			const off = hypot(pointer.x - blade.x, pointer.y - blade.y + blade.height);
			const brushed = pointer.wind * smooth(26 * u, 6 * u, off);
			const sway = sin(time * 1.3 + blade.x * 0.012 + blade.phase) * 0.3;
			const lean = (sway + 0.6 * brushed) * blade.height;
			ctx.strokeStyle = ink.tone(3.8);
			ctx.beginPath();
			ctx.moveTo(blade.x, blade.y);
			ctx.quadraticCurveTo(
				blade.x,
				blade.y - blade.height * 0.6,
				blade.x + lean,
				blade.y - blade.height
			);
			ctx.stroke();
			if (blade.flower) {
				ctx.fillStyle = ink.accent;
				ctx.beginPath();
				ctx.arc(blade.x + lean, blade.y - blade.height, 0.45 * u, 0, PI * 2);
				ctx.fill();
			}
		}
	}

	return {
		W,
		H,
		words,
		colony,
		orb,
		/** 0 by day, 1 by night, in between while the sun is going down. */
		get dusk() {
			return dusk;
		},
		setNight(value) {
			dark = value;
		},
		move(x, y) {
			const travelled = hypot(x - pointer.x, y - pointer.y);
			// a pointer arriving from elsewhere hasn't swept across anything
			if (travelled < 40 * u)
				pointer.wind = clamp(pointer.wind + (x - pointer.x) / (14 * u), -1, 1);
			Object.assign(pointer, { x, y });
			colony.move(x, y);
		},
		leave() {
			pointer.x = pointer.y = -1e4;
			colony.leave();
		},
		press: colony.press,
		step(dt) {
			time += dt;
			dusk = clamp(dusk + (dark ? dt : -dt) / 2.4, 0, 1);
			pointer.wind *= exp(-2.2 * dt);
			colony.step(dt, dark);
		},
		draw(ctx) {
			const ink = inks(dusk);
			// a chick is in grey down, without any of the colours: dusky in the face,
			// dark in the bill and legs
			const young = {
				...ink,
				dark: ink.tone(6.3),
				sheen: ink.tone(4.9),
				underwing: ink.tone(4.6),
				light: ink.cheek,
				cheek: ink.tone(3.7),
				accent: ink.tone(5.9),
				ember: ink.tone(6.5),
				yolk: ink.tone(4.8),
				slate: ink.tone(5.4),
				shank: ink.tone(6.1)
			};
			const poses = colony.poses();
			const sun = { x: orb.x, y: orbY() };
			const birds = (from, to) => {
				for (const pose of poses) {
					if (pose.depth <= from || pose.depth > to || pose.hidden) continue;
					// each bird is lit from where the sun is, as seen from where it is
					const far = Math.hypot(sun.x - pose.x, sun.y - pose.y) || 1;
					pose.light = { x: (sun.x - pose.x) / far, y: (sun.y - pose.y) / far };
					if (pose.water !== null) drawSwimmer(ctx, ink, pose);
					else drawPuffin(ctx, pose, pose.chick ? young : ink);
				}
			};
			drawBackdrop(ctx, ink);
			drawLight(ctx, ink);
			drawFoam(ctx, ink);
			drawShadows(ctx, ink, poses);
			birds(colony.stackDepth, Infinity);
			drawRock(ctx, ink, stack);
			drawLandShadows(ctx, ink, poses, stack, colony.stackDepth);
			birds(0, colony.stackDepth);
			drawRock(ctx, ink, cliff);
			drawShore(ctx, ink);
			drawLandShadows(ctx, ink, poses, cliff, 0);
			birds(-Infinity, 0);
		}
	};
}
