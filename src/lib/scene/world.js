import { inks } from '../palette.js';
import { createColony } from './colony.js';
import { buildLandscape } from './landscape.js';
import { drawPuffin, traceShadow } from './puffin.js';
import { clamp, mulberry32, smooth } from './rand.js';

const { sin, cos, abs, hypot, exp, PI } = Math;

/** One viewport's worth of cliff, sea and puffins, drawn as flat vector shapes. */
export function createWorld(W, H, { seed = 4, night = false, words } = {}) {
	const land = buildLandscape(W, H, seed, words);
	const colony = createColony(land, mulberry32(seed + 1));
	const { u, horizon, orb } = land;
	const sea = H - horizon;
	let time = 0;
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

	// What moves over it, all of it slowly: stars, swell, and the orb's path.
	function drawLight(ctx, ink) {
		const out = clamp((dusk - 0.55) / 0.45, 0, 1);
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
	}

	// A bird in the air throws its shadow on the water under it, wings beating: sharp
	// and dark when it skims the waves, soft and nearly gone from high up. With the
	// orb down there is nothing to cast one.
	function drawShadows(ctx, ink, poses) {
		// A canvas only blurs the shadow it gives a shape, so each outline is drawn far
		// above the picture and its shadow thrown back down into place. Throw and blur
		// are measured in the canvas's own pixels.
		const sharpness = ctx.getTransform().a;
		const aloft = 2 * H;
		ctx.save();
		ctx.shadowColor = ink.depth;
		ctx.shadowOffsetY = aloft * sharpness;
		for (const pose of poses) {
			const water = land.waterAt(pose.size / land.bird);
			const height = Math.max(0, water - pose.y) / pose.size; // in body lengths
			const strength = (0.34 * (1 - pose.gear) * orbUp()) / (1 + 0.06 * height);
			if (strength <= 0) continue;
			ctx.globalAlpha = strength;
			ctx.shadowBlur = (0.035 + 0.009 * height) * pose.size * sharpness;
			traceShadow(ctx, pose, pose.x, water - aloft, 0.36);
			ctx.fill();
		}
		ctx.restore();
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
			colony.step(dt);
		},
		draw(ctx) {
			const ink = inks(dusk);
			const poses = colony.poses();
			const sun = { x: orb.x, y: orbY() };
			const birds = (from, to) => {
				for (const pose of poses) {
					if (pose.depth <= from || pose.depth > to) continue;
					// each bird is lit from where the sun is, as seen from where it is
					const far = Math.hypot(sun.x - pose.x, sun.y - pose.y) || 1;
					pose.light = { x: (sun.x - pose.x) / far, y: (sun.y - pose.y) / far };
					drawPuffin(ctx, pose, ink);
				}
			};
			drawBackdrop(ctx, ink);
			drawLight(ctx, ink);
			drawShadows(ctx, ink, poses);
			birds(colony.stackDepth, Infinity);
			drawRock(ctx, ink, stack);
			birds(0, colony.stackDepth);
			drawRock(ctx, ink, cliff);
			drawShore(ctx, ink);
			birds(-Infinity, 0);
		}
	};
}
