import { clamp, lerp, smooth, wrap } from './rand.js';

const { cos, sin, acos, atan2, hypot, abs, min, max, sqrt, PI } = Math;

// Small 3D helpers. Axes: x right, y up, z away from the viewer.
const combo = (a, s, b, t, c, u) => [
	a[0] * s + b[0] * t + c[0] * u,
	a[1] * s + b[1] * t + c[1] * u,
	a[2] * s + b[2] * t + c[2] * u
];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const between = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const cross = (a, b) => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];
const unit = (v) => {
	const n = hypot(v[0], v[1], v[2]) || 1;
	return [v[0] / n, v[1] / n, v[2] / n];
};

/** Forward, up and side axes for a heading (yaw), nose-up angle (pitch) and bank (roll). */
function axes(yaw, pitch, roll = 0) {
	const F = [cos(yaw) * cos(pitch), sin(pitch), sin(yaw) * cos(pitch)];
	const up = [-cos(yaw) * sin(pitch), cos(pitch), -sin(yaw) * sin(pitch)];
	const side = [-sin(yaw), 0, cos(yaw)];
	return {
		F,
		U: combo(up, cos(roll), side, sin(roll), F, 0),
		S: combo(side, cos(roll), up, -sin(roll), F, 0)
	};
}

// We look at the birds from very slightly above, which is what lets the far
// wing show past the body and gives the back some presence.
const TILT = 0.2;
const TILT_COS = cos(TILT);
const TILT_SIN = sin(TILT);
const VIEW = [0, -TILT_SIN, TILT_COS]; // the direction we look in
// The ground under the feet is tipped further toward us than that, so the webs
// read as webs from the front and not as two dashes.
const SOLE_COS = cos(0.35);
const SOLE_SIN = sin(0.35);

const HEAD = 0.205; // radius, in body lengths
const GIRTH = 0.3; // half the body's thickness
const BILL_WIDTH = 0.13; // half its thickness where it meets the face, in head radii
export const STANDING_PITCH = 1.25;
/** How far the middle of the body stands above the feet, in body lengths. */
export const STANDING_HEIGHT = 0.55;

// Markings on the head are placed by bearing (round the head from the bill) and
// height (above the eye-line), and kept as directions out from its middle:
// [toward the bill, up, to the side].
const onHead = ([bearing, height]) => [
	cos(height) * cos(bearing),
	sin(height),
	cos(height) * sin(bearing)
];
// The pale face: wide and rounded, pinched toward the nape.
const FACE = [
	[0.08, 0.6],
	[0.9, 0.72],
	[1.6, 0.6],
	[2.1, 0.3],
	[2.3, 0.05],
	[2.0, -0.4],
	[1.3, -0.95],
	[0.5, -1],
	[0.06, -0.5]
]
	.map(onHead)
	.flatMap((corner, i, corners) => {
		// each corner cut off with a curve
		const from = between(corners.at(i - 1), corner, 0.5);
		const end = between(corner, corners[(i + 1) % corners.length], 0.5);
		return [0, 0.25, 0.5, 0.75].map((t) =>
			unit(between(between(from, corner, t), between(corner, end, t), t))
		);
	});
const EYE = onHead([1.02, 0.14]);
const CREASE = [
	[1.17, 0.19],
	[1.72, 0.11],
	[1.17, 0.09]
].map(onHead);
const GAPE = onHead([0.3, -0.42]);

/** How hard the wings are working: 0 folded or held still, 1 in full beat. */
const effort = (pose) => min(1, pose.amp * 1.6) * pose.spread;

// Adds a closed, rounded outline pulled toward `points` to the current path; a
// point given twice makes a corner.
function outline(ctx, points) {
	const n = points.length;
	for (let i = 0; i <= n; i++) {
		const a = points[(i + n - 1) % n];
		const b = points[i % n];
		const mx = (a[0] + b[0]) / 2;
		const my = (a[1] + b[1]) / 2;
		if (i === 0) ctx.moveTo(mx, my);
		else ctx.quadraticCurveTo(a[0], a[1], mx, my);
	}
	ctx.closePath();
}

// One wing (k: which side, 1 or -1) as outlines in the bird's own space. It is two
// bones, arm and hand. The hand trails the arm through the beat and folds back on
// the way up, which is what makes a wingbeat look like one and not like a paddle.
function wingShape(pose, { F, U, S }, k) {
	const open = pose.spread;
	const working = effort(pose);
	// the downstroke takes a little longer than the recovery
	const phase = pose.beat + 0.25 * sin(pose.beat);
	const rising = max(0, cos(phase - 0.3)) * working;
	const armAngle = pose.mean + pose.amp * sin(phase);
	const handAngle = pose.mean + pose.amp * 1.5 * sin(phase - 0.7);
	// the stroke goes down and forward, then up and back
	const reach = -0.1 * sin(phase) * working;
	const armOpen = unit(combo(S, k * cos(armAngle), U, sin(armAngle), F, reach - 0.04));
	const handOpen = unit(
		combo(S, k * cos(handAngle), U, sin(handAngle), F, reach - 0.2 - 0.38 * rising)
	);
	// folded, it lies along the flank with its tip in over the rump
	const arm = unit(between(unit(combo(F, -0.5, U, -0.45, S, 0.2 * k)), armOpen, open));
	const hand = unit(between(unit(combo(F, -0.95, U, -0.1, S, -0.2 * k)), handOpen, open));
	// (a chick's are stubs, growing as it does)
	const grown = 1 - 0.35 * (pose.young ?? 0);
	const shoulder = combo(F, 0.15, U, 0.13, S, lerp(0.27, 0.17, open) * k);
	const wrist = add(shoulder, scale(arm, lerp(0.1, 0.28, open) * grown));
	const span = lerp(0.56, 0.5 * (1 - 0.22 * rising), open) * grown;

	// the blade lies fore-and-aft across each bone, and twists through the
	// stroke: leading edge down as it pushes, up as it recovers, the hand most
	const twist = 0.3 * cos(phase) * working;
	const chord = (bone, pitch) => {
		let across = add(F, scale(bone, -dot(F, bone)));
		// (a bone pointing fore-and-aft has no such direction: lean on up instead)
		across = add(across, scale(U, 0.3 * smooth(0.6, 0.2, hypot(...across))));
		across = unit(between(U, unit(across), open));
		return add(scale(across, cos(pitch)), scale(unit(cross(bone, across)), sin(pitch) * k));
	};
	const inner = chord(arm, twist * 0.6);
	const outer = chord(hand, twist * 1.3);
	const root = lerp(0.2, 0.22, open); // depth of the blade behind the bone
	const deep = lerp(0.14, 0.18, open);
	const at = (from, bone, along, across, depth) =>
		add(from, add(scale(bone, along), scale(across, depth)));
	const tip = at(wrist, hand, span, outer, -0.03);
	// narrow and pointed; the front edge, shared with the band of small
	// feathers that lies over the bones
	const front = [
		at(shoulder, arm, 0, inner, -root),
		at(shoulder, arm, 0, inner, 0.07),
		at(wrist, hand, 0, outer, 0.085),
		at(wrist, hand, span * 0.62, outer, 0.055)
	];
	return {
		front,
		blade: [
			...front,
			tip,
			tip,
			at(wrist, hand, span * 0.6, outer, -deep * 0.72),
			at(wrist, hand, 0.02, outer, -deep * 1.08)
		],
		coverts: [
			...front,
			at(wrist, hand, span * 0.4, outer, -deep * 0.25),
			at(wrist, hand, 0, outer, -deep * 0.5)
		],
		// the way its upper side faces
		upper: cross(hand, outer)
	};
}

// Eight points round a ring.
const RING = Array.from({ length: 8 }, (_, n) => [cos((n * PI) / 4), sin((n * PI) / 4)]);

/**
 * Traces the shadow a puffin throws: its own shape, wings and all, wherever
 * `cast` lays it. `cast` takes a point of the bird (x right, y up, z away from
 * us, in body lengths from its middle) to where on screen that point's shadow
 * falls. The shapes that make it up are flat, so each solid part is given as
 * rings at right angles, which between them cover it from whatever side the
 * light comes.
 */
export function traceShadow(ctx, pose, cast) {
	const frame = axes(pose.yaw, pose.pitch, pose.roll);
	const { F, U, S } = frame;
	// every part is wound the same way round, so that they merge where they overlap
	const part = (shape) => {
		const points = shape.map(cast);
		const turn = points.reduce((sum, p, i) => {
			const q = points[(i + 1) % points.length];
			return sum + p[0] * q[1] - q[0] * p[1];
		}, 0);
		outline(ctx, turn < 0 ? points.reverse() : points);
	};
	ctx.beginPath();
	// bill to tail
	const body = [
		[0.62, 0],
		[0.45, 0.19],
		[0.1, 0.3],
		[-0.36, 0.15],
		[-0.62, 0.11],
		[-0.62, -0.11],
		[-0.36, -0.15],
		[0.1, -0.3],
		[0.45, -0.19]
	];
	for (const across of [S, U]) part(body.map(([a, b]) => combo(F, a, across, b, F, 0)));
	const head = combo(F, 0.4, U, 0.1, S, 0);
	for (const [a, b] of [
		[F, U],
		[F, S],
		[U, S]
	])
		part(RING.map(([c, d]) => add(head, combo(a, c * HEAD, b, d * HEAD, F, 0))));
	for (const k of [1, -1]) part(wingShape(pose, frame, k).blade);
}

/**
 * Draws one puffin. It is a small jointed model (body, head, bill, two-part
 * wings, legs) posed in 3D and projected flat, so standing, turning, flapping
 * and landing are all the same bird moving, never a swap between drawings.
 * It is lit from wherever the sun is, so its colours shift as it turns, and
 * nothing is switched on or off as it does: parts slide behind one another.
 *
 * pose: x, y (screen, middle of the body), size (px per body length),
 *       yaw, pitch, roll, headYaw, headPitch, headRoll,
 *       beat (wingbeat phase), amp (how far the wings swing), mean (where they
 *       swing around), spread (0 folded … 1 open),
 *       gear (legs: 0 trailing … 1 down), feet ({x, y} where they're planted, or null),
 *       soles (where each foot is, { 1: {x, y}, -1: {x, y} }, if they are apart),
 *       rest (0 standing … 1 lying down), tuck (0 … 1 head drawn back, eye shut),
 *       fish (how many in its bill), fishShow (0 … 1),
 *       chick (true for a young one) and young (1 new hatched … 0 full grown),
 *       light ({x, y} unit vector on screen, toward the sun),
 *       clock (seconds) and breath (its own offset), for blinking
 */
export function drawPuffin(ctx, pose, ink) {
	const { size, light, beat } = pose;
	const frame = axes(pose.yaw, pose.pitch, pose.roll);
	const { F, U, S } = frame;
	const working = effort(pose);
	// A chick is built differently, the more so the younger it is: short and round
	// in the body, big in the head, with next to no bill.
	const young = pose.young ?? 0;
	const x = pose.x;
	// the body rides the wingbeat: lifted by the downstroke, sinking on the recovery
	const y = pose.y + 0.035 * size * cos(beat) * working;
	const flat = (v) => [v[0], v[1] * TILT_COS + v[2] * TILT_SIN];
	const to = (v) => [x + v[0] * size, y - (v[1] * TILT_COS + v[2] * TILT_SIN) * size];
	const away = (v) => dot(v, VIEW);
	// small markings fade out as a bird shrinks into the distance
	const fine = smooth(14, 30, size);
	const RIM = 0.016 * size; // how wide the low sun's light lies along an edge

	// A fill across a part, from `far` on the side away from the sun to `lit` on
	// the side facing it. The change happens between `from` and `until` (0 … 1).
	const shaded = (cx, cy, radius, far, lit, from, until) => {
		const paint = ctx.createLinearGradient(
			cx - light.x * radius,
			cy - light.y * radius,
			cx + light.x * radius,
			cy + light.y * radius
		);
		paint.addColorStop(from, far);
		paint.addColorStop(until, lit);
		return paint;
	};
	// Dark plumage with a sheen where the light falls on it.
	const plumage = (cx, cy, radius) => shaded(cx, cy, radius, ink.dark, ink.sheen, 0.4, 1);

	const disc = (cx, cy, radius) => {
		ctx.moveTo(cx + radius, cy);
		ctx.arc(cx, cy, radius, 0, PI * 2);
	};
	// Everything but `shape`: with the even-odd rule, a hole to clip or fill around.
	const outside = (shape) => {
		ctx.beginPath();
		ctx.rect(x - 1.3 * size, y - 1.3 * size, 2.6 * size, 2.6 * size);
		shape();
	};
	const loop = (points) => {
		ctx.beginPath();
		outline(ctx, points);
	};
	// Fill or stroke the current path, leaving the canvas opaque again afterwards.
	// (Not when it would be too faint to see: Safari paints a gradient at next to no
	// opacity as solid white, which shows as a flash as a part fades in or out.)
	const fill = (colour, alpha = 1, rule = 'nonzero') => {
		if (alpha < 0.004) return;
		ctx.globalAlpha = alpha;
		ctx.fillStyle = colour;
		ctx.fill(rule);
		ctx.globalAlpha = 1;
	};
	const stroke = (colour, width, alpha = 1) => {
		if (alpha < 0.004) return;
		ctx.globalAlpha = alpha;
		ctx.strokeStyle = colour;
		ctx.lineWidth = width;
		ctx.stroke();
		ctx.globalAlpha = 1;
	};
	// Both in one colour, so a flat part seen edge-on keeps some body.
	const solid = (colour, width, alpha = 1) => {
		stroke(colour, width, alpha);
		fill(colour, alpha);
	};

	// The body's outline: round at the breast, drawn out to a point at the rump.
	// End-on the taper is hidden and it closes up to a ball.
	const [fx, fy] = flat(F);
	const [ux, uy] = flat(U);
	const seen = min(1, hypot(fx, fy));
	const long = hypot((0.5 - 0.12 * young) * seen, GIRTH * sqrt(1 - seen * seen)) * size;
	const wide = GIRTH * (1 + 0.12 * young) * size;
	const drawn = smooth(0.15, 0.6, seen);
	const rump = lerp(1, 1.12, drawn);
	const ax = seen > 1e-3 ? [fx / seen, -fy / seen] : [1, 0];
	// in profile the breast is carried forward of the back's fullest point
	const chest = 0.18 * (ux * ax[1] + uy * ax[0]) * drawn;
	const hind = [lerp(-1, -0.6, drawn), lerp(0.96, 1, drawn)];
	const fore = [0.25, lerp(1.37, 1.22, drawn)];
	const body = (ox = 0, oy = 0) => {
		const at = (a, b) => [
			x + ox + ax[0] * a * long - ax[1] * b * wide,
			y + oy + ax[1] * a * long + ax[0] * b * wide
		];
		ctx.moveTo(...at(-rump, 0));
		ctx.bezierCurveTo(
			...at(hind[0] - chest, -hind[1]),
			...at(fore[0] - chest, -fore[1]),
			...at(0.8, -0.62)
		);
		ctx.bezierCurveTo(...at(1.05, -0.3), ...at(1.05, 0.3), ...at(0.8, 0.62));
		ctx.bezierCurveTo(
			...at(fore[0] + chest, fore[1]),
			...at(hind[0] + chest, hind[1]),
			...at(-rump, 0)
		);
		ctx.closePath();
	};

	function wing(k, alpha) {
		const { front, blade, coverts, upper } = wingShape(pose, frame, k);
		loop(blade.map(to));
		// (outlined, so a wing seen edge-on is still a wing and not a hairline)
		stroke(ink.dark, max(0.8, 0.03 * size), alpha);
		fill(plumage(...to(front[2]), 0.5 * size), alpha);
		// seen from below it is paler
		const under = smooth(-0.25, 0.25, away(upper) * k) * pose.spread;
		if (under > 0) fill(ink.underwing, 0.9 * under * alpha);
		loop(coverts.map(to));
		if (under > 0.5) fill(ink.cheek, (2 * under - 1) * 0.3 * alpha);
		else fill(ink.sheen, (1 - 2 * under) * 0.45 * alpha);
	}

	function leg(k, colour) {
		const hip = combo(F, -0.34, U, -0.12, S, 0.1 * k);
		const ahead = [cos(pose.yaw), 0, sin(pose.yaw)];
		const beside = [-sin(pose.yaw), 0, cos(pose.yaw)];
		let heel = null;
		let toes = ahead;
		let web = beside;
		if (pose.feet) {
			// each foot is planted where its own step has put it
			const planted = pose.soles?.[k] ?? pose.feet;
			const stance = combo(beside, 0.1 * k, ahead, 0.02 * k - 0.04, ahead, 0);
			heel = [planted.x + stance[0] * size, planted.y - stance[2] * TILT_SIN * size];
			// a leg only reaches so far: dropping in to land, the feet come down with it
			const [hx, hy] = to(hip);
			const stretch = hypot(heel[0] - hx, heel[1] - hy) / (0.3 * size);
			if (stretch > 1) heel = [hx + (heel[0] - hx) / stretch, hy + (heel[1] - hy) / stretch];
		} else {
			// tucked under the tail, toes trailing; or swung down and forward to land
			const down = pose.gear;
			const trailing = combo(F, -0.5, U, -0.1, S, 0.075 * k);
			const hanging = add(hip, combo(ahead, 0.1, [0, -1, 0], 0.27, beside, 0.02 * k));
			heel = to(between(trailing, hanging, down));
			toes = unit(
				between(combo(F, -1, U, -0.1, S, 0), combo(ahead, 1, [0, -1, 0], 0.4, S, 0), down)
			);
			web = unit(between(S, beside, down));
		}
		const sole = (along, across) => {
			const v = combo(toes, along, web, across, F, 0);
			return [heel[0] + v[0] * size, heel[1] - (v[1] * SOLE_COS + v[2] * SOLE_SIN) * size];
		};
		// lying down, they are folded away under it
		const showing = 1 - smooth(0.3, 0.85, pose.rest ?? 0);
		ctx.beginPath();
		ctx.moveTo(...to(hip));
		ctx.lineTo(...heel);
		stroke(colour, 0.045 * size, showing * (pose.feet ? 1 : smooth(0.05, 0.3, pose.gear)));
		// three toes and the webs between them
		ctx.beginPath();
		ctx.moveTo(...heel);
		ctx.lineTo(...sole(0.15, 0.08));
		ctx.quadraticCurveTo(...sole(0.13, 0.035), ...sole(0.18, 0));
		ctx.quadraticCurveTo(...sole(0.13, -0.035), ...sole(0.15, -0.08));
		ctx.closePath();
		solid(colour, 0.03 * size, showing);
	}

	function tail() {
		// short and square; it works a little against the wings, and is cocked
		// clear of the ground when the legs are down
		const root = combo(F, -0.36, U, 0.03, S, 0);
		const lift = 0.1 + 0.3 * pose.gear - 0.12 * sin(beat) * working;
		const aft = unit(combo(F, -1, U, lift, S, 0));
		const at = (along, across) => to(add(root, combo(aft, along, S, across, F, 0)));
		loop([
			at(0, 0.14),
			at(0.2, 0.11),
			at(0.26, 0.05),
			at(0.26, -0.05),
			at(0.2, -0.11),
			at(0, -0.14)
		]);
		solid(ink.dark, 0.035 * size);
	}

	function torso() {
		const back = plumage(x, y, long);
		ctx.save();
		ctx.beginPath();
		body();
		fill(back);
		ctx.clip();

		// White underparts: the same shape slid toward the belly and kept inside
		// the body, slid further the more the bird's back is turned to us.
		const slide = ((0.16 + 0.7 * max(0, -away(U))) / (hypot(ux, uy) || 1)) * size;
		ctx.save();
		ctx.beginPath();
		body(-ux * slide, uy * slide);
		fill(shaded(x, y, long, ink.shade, ink.light, 0, 0.55));
		ctx.clip();
		// a crescent of deeper shade down the side away from the sun
		outside(() => body(light.x * 0.11 * size, light.y * 0.11 * size));
		fill(ink.shade, 0.55, 'evenodd');
		if (fine > 0) {
			// and a fine line where white would otherwise be lost against a pale sky
			ctx.beginPath();
			body();
			stroke(ink.tone(2.6), 0.024 * size, fine);
		}
		ctx.restore();

		// the dark collar round the neck, which the head sits in
		ctx.beginPath();
		disc(...to(combo(F, 0.35 - 0.08 * young, U, 0.09, S, 0)), 0.25 * size);
		fill(back);
		if (fine > 0) {
			// the low sun, laid along just the edge that faces it
			outside(() => body(-light.x * RIM, -light.y * RIM));
			fill(ink.glow, 0.85 * fine, 'evenodd');
		}
		ctx.restore();
	}

	function face() {
		const { F: f, U: u, S: s } = axes(pose.headYaw, pose.headPitch, pose.headRoll);
		const head = HEAD * (1 + 0.22 * young); // its radius
		// (it holds steadier than the body does through the beat; asleep, it is drawn
		// back between the shoulders)
		const tuck = pose.tuck ?? 0;
		const centre = add(combo(F, 0.4 - 0.1 * tuck - 0.09 * young, U, 0.1 + 0.03 * tuck, S, 0), [
			0,
			0.02 * cos(beat) * working,
			0
		]);
		const [cx, cy] = to(centre);
		const R = head * size;
		const out = (d, k) => combo(f, d[0], u, d[1], s, d[2] * k);
		const on = (a, b, c) => to(add(centre, combo(f, a * head, u, b * head, s, c * head)));

		// A marking on the head's surface, given as directions out from its middle.
		// Where the outline passes round the back, the edge of the head stands in
		// for it, so a marking slides out of sight as the head turns.
		const marking = (outline) => {
			const n = outline.length;
			const first = outline.findIndex((d) => away(d) <= 0);
			if (first < 0) return false;
			const edge = (a, b) => {
				const [px, py] = flat(between(a, b, away(a) / (away(a) - away(b))));
				return atan2(-py, px);
			};
			let left = 0; // where on the edge the outline went out of sight
			ctx.beginPath();
			for (let j = 0; j <= n; j++) {
				const d = outline[(first + j) % n];
				const last = outline[(first + j + n - 1) % n];
				const hidden = away(d) > 0;
				if (j && away(last) > 0 !== hidden) {
					const angle = edge(last, d);
					if (hidden) ctx.lineTo(cx + cos(angle) * R, cy + sin(angle) * R);
					else ctx.arc(cx, cy, R, left, angle, wrap(angle - left) < 0);
					left = angle;
				}
				if (!hidden) {
					const [px, py] = flat(d);
					ctx.lineTo(cx + px * R, cy - py * R);
				}
			}
			ctx.closePath();
			return true;
		};

		ctx.beginPath();
		disc(cx, cy, R);
		fill(plumage(cx, cy, R));
		if (fine > 0) {
			// the low sun along its edge, but only where the head stands clear of the body
			ctx.save();
			outside(body);
			ctx.clip('evenodd');
			const sunward = atan2(light.y, light.x);
			const reach = acos(-RIM / (2 * R));
			const [ox, oy] = [cx - light.x * RIM, cy - light.y * RIM];
			ctx.beginPath();
			ctx.arc(cx, cy, R, sunward - reach, sunward + reach);
			ctx.arc(ox, oy, R, sunward + PI - reach, sunward - PI + reach, true);
			fill(ink.glow, 0.85 * fine);
			ctx.restore();
		}

		// A blink now and then, each bird in its own time. Asleep, the eye stays shut.
		const own = (pose.breath ?? 0) * 2.39;
		const since = min((pose.clock + own) % 4.3, (pose.clock + own * 1.7) % 6.7);
		const blink = pose.feet && since < 0.18 ? sin((PI * since) / 0.18) : 0;
		const lid = max(blink, smooth(0.3, 0.8, tuck));
		const cheek = shaded(cx, cy, R, ink.shade, ink.cheek, 0.05, 0.6);
		const seeing = smooth(6, 11, size); // from far off, the eye is lost in the face
		for (const k of [1, -1]) {
			if (marking(FACE.map((d) => out(d, k)))) fill(cheek);
			const e = out(EYE, k);
			if (away(e) > 0 || !seeing) continue;
			if (fine > 0) {
				// the crease running back from the eye
				if (marking(CREASE.map((d) => out(d, k)))) fill(ink.dark, fine);
				// and the rosette at the corner of the mouth
				const gape = out(GAPE, k);
				ctx.beginPath();
				disc(...to(add(centre, scale(gape, head))), 0.1 * R * clamp(-3 * away(gape), 0, 1));
				fill(ink.yolk, fine);
			}
			// the eye is drawn flat on the side of the head: across is toward the bill
			const up = unit(add(u, scale(e, -dot(u, e))));
			const [ax, ay] = flat(cross(up, e));
			const [bx, by] = flat(up);
			ctx.save();
			ctx.translate(...to(add(centre, scale(e, head))));
			ctx.transform(ax * R * k, -ay * R * k, bx * R, -by * R, 0, 0);
			if (fine > 0) {
				// the slate wedge above it and the bar beneath
				ctx.beginPath();
				ctx.moveTo(-0.2, 0.04);
				ctx.lineTo(-0.02, 0.4);
				ctx.lineTo(0.2, 0.04);
				ctx.moveTo(-0.17, -0.2);
				ctx.lineTo(0.17, -0.2);
				ctx.lineTo(0.14, -0.3);
				ctx.lineTo(-0.14, -0.3);
				fill(ink.slate, fine);
			}
			ctx.scale(1, 1 - 0.88 * lid);
			ctx.beginPath();
			disc(0, 0, 0.2);
			fill(ink.ember, seeing);
			ctx.beginPath();
			disc(0, 0, 0.13);
			fill(ink.dark, seeing);
			// and close to, a point of light in it
			ctx.beginPath();
			disc(0.04, 0.05, 0.04);
			fill(ink.light, smooth(36, 50, size));
			ctx.restore();
		}

		// The bill is a thin wedge: deep and arched from the side, a narrow blade
		// from the front. Its edges are drawn in two pieces each, meeting where the
		// pale stripe crosses, so the slate base can be filled between them.
		// (a chick's is a stub of the same shape)
		const stub = pose.chick ? 0.8 - 0.3 * young : 1;
		const at = (a, b, k) =>
			on(0.7 + (a - 0.7) * stub, b * stub, k * BILL_WIDTH * clamp((2.2 - a) / 1.4, 0, 1));
		const tip = at(2.2, -0.22, 0);
		const brow = (k) => {
			ctx.moveTo(...at(0.78, 0.62, k));
			ctx.quadraticCurveTo(...at(1, 0.92, k), ...at(1.3, 0.9, k));
		};
		const ridge = (k) => ctx.quadraticCurveTo(...at(2.15, 0.8, k), ...tip);
		const keel = (k) => ctx.quadraticCurveTo(...at(1.7, -0.72, k), ...at(1.15, -0.8, k));
		const stripe = (k) => ctx.quadraticCurveTo(...at(1.62, 0.05, k), ...at(1.15, -0.8, k));
		const jaw = (k) => ctx.quadraticCurveTo(...at(0.9, -0.82, k), ...at(0.66, -0.75, k));
		const root = (k) => ctx.quadraticCurveTo(...at(0.62, 0, k), ...at(0.78, 0.62, k));
		// orange running to red at the tip
		const flame = ctx.createLinearGradient(...at(0.9, 0, 0), ...tip);
		flame.addColorStop(0.3, ink.accent);
		flame.addColorStop(1, ink.ember);
		// its markings are lines, and thin with it as it turns edge-on
		const line = R * min(1, abs(away(s)) + 0.2);
		const billSide = (k) => {
			ctx.beginPath();
			brow(k);
			ridge(k);
			keel(k);
			jaw(k);
			root(k);
			solid(flame, 0.012 * size);
			// the slate base, edged by a pale stripe that bows toward the tip
			ctx.beginPath();
			brow(k);
			stripe(k);
			jaw(k);
			root(k);
			fill(ink.slate);
			ctx.beginPath();
			ctx.moveTo(...at(1.3, 0.9, k));
			stripe(k);
			stroke(ink.yolk, 0.1 * line);
			if (!fine) return;
			// the pale ridge where the bill meets the face, and a groove in the red
			ctx.beginPath();
			ctx.moveTo(...at(0.81, 0.6, k));
			ctx.quadraticCurveTo(...at(0.7, 0, k), ...at(0.72, -0.72, k));
			ctx.moveTo(...at(1.73, 0.7, k));
			ctx.quadraticCurveTo(...at(1.93, 0, k), ...at(1.63, -0.58, k));
			stroke(ink.yolk, 0.06 * line, 0.7 * fine);
			// the line of the mouth
			ctx.beginPath();
			ctx.moveTo(...at(0.7, -0.4, k));
			ctx.quadraticCurveTo(...at(1.55, -0.36, k), ...tip);
			stroke(ink.dark, 0.035 * R, 0.5 * fine);
		};
		const near = away(s) > 0 ? -1 : 1;
		ctx.save();
		ctx.lineCap = 'butt';
		// turned away from us it is beyond the head, which hides what it overlaps
		const hiding = R * smooth(0, 0.25, away(f));
		if (hiding > 0) {
			outside(() => disc(cx, cy, hiding));
			ctx.clip('evenodd');
		}
		// its top and underside, which only show from in front
		ctx.beginPath();
		brow(1);
		ridge(1);
		ctx.quadraticCurveTo(...at(2.15, 0.8, -1), ...at(1.3, 0.9, -1));
		ctx.quadraticCurveTo(...at(1, 0.92, -1), ...at(0.78, 0.62, -1));
		ctx.moveTo(...tip);
		keel(1);
		jaw(1);
		ctx.lineTo(...at(0.66, -0.75, -1));
		ctx.lineTo(...at(1.15, -0.8, -1));
		fill(flame);
		// the far side shows only from nearly head-on
		if (abs(away(s)) + BILL_WIDTH * 0.7 * away(f) < 0) billSide(-near);
		billSide(near);
		ctx.restore();

		// A catch, carried crosswise: silver slips hanging either side of the bill,
		// swinging a little with the wingbeat. Too small to make out from far off.
		const catching = pose.fish ? pose.fishShow * smooth(7, 13, size) : 0;
		for (let i = 0; catching > 0 && i < pose.fish; i++) {
			const held = add(centre, combo(f, (1.02 + 0.27 * i) * head, u, -0.42 * head, s, 0));
			const swing = 0.14 * sin(beat + 2 * i) * working;
			for (const k of [-near, near]) {
				const hang = combo([0, -1, 0], 0.95 - 0.08 * i, s, 0.4 * k, f, swing - 0.08);
				const [hx, hy] = to(held);
				const [tx, ty] = to(add(held, scale(hang, head)));
				// a leaf from where it is gripped to the tip of its tail
				const [wx, wy] = [(hy - ty) * 0.14, (tx - hx) * 0.14];
				const along = (t, side) => [hx + (tx - hx) * t + wx * side, hy + (ty - hy) * t + wy * side];
				loop([along(0, 0.6), along(0.35, 1), [tx, ty], [tx, ty], along(0.35, -1), along(0, -0.6)]);
				fill(ink.cheek, catching);
				if (fine > 0) stroke(ink.slate, 0.012 * size, 0.7 * fine * catching);
			}
		}
	}

	ctx.lineCap = ctx.lineJoin = 'round';
	if (pose.feet) {
		// a little shade on the ground under it
		ctx.beginPath();
		ctx.ellipse(pose.feet.x, pose.feet.y + 0.012 * size, 0.24 * size, 0.04 * size, 0, 0, PI * 2);
		fill(ink.depth, 0.2);
	}

	// Furthest parts first. The wing on the far side goes behind the body, and as
	// the bird turns it is faded across from one to the other.
	const near = away(S) > 0 ? -1 : 1;
	const hidden = (k) => smooth(0.05, 0.25, away(S) * k);
	for (const k of [-near, near]) if (hidden(k) > 0) wing(k, 1);
	tail();
	leg(-near, ink.shank);
	leg(near, ink.accent);
	torso();

	// Flying away from us, the head is beyond the shoulders: the round of the
	// body hides it, more of it the more squarely the bird has turned.
	const shoulders = GIRTH * size * smooth(0, 0.7, away(F));
	ctx.save();
	if (shoulders > 0) {
		outside(() => disc(x, y, shoulders));
		ctx.clip('evenodd');
	}
	face();
	ctx.restore();

	// Coming at us chest first, or with its back turned away, the body is in
	// front of where the wings join it, and covers them from the root outward.
	const tucked = max(smooth(0.3, 0.7, -away(F)), smooth(0.6, 0.9, away(U)));
	const [sx, sy] = flat(S);
	for (const k of [-near, near]) {
		if (hidden(k) === 1) continue;
		ctx.save();
		if (tucked > 0) {
			const clear = (-0.6 * (1 - tucked) * k * size) / (hypot(sx, sy) || 1);
			outside(() => body(sx * clear, -sy * clear));
			ctx.clip('evenodd');
		}
		wing(k, 1 - hidden(k));
		ctx.restore();
	}
}
