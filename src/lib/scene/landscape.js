import { clamp, mulberry32, noise, smooth } from './rand.js';

// Where the light comes from (upper left), as a direction on screen.
const LIGHT = { x: -0.55, y: -0.83 };

/**
 * Lays out the picture for a W×H viewport as plain shapes: lists of points with
 * a tone (0 paper … 7 deepest rock). The surroundings are kept spare; the
 * detail is in the headland, which is built from flat planes of rock that are
 * lighter where they face the light and darker where they turn under.
 */
export function buildLandscape(W, H, seed, words = { right: 0, bottom: 0 }) {
	const rnd = mulberry32(seed);
	const jitter = (amount) => (rnd() * 2 - 1) * amount;
	const portrait = W < H;
	const u = clamp(Math.min(W, H * 1.6) / 360, 2.6, 6); // the scene's unit of length
	const bird = (portrait ? 8 : 6.5) * u; // a puffin's body length, standing on the headland
	// Side by side on a wide screen. On a tall one the headland sits underneath
	// the words: `words` is how far across and down they reach, plus room for a bird to stand.
	const lip = portrait
		? { x: W * 0.58, y: clamp(words.bottom + H * 0.09 + 1.45 * bird, H * 0.52, H * 0.74) }
		: { x: W * 0.75, y: H * 0.42 };
	const horizon = Math.round(portrait ? lip.y + H * 0.17 : H * 0.64);
	const shore = portrait ? Math.min(lip.y + H * 0.42, H * 0.97) : H * 0.9;

	// A band of facets running in from one side of a rock. `profile` walks down
	// the rock's edge; `side` is -1 where it faces left, +1 where it faces right.
	function planes(profile, side, depth, tones) {
		const inner = profile.map((p) => ({
			x: p.x - side * depth * (0.7 + rnd() * 0.6),
			y: p.y + jitter(depth * 0.18)
		}));
		const facets = [];
		for (let i = 0; i < profile.length - 1; i++) {
			const a = profile[i];
			const b = profile[i + 1];
			const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
			// outward normal of this stretch of edge, against the light
			const facing = side * (((b.y - a.y) / length) * LIGHT.x - ((b.x - a.x) / length) * LIGHT.y);
			facets.push({ points: [a, b, inner[i + 1], inner[i]], tone: tones(facing) + jitter(0.18) });
		}
		return { inner, facets };
	}

	// ---- the headland ----
	const drop = shore - lip.y;
	// the line of the face: cut back beneath the lip, returning to a skirt at the foot
	const faceAt = (y) => {
		const v = (y - lip.y) / drop;
		const hollow = W * 0.022 * smooth(0, 0.3, v) * (1 - smooth(0.55, 1, v));
		return lip.x + 3.2 * u + hollow - W * 0.05 * smooth(0.72, 1, v);
	};
	const shelves = [0.2, 0.44, 0.68].map((v) => ({
		y: lip.y + drop * (v + rnd() * 0.06),
		jut: (11 + rnd() * 3) * u,
		thick: (4 + rnd() * 2) * u
	}));

	const face = [
		lip,
		{ x: lip.x + 0.5 * u, y: lip.y + 2.6 * u },
		{ x: lip.x + 3.2 * u, y: lip.y + 5 * u }
	];
	const ledges = [];
	let y = lip.y + 5 * u;
	for (const shelf of [...shelves, null]) {
		const until = shelf ? shelf.y : shore;
		while (until - y > 10 * u) {
			y += (5 + rnd() * 6) * u;
			face.push({ x: faceAt(y) + jitter(1.8 * u), y });
		}
		if (!shelf) break;
		const back = faceAt(shelf.y) + 0.8 * u;
		const tip = back - shelf.jut;
		face.push(
			{ x: back, y: shelf.y },
			{ x: tip, y: shelf.y + 0.4 * u },
			{ x: tip - 0.4 * u, y: shelf.y + 1.9 * u },
			{ x: tip + shelf.jut * 0.5, y: shelf.y + shelf.thick },
			{ x: back + 0.8 * u, y: shelf.y + shelf.thick * 2 }
		);
		ledges.push({ tip, back, y: shelf.y });
		y = shelf.y + shelf.thick * 2;
	}
	const foot = { x: faceAt(shore), y: shore };
	face.push(foot);

	// the turf: rounding over the lip, then climbing inland
	const crestAt = (x) => {
		const inland = Math.max(0, x - lip.x);
		const across = inland / (W - lip.x);
		const shoulder = 4 * u * (1 - Math.min(1, inland / (6 * u))) ** 2;
		const climb = H * (portrait ? 0.06 : 0.15) * across ** 0.85;
		const roll = (noise((x / u) * 0.035, 3) - 0.5) * H * 0.05 * Math.min(1, across * 4);
		return lip.y - 4 * u + shoulder - climb + roll;
	};
	const crest = [];
	for (let x = lip.x; x < W + 8; x += 8) crest.push({ x, y: crestAt(x) });

	// the waterline curls down out of frame as the headland turns toward us
	const reach = W - foot.x;
	const waterline = [
		{ x: foot.x + reach * 0.22, y: shore + (H - shore) * 0.1 },
		{ x: foot.x + reach * 0.48, y: shore + (H - shore) * 0.45 },
		{ x: foot.x + reach * 0.68, y: H + 4 }
	];
	const outline = [...face, ...waterline, { x: W + 8, y: H + 4 }, ...crest.toReversed()];

	const front = planes(face, -1, 9 * u, (facing) => 4.7 - 1.9 * facing);
	const behind = planes(front.inner, -1, 16 * u, (facing) => 5 - 0.5 * facing);
	// two broad planes behind the face give the mass some form without any texture:
	// a paler shoulder under the turf, and deeper shade toward the foot
	const mass = [
		{
			points: [
				{ x: lip.x + 24 * u, y: lip.y - drop },
				{ x: lip.x + 66 * u, y: lip.y - drop },
				{ x: lip.x + 44 * u, y: lip.y + drop * 0.56 },
				{ x: lip.x + 21 * u, y: lip.y + drop * 0.42 }
			],
			tone: 4.85
		},
		{
			points: [
				{ x: foot.x + 12 * u, y: H + 4 },
				{ x: foot.x + 16 * u, y: shore - drop * 0.12 },
				{ x: lip.x + 36 * u, y: lip.y + drop * 0.6 },
				{ x: W + 8, y: lip.y + drop * 0.3 },
				{ x: W + 8, y: H + 4 }
			],
			tone: 5.45
		}
	];

	// turf: a soft cap on the headland and on each shelf
	const sod = (x) => (2.3 + 1.4 * noise((x / u) * 0.22, 9)) * u;
	const turf = [
		{
			points: [
				...crest,
				...crest.toReversed().map((p) => ({ x: p.x, y: p.y + sod(p.x) })),
				{ x: lip.x + 0.5 * u, y: lip.y + 2.6 * u }
			],
			tone: 2.3
		},
		...ledges.map((ledge) => ({
			points: [
				{ x: ledge.tip + 0.3 * u, y: ledge.y + 0.2 * u },
				{ x: ledge.back, y: ledge.y - 0.2 * u },
				{ x: ledge.back + 0.5 * u, y: ledge.y + 1.1 * u },
				{ x: ledge.tip + 0.6 * u, y: ledge.y + 1.4 * u }
			],
			tone: 2.5
		}))
	];

	// boulders where it meets the water
	const boulders = [];
	const foam = [];
	for (let n = 0; n < 3; n++) {
		const cx = foot.x - (4 + n * 9 + rnd() * 3) * u;
		const cy = shore + (0.6 + n * 0.9) * u;
		const rx = (3 + rnd() * 2.5) * u;
		const ry = (2 + rnd() * 1.6) * u;
		const points = [];
		for (let k = 0; k <= 6; k++) {
			const angle = Math.PI + (Math.PI * k) / 6;
			const r = 0.8 + rnd() * 0.3;
			points.push({ x: cx + Math.cos(angle) * rx * r, y: cy + Math.sin(angle) * ry * r });
		}
		boulders.push({ points, tone: 4.9 });
		boulders.push({
			points: [points[0], points[1], points[2], points[3], { x: cx, y: cy - ry * 0.2 }],
			tone: 3.7
		});
		foam.push({ x: cx, y: cy + 0.3 * u, half: rx * 1.2, phase: rnd() * 6 });
	}
	foam.push({
		x: foot.x - 2 * u + reach * 0.1,
		y: shore + 0.3 * u,
		half: reach * 0.1,
		phase: rnd() * 6
	});

	// the shadow the headland lays on the water under it
	const shadow = {
		x: foot.x + reach * 0.3,
		y: shore + 2 * u,
		rx: reach * 0.48,
		ry: (H - shore) * 1.3
	};

	// ---- a sea stack standing off it, further out ----
	const far = 0.78; // how much smaller things are at the stack's distance
	const stackTop = horizon - H * (portrait ? 0.07 : 0.1);
	const stackFoot = horizon + (H - horizon) * 0.3;
	// How far down the picture the water lies under something drawn at `scale`: the
	// shore at the headland's distance, the stack's foot at the stack's, the horizon
	// far out.
	const steep = Math.log((stackFoot - horizon) / (shore - horizon)) / Math.log(far);
	const waterAt = (scale) => horizon + (shore - horizon) * scale ** steep;
	const stackX = W * (portrait ? 0.2 : 0.56);
	const half = (portrait ? 6 : 10) * u;
	const side = (sign) => {
		const points = [{ x: stackX + sign * half * 0.82, y: stackTop }];
		for (let k = 1; k <= 4; k++) {
			const v = k / 4;
			points.push({
				x: stackX + sign * half * (0.85 + (sign < 0 ? 0.5 : 0.25) * v ** 1.4) + jitter(1.4 * u),
				y: stackTop + (stackFoot - stackTop) * v
			});
		}
		return points;
	};
	const left = side(-1);
	const right = side(1);
	const stack = {
		outline: [...left, ...right.toReversed()],
		facets: [
			...planes(left, -1, half * 0.8, (facing) => 4 - 1.6 * facing).facets,
			...planes(right, 1, half * 0.7, (facing) => 4.2 - 1.6 * facing).facets
		],
		tone: 4.1,
		turf: [
			{
				points: [
					{ x: left[0].x - 0.4 * u, y: stackTop },
					{ x: right[0].x + 0.4 * u, y: stackTop },
					{ x: right[0].x + 0.2 * u, y: stackTop + 1.6 * u },
					{ x: stackX, y: stackTop + 1.2 * u },
					{ x: left[0].x - 0.2 * u, y: stackTop + 1.8 * u }
				],
				tone: 2.3
			}
		]
	};
	const stackWidth = right[4].x - left[4].x;
	foam.push({
		x: left[4].x + stackWidth / 2,
		y: stackFoot,
		half: stackWidth / 2 + 2 * u,
		phase: rnd() * 6
	});
	// its reflection: how wide it is at the waterline, and how far down it reaches
	const mirror = {
		x: left[4].x + stackWidth / 2,
		y: stackFoot,
		half: stackWidth / 2,
		reach: (stackFoot - stackTop) * 0.55
	};

	// ---- where puffins stand: the spot under their feet, how big they are there,
	// how far they can shuffle either way, and which way the open air is ----
	// A sparse colony: a few well apart on the turf, every other shelf, one on the stack.
	const perches = [];
	for (const [n, ledge] of ledges.entries()) {
		if (n % 2) continue;
		perches.push({ x: ledge.tip + 5 * u, y: ledge.y + 0.5 * u, scale: 1, room: 2.5 * u, exit: -1 });
	}
	for (let x = lip.x + 8 * u; x < W - 10 * u; x += (2.6 + rnd() * 1.2) * bird) {
		perches.push({ x, y: crestAt(x) + 0.6 * u, scale: 1, room: 6 * u, exit: -1, turf: true });
	}
	perches.push({
		x: stackX - (portrait ? 0 : 2 * u),
		y: stackTop + 0.4 * u,
		scale: far,
		room: 1.5 * u,
		exit: -1
	});
	// Nests: spots in the grass, in every other gap between where birds stand. With
	// only two birds up there, the one nest goes beyond them, to leave them the gap.
	const roosts = perches.filter((perch) => perch.turf).map((perch) => perch.x);
	const beyond = roosts.length === 2 && roosts[1] + 1.6 * bird < W - 12 * u;
	const nests = [];
	for (let n = 0; n + 1 < roosts.length; n += 2)
		nests.push({ x: beyond ? roosts[1] + 1.6 * bird : (roosts[n] + roosts[n + 1]) / 2 });

	const blades = [];
	const tuft = (x, top, chance, tallest) => {
		if (rnd() < chance) {
			blades.push({
				x,
				y: top,
				height: (1.2 + rnd() * tallest) * u,
				phase: rnd() * 6.28,
				flower: rnd() < 0.07
			});
		}
	};
	for (let x = lip.x + u; x < W; x += 1.6 * u)
		tuft(x + jitter(0.5 * u), crestAt(x) + 0.3 * u, 0.7, 2.2);
	for (const ledge of ledges) {
		for (let x = ledge.tip + 2 * u; x < ledge.back; x += 1.8 * u)
			tuft(x, ledge.y + 0.3 * u, 0.5, 1.2);
	}
	for (let x = left[0].x + u; x < right[0].x; x += 1.8 * u) tuft(x, stackTop + 0.2 * u, 0.5, 1.2);

	// ---- the plain parts ----
	// two low headlands far off, the further one longer and fainter
	const ridge = (length, height, lump, tone) => {
		const points = [{ x: 0, y: horizon }];
		for (let n = 0; n <= 40; n++) {
			const v = n / 40;
			const rise =
				Math.sin(Math.PI * (0.32 + 0.68 * v)) ** 1.5 * (0.7 + 0.3 * noise(v * 3.2, lump));
			points.push({ x: v * length, y: horizon - height * rise });
		}
		return { points, top: horizon - height, tone };
	};
	const isles = [
		ridge(W * (portrait ? 0.5 : 0.3), H * 0.022, 2, 0.9),
		ridge(W * (portrait ? 0.26 : 0.16), H * 0.036, 7, 1.7)
	];

	// swell: broad pools of light that roll in from the horizon (depth 0) to our feet (1)
	const swell = [];
	for (let n = 0; n < 7; n++) {
		swell.push({ depth: (n + rnd() * 0.6) / 7, x: rnd() * W, span: 0.6 + rnd() * 0.8 });
	}

	// the slivers of light that make up the orb's path across the water: long ones
	// down its middle, shorter ones straying to either side
	const glints = [];
	for (let n = 0; n < 48; n++) {
		const span = 0.25 + rnd() ** 1.5;
		glints.push({
			depth: (n + rnd()) / 48,
			span,
			aside: (rnd() - rnd()) * (1.35 - span),
			phase: rnd() * 6.28,
			pale: n % 3 === 0
		});
	}

	// brushwork on the water: long faint strokes, finer and closer far out
	const strokes = [];
	for (let n = 0; n < 260; n++) {
		const near = rnd() ** 0.6;
		strokes.push({
			x: rnd() * W,
			near,
			length: (14 + rnd() * 44) * u * (0.3 + near),
			thick: (0.25 + rnd() * 0.8) * u * (0.25 + near),
			weight: 0.3 + rnd() * 0.7,
			dark: rnd() < 0.3
		});
	}

	const stars = [];
	for (let n = Math.round((W * horizon) / 17000); n > 0; n--) {
		const star = {
			x: rnd() * W,
			y: rnd() ** 1.3 * (horizon - 14 * u),
			r: (0.18 + rnd() ** 3 * 0.34) * u,
			phase: rnd() * 6.28,
			rate: 0.25 + rnd() * 0.5
		};
		// none behind the words, whose column is never wider than this
		if (star.y > words.bottom || star.x > words.right) stars.push(star);
	}

	// The sun sits low in the gap between the stack and the headland, where the
	// flock crosses it, and leaves the open sky to the left for words.
	const radius = clamp(Math.min(W, H) * 0.05, 6 * u, 12 * u);
	const orb = { x: W * (portrait ? 0.4 : 0.655), y: horizon - radius - H * 0.04, r: radius };

	return {
		W,
		H,
		u,
		bird,
		horizon,
		shore,
		orb,
		isles,
		swell,
		glints,
		strokes,
		foam,
		shadow,
		mirror,
		stars,
		stack,
		cliff: { outline, facets: [...mass, ...behind.facets, ...front.facets], tone: 5.1, turf },
		boulders,
		blades,
		perches,
		nests,
		ledges,
		faceAt,
		// the stretch of turf a bird can walk along
		turf: { lo: lip.x + 6 * u, hi: W - 5 * u },
		lip,
		crestAt,
		waterAt,
		// Open water a bird can put down on, clear of the stack, the boulders and the
		// headland: how far across the picture, and between which distances (as scales).
		pool: {
			left: W * (portrait ? 0.14 : 0.2),
			right: lip.x - W * (portrait ? 0.16 : 0.15),
			far: 0.86,
			near: 0.98
		},
		far,
		// The loop a flying bird follows (on screen): low over the water and across
		// the sun, clear of the words.
		wheel: {
			x: lip.x - W * (portrait ? 0.3 : 0.16),
			y: portrait ? lip.y + H * 0.04 : horizon - H * 0.07,
			rx: W * (portrait ? 0.2 : 0.105)
		}
	};
}
