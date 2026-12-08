import { STANDING_HEIGHT, STANDING_PITCH } from './puffin.js';
import { clamp, mulberry32, smooth, wrap } from './rand.js';

const { cos, sin, atan2, hypot, exp, abs, PI } = Math;

const ease = (value, to, rate, dt) => value + (to - value) * (1 - exp(-rate * dt));
const easeAngle = (value, to, rate, dt) => value + wrap(to - value) * (1 - exp(-rate * dt));
// A standing bird turns by way of the side facing us, never by showing its back,
// and comes to rest facing somewhere in the front half.
const turnInView = (value, to, rate, dt) =>
	wrap(ease(wrap(value + PI / 2), wrap(to + PI / 2), rate, dt) - PI / 2);
const inView = (yaw) => (sin(yaw) > 0 ? -yaw : yaw);
const gap = (a, b) => hypot(b.x - a.x, b.y - a.y, b.z - a.z);
const toward = (a, b) => ({ x: b.x - a.x, y: b.y - a.y, z: b.z - a.z });

/**
 * The puffins. They live in a shallow 3D space (x across, y down, z away from
 * us) and are drawn smaller the further out they are, so a bird circling out to
 * sea really does recede and come back.
 *
 * They mostly keep their own counsel: standing about, looking around, preening,
 * and every so often one goes for a fly and comes home. The pointer never pushes
 * a bird around. A bird near it glances over; the one it comes to rest on perks
 * up, gets restless, and a couple of seconds later flies. For birds in the air
 * the pointer is a faint pull on the loop they follow.
 *
 * In the air a puffin is flown like a small aeroplane: it has a heading, a
 * climb angle and a speed, and can only change them so fast, which is what
 * gives it smooth arcs, banked turns, a real drop off the cliff and a braking
 * flare onto its perch.
 *
 *   perched → coil → launch → fly → approach → final → settle → perched
 *
 * Some flights are fishing trips. The bird comes down on open water, floats and
 * paddles about, dives, and comes up with a catch; then it runs across the
 * surface to get airborne and carries the fish home.
 *
 *   fly → toWater → afloat → dive → afloat → lift → approach
 *
 * On the turf they have more room and do more with it. They walk, a step at a
 * time, and one will go and stand by a neighbour and the two knock bills. By
 * night most of them lie down and sleep.
 *
 * There are nests in the grass up there, and a nest keeps time. For a couple of
 * minutes there is an egg in it, which whoever is passing will sit on. It
 * hatches; the chick is fed what the others bring home, grows, tries its wings,
 * and after a few minutes more flies off. Then nothing for a little, and round
 * again.
 *
 * None of this starts when the page opens. What the colony is doing is a matter
 * of what time it is (`now`, in milliseconds): the same for everyone looking at
 * the same moment, different whenever you come back.
 */
export function createColony(land, { night = false, now = Date.now() } = {}) {
	// Time is cut into stretches of a few minutes, each with its own run of luck.
	// The colony is started a little before the present stretch began and run
	// forward to now, unseen.
	const STRETCH = 240;
	const stretchNow = Math.floor(now / 1000 / STRETCH);
	const began = stretchNow * STRETCH - 75; // seconds, on the same clock as `now`
	const rnd = mulberry32(Math.imul(stretchNow, 0x9e3779b1));
	const { u, W, H, bird: B } = land; // B: a puffin's body length at the cliff's distance
	// A real puffin covers some eighty body lengths a second on 300 to 400
	// wingbeats a minute. The beat is kept true; the speed is as much of the
	// truth as stays calm on a page.
	const CRUISE = 10 * B;
	const LIFTOFF = 5.3 * B; // the airspeed at which the wings start to carry it
	const GRAVITY = 20 * B;
	const FLOAT = 0.13 * B; // how far a floating bird's middle rides above the water
	const PLUNGE = 0.45; // how long a dive takes to carry it out of sight
	const STRIDE = 0.2 * B; // one step
	const SPACE = 1.25 * B; // how near each other two birds on the turf will stand
	const BILLING = 1.08 * B; // unless they have come together to knock bills
	const REST_PITCH = 0.36; // lying down, breast a little higher than tail
	const NEST = 400; // a nest's whole round, in seconds
	const EGG = 0.3; // the share of it there is an egg for
	const CHICK = 0.9; // and by when the chick has grown and gone
	const D = 240 * u; // viewing distance: things at depth z are drawn D / (D + z) as big
	const eye = { x: land.orb.x, y: land.horizon }; // the vanishing point

	const scaleAt = (z) => D / (D + z);
	const project = (p) => {
		const s = scaleAt(p.z);
		return { x: eye.x + (p.x - eye.x) * s, y: eye.y + (p.y - eye.y) * s, s };
	};
	const place = (x, y, z) => {
		const s = scaleAt(z);
		return { x: eye.x + (x - eye.x) / s, y: eye.y + (y - eye.y) / s, z };
	};
	const jitter = (amount) => (rnd() * 2 - 1) * amount;
	// The height of the sea's surface at a given depth. (The picture's water is not
	// one flat plane in this space: see the landscape's waterAt.)
	const seaAt = (z) => eye.y + (land.waterAt(scaleAt(z)) - eye.y) / scaleAt(z);
	const surface = (p) => ({ x: p.pos.x, y: seaAt(p.pos.z), z: p.pos.z });

	const pointer = { x: -1e4, y: -1e4, quiet: Infinity };
	// the loop a flying bird follows: an ellipse lying flat, out over the water
	const loopDepth = 0.2 * D;
	const home = {
		...place(land.wheel.x, land.wheel.y, loopDepth),
		rx: land.wheel.rx / scaleAt(loopDepth),
		rz: 0.24 * D
	};
	const loop = { ...home };
	let clock = 0;
	let held = null; // the standing bird the pointer is resting on, if it is on one
	let bidden = null; // a bird that was tapped: it goes even if the pointer then leaves
	let caller = null; // the flying bird that is swinging past the pointer, if one is
	let aloof = 3 + rnd() * 4; // until one next may
	let lull = 2 + rnd() * 3; // until the next bird goes for a fly of its own accord
	let foam = []; // marks on the water where a bird has struck it or run across it
	let dark = night;
	let tryst = 8 + rnd() * 20; // until one bird next may go and visit another
	// Nests: spots in the grass. tenant: the grown bird that has business at one,
	// if one has. stage, age: what is in it ('egg', 'chick' or 'empty') and how far
	// along that is. laid: whether the egg has arrived yet. chick: the chick.
	const nests = land.nests.map((nest, n) => ({
		x: nest.x,
		y: land.crestAt(nest.x) + 0.6 * u,
		lag: 0.13 + 0.47 * n,
		tenant: null,
		stage: 'empty',
		age: 0,
		laid: false,
		sat: 0,
		lined: 0, // 0 … 1 how much of a nest has been made of it
		alone: 0, // how long an egg has been waiting for somebody
		chick: null
	}));
	// how long the pointer rests on a bird before it goes: much the same every time, never quite
	const patience = () => 1.3 + rnd() * 0.7;

	const puffins = land.perches.map((perch) => {
		const z = D * (1 / perch.scale - 1);
		const root = place(perch.x, perch.y, z);
		const seaward = perch.exit < 0 ? PI : 0;
		const facing = inView(seaward + jitter(0.5));
		return {
			root,
			room: perch.room,
			onTurf: Boolean(perch.turf),
			seaward,
			// off the headland, always out toward us, so a bird never launches into the rock
			exitYaw: perch.scale === 1 ? PI + rnd() * 0.35 : seaward + jitter(0.4),
			state: 'perched',
			t: 0,
			feet: { ...root },
			pos: { x: root.x, y: root.y - STANDING_HEIGHT * B, z },
			from: null,
			vy: 0,
			yaw: facing,
			facing,
			climb: 0,
			speed: 0,
			pitch: STANDING_PITCH,
			roll: 0,
			headYaw: facing,
			headPitch: 0,
			headRoll: 0,
			gaze: { yaw: facing, pitch: 0, tilt: 0 },
			idle: rnd() * 4,
			act: null,
			step: 0, // how far along the perch it has wandered
			stroll: 0, // where it means to wander to
			gait: 0, // how far through its stride: a step every half turn
			way: 1, // which way it is stepping
			reach: STRIDE, // how long a step it is taking
			afoot: 0, // 1 while its feet are placed by its stride, 0 when both are under it
			walk: 0, // 0 standing … 1 in full stride
			trek: false, // going far enough to turn and face the way first
			pace: 1,
			stumble: 0, // how far a bad landing carries it on
			rest: 0, // 0 standing … 1 lying down
			tuck: 0, // 0 … 1 head drawn back and eye shut, asleep
			knock: 0, // the shake of its head, knocking bills
			owl: false, // one that stays up at night
			drowsy: 2 + rnd() * 10, // after dark, until it goes to sleep
			errand: null, // what it is walking somewhere to do
			guest: null, // the bird on its way over to it
			rehome: null, // somewhere else to come back to, chosen as it leaves
			bath: null, // what it is doing to wash, on the water
			stir: 0, // how restless the pointer has made it, 0 … 1
			patience: patience(),
			staying: 0, // for a while after landing, it won't set off again of its own accord
			breath: rnd() * 6,
			hop: 0,
			sway: 0,
			crouch: 0,
			spread: 0,
			gear: 1,
			beat: rnd() * 6,
			amp: 0,
			mean: 0,
			rate: 6,
			stamina: 0,
			toSea: 0,
			closest: Infinity,
			fishing: false, // this flight ends on the water
			spot: null, // where on the water it means to come down
			fish: 0, // how many it is carrying in its bill
			keep: 0, // how long it will go on holding them once home
			dwell: 0, // until it next dives, or leaves the water
			wander: 0, // until it next changes its mind about where to paddle
			heading: 0,
			paddle: 0,
			look: 0, // where its head is turned, from straight ahead
			peer: 0, // head down to look under the surface
			under: 0, // how long this dive keeps it down
			trail: 0, // how far until its feet next mark the water
			cruise: CRUISE * (0.9 + rnd() * 0.22),
			orbit: 0.75 + rnd() * 0.4,
			lift: jitter(1.1 * B)
		};
	});

	// one always stays up, and now and then another
	for (const p of puffins) p.owl = rnd() < 0.15;
	puffins[Math.floor(rnd() * puffins.length)].owl = true;

	const grounded = (p) => p.state === 'perched' || p.state === 'coil' || p.state === 'settle';
	const WET = ['afloat', 'dive', 'lift']; // on the water
	// standing about with nothing on: free to be sent off, or called on
	const free = (p) =>
		p.state === 'perched' &&
		!p.errand &&
		!p.guest &&
		!p.fish &&
		!['sleep', 'bill', 'stumble'].includes(p.act?.kind);
	const standingAt = (p) => ({ x: p.feet.x, y: p.feet.y - STANDING_HEIGHT * B, z: p.feet.z });
	// the pointer only counts while it has moved lately; parked, it is forgotten
	const attentive = () => pointer.quiet < 5;
	// Where the pointer is from a bird, and how far in the scene's units at the
	// bird's depth (so the pull of the pointer doesn't depend on how big birds are).
	const reach = (p) => {
		const seen = project(p.pos);
		const dx = pointer.x - seen.x;
		const dy = pointer.y - seen.y;
		return { dx, dy, far: hypot(dx, dy) / (u * seen.s), unit: u * seen.s };
	};
	const beside = (far) => smooth(22, 6, far) ** 2;
	// The standing bird the pointer is on: the nearest within a body length or so.
	function under() {
		let found = null;
		let nearest = (1.3 * B) / u;
		for (const p of puffins) {
			const { far } = reach(p);
			if (p.state === 'perched' && far < nearest) [found, nearest] = [p, far];
		}
		return found;
	}

	// ---- flying ----

	function wings(p, amp, mean, rate, dt) {
		p.amp = ease(p.amp, amp, 9, dt);
		p.mean = ease(p.mean, mean, 9, dt);
		p.rate = ease(p.rate, rate, 5, dt);
	}

	// Turn, climb and accelerate toward a wanted direction, no faster than a bird can.
	function steer(p, want, dt, { speed = p.cruise, agile = 1, grip = 1.6 } = {}) {
		const level = hypot(want.x, want.z) || 1e-6;
		const turn = clamp(wrap(atan2(want.z, want.x) - p.yaw) * 2.5, -2.8 * agile, 2.8 * agile);
		const climb = clamp(atan2(-want.y, level), -0.7, 0.55);
		p.yaw = wrap(p.yaw + turn * dt);
		p.climb += clamp((climb - p.climb) * 3, -1.6 * agile, 1.6 * agile) * dt;
		// climbing costs speed, diving buys it back
		p.speed += ((speed - p.speed) * grip - 0.3 * GRAVITY * sin(p.climb)) * dt;
		p.speed = clamp(p.speed, 0.12 * CRUISE, 2.8 * CRUISE);
		const forward = cos(p.climb) * p.speed;
		p.pos.x += cos(p.yaw) * forward * dt;
		p.pos.z += sin(p.yaw) * forward * dt;
		p.pos.y -= sin(p.climb) * p.speed * dt;
		p.roll = ease(p.roll, clamp(turn * 0.32, -0.7, 0.7), 6, dt);
		p.pitch = ease(p.pitch, p.climb * 0.75 + 0.04, 8, dt);
		// work harder climbing or catching up; hold the wings out on a steep descent
		const effort = clamp(0.8 + 1.3 * sin(p.climb) + (speed - p.speed) / CRUISE, 0.3, 1.4);
		if (p.climb < -0.32) wings(p, 0.08, 0.28, 5.5, dt);
		else wings(p, 0.36 + 0.2 * effort, 0.12, 5 + effort, dt);
		p.spread = ease(p.spread, 1, 10, dt);
		p.gear = ease(p.gear, 0, 4, dt);
		p.headYaw = p.yaw + turn * 0.15;
		p.headPitch = p.pitch * 0.4;
		p.headRoll = ease(p.headRoll, 0, 6, dt);
	}

	// Rock is solid. A bird over the headland, or beside its face, is in front of it
	// and stays there until it is out over open water: it leaves straight out from
	// the lip, at the height it is at.
	const overLand = (p) => project(p.pos).x > land.lip.x - 1.2 * B;
	const offLip = (y) => ({ x: land.lip.x - 6 * B, y, z: -B });

	// Follow the loop: along its tangent, corrected toward the rim, so a bird far
	// away heads in and a bird on it keeps wheeling.
	function circuit(p) {
		const rx = loop.rx * p.orbit;
		const rz = loop.rz * p.orbit;
		const qx = (p.pos.x - loop.x) / rx;
		const qz = (p.pos.z - loop.z) / rz;
		const rho = hypot(qx, qz) || 1e-3;
		const pull = clamp((1 - rho) * 1.5, -2.5, 1);
		const want = { x: ((qz + qx * pull) / rho) * rx, y: 0, z: ((-qx + qz * pull) / rho) * rz };
		const level = hypot(want.x, want.z);
		want.y = clamp((loop.y + p.lift - p.pos.y) / (3 * B), -0.5, 0.5) * level;
		for (const q of puffins) {
			const apart = gap(p.pos, q.pos);
			if (q === p || q.state !== 'fly' || apart > 1.6 * B || apart === 0) continue;
			const push = (level * 0.7 * (1 - apart / (1.6 * B))) / apart;
			want.x += (p.pos.x - q.pos.x) * push;
			want.y += (p.pos.y - q.pos.y) * push;
			want.z += (p.pos.z - q.pos.z) * push;
		}
		const seen = project(p.pos);
		if (seen.y > H - 2 * B * seen.s) want.y -= level;
		if (seen.y < B) want.y += level * 0.6;
		return want;
	}

	// ---- on the water ----

	// Somewhere on the open water, to put down on or to head back toward.
	const berth = (across = rnd(), out = rnd()) => {
		const { left, right, far, near } = land.pool;
		const s = far + out * (near - far);
		return place(left + across * (right - left), land.waterAt(s), D * (1 / s - 1));
	};
	const strayed = (p) => {
		const seen = project(p.pos);
		const { left, right, far, near } = land.pool;
		return seen.x < left || seen.x > right || seen.s < far - 0.02 || seen.s > near + 0.01;
	};
	// A patch of broken water under a bird, `size` body lengths across, gone in `life` seconds.
	const splash = (p, size, life) => {
		foam.push({ x: p.pos.x, z: p.pos.z, half: size * B, born: clock, life });
	};
	// Moving fast across the surface, it breaks the water every so often along its way.
	function patter(p, dt, size) {
		if ((p.trail -= p.speed * dt) > 0) return;
		p.trail = 0.55 * B;
		splash(p, size, 0.9);
	}

	// Riding the water: lifted and tipped by the swell, wings shut, feet out of sight.
	// Washing, it either rears up out of the water and beats its wings, or dips its
	// head and rolls from side to side, throwing water over its back.
	function float(p, dt) {
		const swell = clock * 1.7 + p.pos.x * 0.015;
		const bath = p.bath;
		const through = bath ? 1 - bath.left / bath.span : 0;
		const hard = bath ? smooth(0, 0.2, through) * smooth(1, 0.8, through) : 0;
		const reared = bath?.kind === 'flap' ? hard : 0;
		const rolling = bath?.kind === 'roll' ? hard : 0;
		const riding = seaAt(p.pos.z) - FLOAT - 0.035 * B * sin(swell) - 0.17 * B * reared;
		p.pos.y = ease(p.pos.y, riding, 10, dt);
		p.climb = 0;
		// breast high and tail low, the way they sit; tipped forward to look under
		p.pitch = ease(p.pitch, 0.38 + 0.05 * cos(swell) + 0.3 * p.peer + 0.5 * reared, 7, dt);
		const rocked = 0.05 * sin(clock * 1.1 + p.breath) + 0.5 * rolling * sin(clock * 7.5);
		p.roll = ease(p.roll, rocked, 12, dt);
		p.crouch = ease(p.crouch, 0, 8, dt);
		p.spread = ease(p.spread, Math.max(reared, 0.55 * rolling), 8, dt);
		p.gear = 1;
		if (reared) wings(p, 0.6, 0.2, 7, dt);
		else if (rolling) wings(p, 0.5, 0.3, 6.4, dt);
		else wings(p, 0, 0, 6, dt);
		const dipped = -0.9 * rolling * (0.5 + 0.5 * sin(clock * 3.8));
		p.headYaw = easeAngle(p.headYaw, p.yaw + p.look, 4, dt);
		p.headPitch = ease(p.headPitch, p.peer + dipped, 6, dt);
		p.headRoll = ease(p.headRoll, 0, 5, dt);
	}

	function touchDown(p) {
		p.state = 'afloat';
		p.dwell = 4 + rnd() * 4;
		p.heading = p.yaw;
		p.paddle = p.look = p.peer = p.trail = 0;
		p.wander = 1.2;
		p.bath = null;
		splash(p, 0.9, 1.4);
	}

	// ---- on the ground ----

	// Whatever it was on its way to do, or another was coming to do with it, is off.
	function release(p) {
		if (p.errand?.mate?.guest === p) p.errand.mate.guest = null;
		if (p.errand?.nest) p.errand.nest.tenant = null;
		if (p.act?.nest) p.act.nest.tenant = null;
		if (p.guest) {
			// the one coming over stops where it has got to
			p.guest.errand = null;
			p.guest.stroll = p.guest.step;
		}
		p.errand = p.guest = null;
	}

	function takeOff(p) {
		if (p.state !== 'perched') return;
		// (leaving from a nest, it will not come back down on top of it)
		p.rehome = p.onTurf && (p.act?.nest || onNest(here(p))) ? elsewhere(p, 0.5 * B) : null;
		release(p);
		p.state = 'coil';
		p.t = 0;
		p.act = null;
		p.hop = p.sway = p.knock = p.stumble = 0;
		p.pace = 1;
		p.patience = patience();
	}

	const lookOutToSea = (p) => ({
		yaw: inView(p.seaward + jitter(0.6)),
		pitch: jitter(0.2),
		tilt: 0
	});
	const begin = (p, kind, span, more) => {
		p.act = { kind, span, left: span, side: rnd() < 0.5 ? -1 : 1, ...more };
	};

	// ---- getting about on the turf ----

	// Where along the turf a bird is, and where it stands or is headed for.
	const here = (p) => p.root.x + p.step;
	const spot = (p) => p.root.x + p.stroll;
	const arrived = (p) => abs(p.stroll - p.step) < 0.02 * B;
	const walkTo = (p, x) => {
		p.stroll = x - p.root.x;
		// far enough to turn and face the way; less, and it just steps across
		p.trek = abs(p.stroll - p.step) > 0.4 * B;
	};
	const onNest = (x, clear = B) =>
		nests.some((nest) => nest.stage !== 'empty' && abs(nest.x - x) < clear);
	// The stretch a bird has to itself: as far as its neighbour's room either way.
	// They keep their order along the turf, so nobody has to walk through anybody.
	function stretch(p) {
		let { lo, hi } = land.turf;
		for (const q of puffins) {
			if (q === p || !q.onTurf) continue;
			if (spot(q) < here(p)) lo = Math.max(lo, spot(q) + SPACE);
			else hi = Math.min(hi, spot(q) - SPACE);
		}
		return [lo, hi];
	}
	// Somewhere else on it to go and stand: a fair way off, and not on top of a nest.
	function elsewhere(p, least = 0.8 * B) {
		const [lo, hi] = stretch(p);
		for (let tries = 0; hi > lo && tries < 8; tries++) {
			const x = lo + rnd() * (hi - lo);
			if (abs(x - here(p)) > least && !onNest(x)) return x;
		}
		return null;
	}
	const crowded = (p) =>
		puffins.some((q) => q !== p && q.onTurf && abs(spot(q) - here(p)) < 0.85 * SPACE);
	// A step or two to one side.
	function shuffle(p) {
		if (!p.onTurf) return walkTo(p, p.root.x + jitter(p.room));
		const [lo, hi] = stretch(p);
		const x = clamp(here(p) + jitter(0.35 * B), lo, hi);
		if (hi > lo && !onNest(x)) walkTo(p, x);
	}

	// Over to the nearest neighbour, if it is doing nothing much, to knock bills.
	function visit(p) {
		const others = puffins.filter((q) => q !== p && q.onTurf);
		const between = (q) => others.some((o) => (spot(o) - here(p)) * (spot(o) - spot(q)) < 0);
		const [mate] = others
			.filter((q) => free(q) && !q.act && !q.stir && arrived(q) && !between(q))
			.sort((a, b) => abs(spot(a) - here(p)) - abs(spot(b) - here(p)));
		if (!mate) return false;
		const stop = spot(mate) - Math.sign(spot(mate) - here(p)) * BILLING;
		if (onNest(stop, 0.6 * B) || stop < land.turf.lo || stop > land.turf.hi) return false;
		p.errand = { kind: 'visit', mate };
		mate.guest = p;
		tryst = 18 + rnd() * 25;
		walkTo(p, stop);
		return true;
	}

	// To a chick it can get to, with something for it: to stand over it.
	// (`wait`: if another bird is there already, say so, and it can try again shortly.)
	function seekChick(p, wait = false) {
		const [lo, hi] = stretch(p);
		const within = nests
			.filter((nest) => nest.stage === 'chick' && !nest.chick?.fledged)
			.map((nest) => ({ nest, beside: nest.x - (nest.x < here(p) ? -1 : 1) * 0.68 * B }))
			.filter(({ beside }) => beside > lo && beside < hi)
			.sort((a, b) => abs(a.beside - here(p)) - abs(b.beside - here(p)));
		const open = within.find(({ nest }) => !nest.tenant);
		if (!open) return wait && within.length > 0 ? 'wait' : false;
		p.errand = { kind: 'feed', nest: open.nest };
		open.nest.tenant = p;
		walkTo(p, open.beside);
		return true;
	}

	// To an egg that nobody is sitting on, to sit on it. (Or to where an egg is due:
	// it arrives with the first bird to sit there.)
	function seekEgg(p) {
		// (sitting, it takes up less room: it may go a little nearer its neighbours)
		const [lo, hi] = stretch(p).map((end, n) => end + (n ? 0.35 : -0.35) * B);
		// (not one that is about to hatch)
		const bare = (nest) =>
			nest.stage === 'egg' && !nest.tenant && due(nest) > 14 && nest.x > lo && nest.x < hi;
		const nest = nests.find(bare);
		if (!nest) return false;
		p.errand = { kind: 'brood', nest };
		nest.tenant = p;
		walkTo(p, nest.x);
		return true;
	}

	// Asleep: bill turned back along whichever side is toward us, into the feathers.
	const billAway = (yaw) => ({
		yaw: wrap(yaw + 2.5 * (sin(wrap(yaw + 2.5)) < 0 ? 1 : -1)),
		pitch: -0.32,
		tilt: 0
	});
	function fallAsleep(p) {
		begin(p, 'sleep', 1e9, { peek: 12 + rnd() * 30, glance: null });
	}

	// What a standing bird does next. A restless one fidgets sooner and bigger.
	function fidget(p) {
		p.idle = (1.5 + rnd() * 4) / (1 + 2 * p.stir);
		if (rnd() < 0.5 * p.stir)
			return begin(p, rnd() < 0.6 ? 'hop' : 'stretch', rnd() < 0.6 ? 0.6 : 1.3);
		// With the pointer off to one side, now and then that is where it looks: a
		// glance like any other, not held. Never with the pointer on top of it, which
		// would turn it to face out of the picture.
		const { dx, dy, far, unit } = reach(p);
		if (attentive() && far < 30 && abs(dx) > (B / u) * unit && rnd() < 0.35) {
			const beyond = 6 * unit;
			const pitch = clamp(atan2(-dy, hypot(dx, beyond)) * 0.6, -0.3, 0.4);
			p.gaze = { yaw: atan2(-beyond, dx), pitch, tilt: 0 };
			return;
		}
		// On the turf there is room to go somewhere: for a walk, to call on a
		// neighbour, or to sit on an egg.
		if (p.onTurf && !p.guest) {
			const errand = rnd();
			// (first of all, off a neighbour's toes, or a nest it has ended up standing on)
			const amiss = crowded(p) || onNest(here(p), 0.6 * B);
			const away = amiss ? elsewhere(p, 0) : errand < 0.06 ? elsewhere(p) : null;
			if (away !== null) return walkTo(p, away);
			if (errand > 0.84 && errand < 0.95 && tryst <= 0 && !p.fish && visit(p)) return;
			// an egg left uncovered is soon noticed
			if (errand > 0.3 && errand < 0.8 && !p.fish && seekEgg(p)) return;
		}
		const whim = rnd();
		if (whim < 0.34) p.gaze = lookOutToSea(p);
		else if (whim < 0.5) p.gaze = { yaw: -PI / 2 + jitter(0.7), pitch: jitter(0.15), tilt: 0 };
		else if (whim < 0.6) p.gaze = { ...p.gaze, tilt: jitter(0.4) };
		// (with another on its way over, it stays as it is)
		else if (p.guest) return;
		else if (whim < 0.69) shuffle(p);
		else if (whim < 0.81) begin(p, 'preen', 1.8 + rnd());
		else if (whim < 0.88) begin(p, 'stretch', 1.3);
		else if (whim < 0.96 || p.fish) begin(p, 'shake', 0.5);
		// or it lies down for a bit
		else begin(p, 'loaf', 7 + rnd() * 7, { glance: 1.5 });
	}

	// Standing posture: feet wherever it has walked to, head easing toward its
	// gaze, body coming round once the head has turned far enough.
	function stand(p, dt, crouch, open, rest = 0) {
		// Walking is done a step at a time. For any distance it turns to face the
		// way first; then each foot in turn is planted while the body passes over it,
		// and lifted and swung through. (How the feet fall is worked out in `sole`.)
		const ahead = p.stroll - p.step;
		const way = ahead < 0 ? -1 : 1;
		const far = abs(ahead) > 0.01 * B;
		let going = far && p.rest < 0.1; // (it gets up first)
		if (!far) p.trek = false;
		else if (going && p.trek) {
			p.facing = way > 0 ? -0.2 : 0.2 - PI;
			p.gaze = { yaw: p.facing, pitch: -0.05, tilt: 0 };
			if (abs(wrap(p.yaw - p.facing)) > 0.6) going = false;
		}
		if (going && p.afoot < 0.05) {
			// Setting off, feet together: the way is divided into a whole number of
			// steps, so that it arrives with them together again.
			p.way = way;
			p.reach = abs(ahead) / Math.max(1, Math.round(abs(ahead) / STRIDE));
			p.gait = PI / 2;
			p.afoot = 1;
		}
		// (stopped short with its feet apart, it draws them together before anything else)
		if (way !== p.way || p.afoot < 1) going = false;
		if (!going) p.afoot = ease(p.afoot, 0, 12, dt);
		p.walk = ease(p.walk, going ? 1 : 0, going ? 8 : 12, dt);
		const speed = (p.trek ? 0.75 : 0.45) * p.pace * B * clamp(abs(ahead) / (0.15 * B), 0.35, 1);
		const stride = going ? way * Math.min(abs(ahead), speed * p.walk * dt) : 0;
		p.step += stride;
		p.gait += (abs(stride) / p.reach) * PI;
		p.feet.x = p.root.x + p.step;
		if (p.onTurf) p.feet.y = land.crestAt(p.feet.x) + 0.6 * u;

		p.headYaw = turnInView(p.headYaw, p.gaze.yaw, 4, dt);
		p.headPitch = ease(p.headPitch, p.gaze.pitch, 4, dt);
		p.headRoll = ease(p.headRoll, p.gaze.tilt, 5, dt);
		// (preening, or lying down, the head turns without the body following)
		const still = ['preen', 'sleep', 'loaf', 'bill'].includes(p.act?.kind);
		if (!still && abs(wrap(p.gaze.yaw - p.facing)) > 1) p.facing = inView(p.gaze.yaw);
		p.yaw = turnInView(p.yaw, p.facing, 3, dt);
		const breathing = (0.03 + 0.03 * p.tuck) * sin(clock * (1.9 - 0.8 * p.tuck) + p.breath);
		p.crouch = ease(p.crouch, crouch + breathing, 10, dt);
		p.spread = ease(p.spread, open, 7, dt);
		// it lies down slowly and gets up quickly
		p.rest = ease(p.rest, rest, rest ? 2.6 : 6, dt);
		const upright = STANDING_PITCH - 0.4 * p.crouch - 0.08 * p.walk;
		p.pitch = ease(p.pitch, upright + (REST_PITCH - upright) * p.rest, 10, dt);
		// a waddle: it rocks over whichever foot is down, and rises a little on it
		p.roll = ease(p.roll, 0.11 * sin(p.gait) * p.walk + p.sway, 14, dt);
		p.gear = 1;
		const centre = standingAt(p);
		const waddle = 0.02 * abs(sin(p.gait)) * p.walk;
		p.pos.x = centre.x;
		p.pos.z = centre.z;
		p.pos.y = centre.y - p.hop + B * (0.13 * p.crouch - waddle + 0.22 * p.rest);
	}

	// Where one foot (k: 1 or -1) is: under the bird, or where its step has put it.
	function sole(p, k) {
		const turn = (p.gait / (2 * PI) + (k > 0 ? 0 : 0.5)) % 1;
		let along = 0.5 - 2 * turn; // planted, the body passing over it
		let lift = 0;
		if (turn > 0.5) {
			// lifted, and swung through to where it will next come down: it leaves
			// the ground from rest and is at rest again as it meets it
			const swung = 2 * turn - 1;
			along = 2 * smooth(0, 1, swung) - swung - 0.5;
			lift = sin(PI * swung);
		}
		const x = p.feet.x + p.way * along * p.reach * p.afoot;
		const ground = p.onTurf ? land.crestAt(x) + 0.6 * u : p.feet.y;
		return project({ x, y: ground - 0.07 * B * lift * p.walk - p.hop, z: p.feet.z });
	}

	// ---- nests ----

	// How long until the egg in a nest hatches, and since it did, in seconds.
	const due = (nest) => (nest?.stage === 'egg' ? (1 - nest.age) * EGG * NEST : Infinity);
	const hatched = (nest) => (nest.stage === 'chick' ? nest.age * (CHICK - EGG) * NEST : Infinity);

	// What is in a nest at a given time (seconds, on the same clock as `now`), and
	// how far along it is.
	function nestAt(nest, when) {
		const turn = (((when / NEST + nest.lag) % 1) + 1) % 1;
		if (turn < EGG) return { stage: 'egg', age: turn / EGG };
		if (turn < CHICK) return { stage: 'chick', age: (turn - EGG) / (CHICK - EGG) };
		return { stage: 'empty', age: 0 };
	}

	// A chick: a ball of grey down that keeps to its nest, and grows into a small
	// dusky puffin. At first it mostly sits; later it stands about, looks at
	// everything, and tries its wings. It flattens itself when the pointer comes
	// close, and begs when there is fish.
	const hatch = (nest) => {
		const yaw = inView(PI + jitter(0.6));
		return {
			nest,
			scale: 0,
			young: 1, // 1 new hatched … 0 ready to go
			pos: { x: nest.x, y: nest.y, z: 0 },
			yaw,
			pitch: REST_PITCH,
			roll: 0,
			climb: 0,
			speed: 0,
			headYaw: yaw,
			headPitch: 0,
			headRoll: 0,
			gaze: { yaw, pitch: 0, tilt: 0 },
			rest: 1,
			tuck: 0,
			spread: 0,
			gear: 1,
			amp: 0,
			mean: 0,
			rate: 6,
			beat: rnd() * 6,
			breath: rnd() * 6,
			sitting: true,
			mood: 2 + rnd() * 5, // until it next gets up, or sits down
			glance: 1, // until it next looks somewhere else
			flap: 0, // how much longer it goes on beating its wings
			fledged: false, // grown, and leaving
			t: 0
		};
	};

	function rear(chick, dt) {
		const { nest } = chick;
		chick.beat += dt * chick.rate * PI * 2;
		if (chick.fledged) return fledge(chick, dt);
		// (out of the shell in a moment, and then it grows)
		chick.young = 1 - nest.age;
		chick.scale = (0.36 + 0.44 * nest.age) * smooth(0, 1.2, hatched(nest));
		const size = B * chick.scale;
		const shy = attentive() && hypot(pointer.x - nest.x, pointer.y - nest.y + 0.4 * size) < 1.6 * B;
		const fed = nest.tenant?.act?.kind === 'feed';
		const asleep = dark && !fed;
		if ((chick.mood -= dt) <= 0) {
			chick.sitting = !chick.sitting;
			chick.mood = (chick.sitting ? 3 + 9 * chick.young : 3 + 8 * nest.age) * (0.6 + rnd());
		}
		const low = (chick.sitting || shy || asleep) && !fed;
		chick.rest = ease(chick.rest, low ? 1 : 0, shy ? 9 : 3, dt);
		chick.tuck = ease(chick.tuck, asleep && !shy ? 1 : 0, 3, dt);

		if ((chick.glance -= dt) <= 0) {
			chick.glance = 0.8 + rnd() * 2.4;
			chick.gaze = { yaw: inView(chick.yaw + jitter(1.3)), pitch: jitter(0.2), tilt: jitter(0.3) };
		}
		// begging, bill up at the one with the fish; hiding, head down; asleep, bill away
		let gaze = chick.gaze;
		if (fed) {
			const up = here(nest.tenant) > nest.x ? -0.1 : 0.1 - PI;
			gaze = { yaw: up, pitch: 0.45 + 0.1 * sin(clock * 14), tilt: 0 };
		} else if (shy) gaze = { ...gaze, pitch: -0.35, tilt: 0 };
		else if (asleep) gaze = billAway(chick.yaw);
		chick.headYaw = turnInView(chick.headYaw, gaze.yaw, 5, dt);
		chick.headPitch = ease(chick.headPitch, gaze.pitch, 5, dt);
		chick.headRoll = ease(chick.headRoll, gaze.tilt, 5, dt);

		const able = chick.rest < 0.1 && nest.age > 0.4 && !fed;
		if (able && chick.flap <= 0 && rnd() < 0.2 * dt) chick.flap = 1.6;
		chick.flap -= dt;
		const beating = able && chick.flap > 0 ? sin((PI * chick.flap) / 1.6) : 0;
		chick.spread = ease(chick.spread, beating ? 1 : 0, 8, dt);
		wings(chick, 0.5 * beating, beating ? 0.3 : 0, 7, dt);
		const crouch = 0.03 * sin(clock * 2.3 + chick.breath) - 0.2 * beating;
		const upright = STANDING_PITCH - 0.4 * crouch;
		chick.pitch = ease(chick.pitch, upright + (REST_PITCH - upright) * chick.rest, 10, dt);
		chick.pos.y = nest.y - size * (STANDING_HEIGHT - 0.13 * crouch - 0.22 * chick.rest);
	}

	// Grown, it goes: a moment facing the sea with its wings up, then off the edge
	// and away over the water, and it is not seen again.
	function fledge(chick, dt) {
		chick.t += dt;
		chick.rest = ease(chick.rest, 0, 6, dt);
		chick.tuck = ease(chick.tuck, 0, 6, dt);
		if (chick.t < 1) {
			chick.yaw = chick.headYaw = easeAngle(chick.yaw, PI + 0.3, 5, dt);
			chick.headPitch = chick.headRoll = 0;
			chick.spread = ease(chick.spread, 0.8, 6, dt);
			wings(chick, 0, 0.7, 7, dt);
			chick.pitch = ease(chick.pitch, STANDING_PITCH - 0.25, 8, dt);
			chick.pos.y = chick.nest.y - B * chick.scale * (STANDING_HEIGHT - 0.22 * chick.rest);
			chick.speed = 0.5 * CRUISE;
			chick.climb = 0.25;
			return;
		}
		const out = { x: eye.x - 2 * B, y: eye.y - 3 * B, z: 8 * D };
		const aim = overLand(chick) ? offLip(chick.nest.y - 2.5 * B) : out;
		steer(chick, toward(chick.pos, aim), dt, { speed: 0.85 * CRUISE });
		if (chick.pos.z > 2.4 * D) chick.nest.chick = null;
	}

	// An egg is not left alone for long. If nobody has come to one of its own
	// accord (at night, say, with everyone asleep), the nearest bird that can is
	// sent: woken, if need be.
	function summon(nest) {
		const near = (a, b) => abs(here(a) - nest.x) - abs(here(b) - nest.x);
		const able = (p) => p.onTurf && arrived(p) && (free(p) ? !p.act : p.act?.kind === 'sleep');
		for (const p of puffins.filter(able).sort(near)) {
			if (p.act?.nest || !seekEgg(p)) continue;
			p.act = null;
			return;
		}
	}

	function tend(nest, dt) {
		Object.assign(nest, nestAt(nest, began + clock));
		const alone = nest.stage === 'egg' && !nest.tenant && (dark || !nest.laid);
		if (!alone) nest.alone = 0;
		else if ((nest.alone += dt) > 5) {
			nest.alone = 0;
			summon(nest);
		}
		if (nest.stage === 'chick') nest.chick ??= hatch(nest);
		else if (nest.chick) nest.chick.fledged = true;
		if (nest.chick) rear(nest.chick, dt);
		const made = nest.stage === 'chick' || (nest.stage === 'egg' && nest.laid);
		nest.lined = ease(nest.lined, made ? 1 : 0, 0.7, dt);
		// The egg arrives with the first bird to sit there a while.
		if (nest.stage !== 'egg') nest.laid = false;
		else if (!nest.laid && nest.tenant?.act?.nest === nest && nest.tenant.rest > 0.9)
			nest.laid = (nest.sat += dt) > 3;
		if (nest.laid) nest.sat = 0;
	}

	const update = {
		perched(p, dt) {
			p.staying -= dt;
			p.knock = 0;

			// A bird near the pointer is more alert: it stands a little taller and looks
			// about more. The one the pointer rests on grows restless and then goes;
			// left alone again first, it soon settles.
			const noticed = attentive() ? smooth(40, 14, reach(p).far) : 0;
			p.stir = clamp(p.stir + (p === held ? dt / p.patience : -dt / 1.5), 0, 1);
			if (p.stir >= 1) return takeOff(p);

			// What it has walked somewhere to do.
			const mate = p.errand?.mate;
			if (mate && (mate.state !== 'perched' || mate.guest !== p || mate.act)) {
				// the other has gone, or turned to something else: never mind
				release(p);
				p.stroll = p.step;
			} else if (mate) {
				// the other watches it come
				const near = abs(here(mate) - here(p)) < 2.2 * B;
				if (near) mate.gaze = { yaw: here(p) > here(mate) ? -0.1 : 0.1 - PI, pitch: 0, tilt: 0 };
				if (arrived(p)) {
					const span = 3 + rnd() * 2.5;
					begin(p, 'bill', span, { mate, caller: true });
					begin(mate, 'bill', span, { mate: p });
					p.errand = mate.guest = null;
				}
			} else if (p.errand?.nest && arrived(p)) {
				const { kind, nest } = p.errand;
				// (the errand is done with; what it does there keeps the nest)
				p.errand = null;
				if (kind === 'feed' && nest.stage === 'chick' && !nest.chick?.fledged)
					begin(p, 'feed', 1.8, { nest });
				else if (kind === 'brood' && nest.stage === 'egg')
					begin(p, 'loaf', 20 + rnd() * 30, { nest, glance: 1.5 });
				else nest.tenant = null;
			}

			// A catch is shown off for a moment. Then it is taken to a chick, or, with
			// no chick to be had, swallowed.
			if (p.fish && !p.act && !p.errand && (p.keep -= dt) <= 0) {
				const found = p.onTurf && seekChick(p, true);
				if (found === 'wait') p.keep = 1.5;
				else if (!found) begin(p, 'gulp', 0.9);
			}
			// After dark, all but the odd one settle down to sleep.
			const idling = !p.act && !p.errand && !p.guest && !p.fish && arrived(p);
			// (One within reach of an egg goes and sleeps on that.)
			if (dark && !p.owl && idling && !p.stir && (p.drowsy -= dt) <= 0) {
				if (!p.onTurf || !seekEgg(p)) fallAsleep(p);
			}

			let crouch = -0.08 * noticed - 0.2 * smooth(0.2, 0.8, p.stir);
			let open = 0;
			let rest = 0;
			let tuck = 0;
			const act = p.act;
			if (act) {
				const done = 1 - act.left / act.span;
				if (act.kind === 'sleep') {
					rest = 1;
					// up at first light, give or take; or when something disturbs it
					if (!dark && act.left > 3) act.left = rnd() * 3;
					if (act.nest && (act.nest.stage !== 'egg' || due(act.nest) < 6)) act.left = 0;
					if (p.stir > 0.1) act.left = 0;
					// now and then it lifts its head for a look round, and goes back to sleep
					if ((act.peek -= dt) < -2.6) act.peek = 15 + rnd() * 30;
					if (act.peek > 0) act.glance = null;
					else act.glance ??= lookOutToSea(p);
					tuck = act.glance ? 0 : 1;
					p.gaze = act.glance ?? billAway(p.yaw);
				} else if (act.kind === 'loaf') {
					rest = 1;
					if (p.stir > 0.1) act.left = 0;
					// sitting on an egg, it stays for as long as there is one, and at
					// nightfall goes to sleep where it is
					// (and it feels the egg begin to go, and gets up off it)
					if (act.nest && (act.nest.stage !== 'egg' || due(act.nest) < 6)) act.left = 0;
					if (act.nest && dark && !p.owl && !p.stir) {
						fallAsleep(p);
						p.act.nest = act.nest;
					}
					if ((act.glance -= dt) <= 0) {
						act.glance = 2 + rnd() * 3;
						p.gaze = lookOutToSea(p);
					}
				} else if (act.kind === 'bill') {
					// Face to face, leaning in, heads shaking so the bills clatter together,
					// in bouts. It ends when either has had enough, or is called away.
					const other = act.mate;
					if (other.act?.kind !== 'bill' || other.state !== 'perched') act.left = 0;
					p.facing = here(other) > here(p) ? -0.06 : 0.06 - PI;
					p.gaze = { yaw: p.facing, pitch: -0.1, tilt: 0 };
					const close = smooth(0.15, 0.3, done) * smooth(1, 0.88, done);
					crouch = 0.3 * close;
					p.knock = 0.3 * close * sin(clock * 13) * (0.55 + 0.45 * sin(clock * 2.1));
				} else if (act.kind === 'feed') {
					// down to the chick, which takes the catch
					const give = sin(PI * smooth(0, 1, done));
					p.facing = act.nest.x > here(p) ? -0.1 : 0.1 - PI;
					p.gaze = { yaw: p.facing, pitch: -0.6 * give, tilt: 0 };
					crouch = 0.6 * give;
				} else if (act.kind === 'gulp') {
					// head back, and down it goes
					p.gaze = { ...p.gaze, pitch: 0.6 * sin(PI * done), tilt: 0 };
					crouch = -0.15 * sin(PI * done);
				} else if (act.kind === 'stumble') {
					// carried on past where it meant to land: a scurry of steps, wings out
					// and working, until it has its balance
					const steady = smooth(0.2, 1, done);
					p.pace = 1 + 3.4 * (1 - steady);
					crouch = 0.4 * (1 - steady);
					open = 1 - smooth(0.7, 1, done);
					p.sway = 0.14 * sin(clock * 16) * (1 - steady);
					wings(p, 0.45 * (1 - steady), 0.35, 6.5, dt);
				} else if (act.kind === 'stretch') {
					crouch = -0.3;
					open = 1;
					wings(p, 0.35, 0.5, 4.6, dt);
				} else if (act.kind === 'hop') {
					// dip, spring off both feet with a flick of the wings, land
					const airborne = smooth(0.25, 0.3, done) * (1 - smooth(0.75, 0.8, done));
					crouch = airborne ? -0.2 : 0.65;
					open = 0.5 * airborne;
					p.hop = airborne * sin((PI * (done - 0.25)) / 0.55) * 0.24 * B;
					wings(p, 0.3, 0.45, 6, dt);
				} else if (act.kind === 'preen') {
					// head round and down into the feathers, nibbling
					p.gaze = {
						yaw: inView(p.yaw + act.side * 1.9),
						pitch: -0.7 + 0.1 * sin(clock * 13),
						tilt: act.side * 0.3
					};
				} else {
					// a shake to settle the feathers
					p.sway = 0.17 * sin(clock * 40) * sin(PI * done);
					open = 0.22;
					crouch = -0.1;
				}
				if (p.act === act && (act.left -= dt) <= 0) {
					p.act = null;
					p.hop = p.sway = 0;
					p.pace = 1;
					p.idle = Math.max(p.idle, 0.8);
					if (['preen', 'sleep', 'bill', 'gulp', 'feed', 'stumble'].includes(act.kind))
						p.gaze = lookOutToSea(p);
					if (act.kind === 'gulp' || act.kind === 'feed') p.fish = 0;
					if (act.kind === 'stumble') begin(p, 'shake', 0.5);
					// waking of its own accord, it has a stretch; disturbed, it will be a
					// while going back to sleep
					if (act.kind === 'sleep' && !p.stir && !act.nest) begin(p, 'stretch', 1.3);
					if (act.kind === 'sleep') p.drowsy = 8 + rnd() * 10;
					if (act.nest) act.nest.tenant = null;
					// Done at the nest, or with the one it came calling on, it takes itself off:
					// only a step to one side, if the egg is hatching, to stand and watch.
					const [lo, hi] = act.nest ? stretch(p) : [0, 0];
					const by = [0.8 * B, -0.8 * B].map((off) => act.nest?.x + off);
					const watch = due(act.nest) < 8 ? by.find((x) => x > lo && x < hi) : null;
					const away = watch ?? (act.caller || act.nest ? elsewhere(p, 0.5 * B) : null);
					if (away !== null) walkTo(p, away);
				}
			} else if (!p.errand && arrived(p) && (p.idle -= dt * (1 + 2 * noticed)) <= 0) {
				fidget(p);
			}
			if (!open) wings(p, 0, 0, 6, dt);
			p.tuck = ease(p.tuck, tuck, 3, dt);
			stand(p, dt, crouch, open, rest);
		},

		// A moment to turn toward open air, crouch and raise the wings.
		coil(p, dt) {
			p.t += dt;
			p.gaze = { yaw: p.exitYaw, pitch: -0.1, tilt: 0 };
			p.stroll = p.step;
			p.tuck = ease(p.tuck, 0, 8, dt);
			wings(p, 0, 0.7, 7, dt);
			stand(p, dt, smooth(0, 0.35, p.t), 0.75 * smooth(0.1, 0.5, p.t));
			p.yaw = p.facing = p.headYaw = easeAngle(p.yaw, p.exitYaw, 7, dt);
			if (p.t < 0.55) return;
			p.state = 'launch';
			p.t = 0;
			p.yaw = p.exitYaw;
			p.speed = 2.4 * B;
			p.vy = -1.2 * B;
			p.stir = 0;
			p.stamina = 7 + rnd() * 8;
			// one flight in five heads right out toward the horizon before turning back,
			// and half are fishing trips to the water below
			const plan = rnd();
			p.toSea = plan < 0.2 ? (1.6 + rnd() * 1.6) * D : 0;
			p.fishing = plan > 0.5;
			if (p.fishing) p.stamina = 2.5 + rnd() * 3;
		},

		// Off the edge: a push, then a drop until there is enough air under the wings.
		// Close to the water the air cushions it, so a low launch skims the waves.
		launch(p, dt) {
			p.t += dt;
			p.speed = Math.min(1.15 * LIFTOFF, p.speed + 3 * B * dt);
			const cushion = 1 - clamp((land.shore - B - p.pos.y) / (2.5 * B), 0, 1);
			const lift = Math.max(cushion, clamp(p.speed / LIFTOFF, 0, 1) ** 2);
			p.vy += (GRAVITY * (1 - lift) - p.vy * 5 * lift * lift) * dt;
			p.pos.x += cos(p.yaw) * p.speed * dt;
			p.pos.z += sin(p.yaw) * p.speed * dt;
			p.pos.y += p.vy * dt;
			if (p.onTurf && p.pos.x > land.lip.x) {
				// still over the turf: a running take-off
				const floor = land.crestAt(p.pos.x) - 0.5 * B;
				if (p.pos.y > floor) {
					p.pos.y = floor;
					p.vy = Math.min(p.vy, 0);
				}
			}
			p.climb = atan2(-p.vy, p.speed);
			p.pitch = ease(p.pitch, clamp(p.climb * 0.8, -0.75, 0.5), 9, dt);
			p.roll = ease(p.roll, 0, 8, dt);
			p.crouch = ease(p.crouch, 0, 10, dt);
			p.spread = ease(p.spread, 1, 14, dt);
			p.gear = ease(p.gear, 0, 4, dt);
			p.headYaw = p.yaw;
			p.headPitch = p.pitch * 0.4;
			wings(p, 0.72, 0.15, 6.6, dt);
			if ((p.t > 0.35 && lift > 0.92 && abs(p.vy) < 1.2 * B) || p.t > 2) {
				p.state = 'fly';
				p.speed = hypot(p.speed, p.vy);
				if (p.rehome !== null) {
					p.step = p.stroll = p.rehome - p.root.x;
					p.feet.x = p.rehome;
					p.feet.y = land.crestAt(p.rehome) + 0.6 * u;
					p.rehome = null;
				}
			}
		},

		fly(p, dt) {
			if (overLand(p)) return steer(p, toward(p.pos, offLip(p.pos.y)), dt);
			if (p.toSea) {
				// away toward the horizon, shrinking, then home again
				const out = { x: eye.x + p.lift * 4, y: eye.y - 4 * B, z: 8 * D };
				steer(p, toward(p.pos, out), dt, { speed: 1.3 * p.cruise });
				if (p.pos.z > p.toSea) {
					// and more often than not it comes back from out there with something
					p.state = 'approach';
					p.fish = rnd() < 0.6 ? 1 + Math.floor(rnd() * 3) : 0;
					p.keep = Infinity;
				}
				return;
			}
			// Now and then a bird on its loop swings in past the pointer, out in the
			// open air, and carries on.
			const open = attentive() && pointer.x < land.lip.x - 3 * B && pointer.y < land.shore;
			if (!caller && aloof <= 0 && open && rnd() < 0.7 * dt) {
				caller = p;
				p.t = 0;
			}
			if (caller === p) {
				const seen = project(p.pos);
				const past = place(pointer.x, pointer.y - 1.4 * B, Math.min(p.pos.z, 0.12 * D));
				steer(p, toward(p.pos, past), dt);
				const there = hypot(seen.x - pointer.x, seen.y - pointer.y) < 1.8 * B;
				if (!open || there || (p.t += dt) > 3.5) {
					caller = null;
					aloof = 5 + rnd() * 6;
				}
			} else {
				steer(p, circuit(p), dt);
			}
			if ((p.stamina -= dt) > 0) return;
			p.state = 'approach';
			if (!p.fishing) return;
			p.state = 'toWater';
			p.spot = berth();
			p.t = 0;
		},

		// Down to the water: a long shallow glide to the spot, braking as it comes,
		// feet out at the last.
		toWater(p, dt) {
			const off = hypot(p.spot.x - p.pos.x, p.spot.z - p.pos.z);
			const aim = { ...p.spot, y: p.spot.y - 0.3 * B - Math.min(0.3 * off, 5 * B) };
			steer(p, toward(p.pos, aim), dt, {
				speed: p.cruise * (0.3 + 0.7 * clamp(off / (9 * B), 0, 1)),
				agile: 1.5
			});
			const flare = 1 - clamp(off / (4 * B), 0, 1);
			p.pitch = ease(p.pitch, p.climb * 0.75 + flare * 0.6, 12, dt);
			p.gear = ease(p.gear, flare > 0.3 ? 1 : 0, 8, dt);
			if (flare > 0) wings(p, 0.65, 0.1 + 0.3 * flare, 6.2, dt);
			if (p.pos.y > seaAt(p.pos.z) - 0.4 * B) touchDown(p);
			// (if it somehow can't get down, it gives up and goes home)
			else if ((p.t += dt) > 14) p.state = 'approach';
		},

		// On the water: it skids to rest, then sits high and buoyant, paddling a
		// little and looking about, with now and then a look under the surface.
		afloat(p, dt) {
			// (water stops a skidding bird within a body length or two)
			p.speed = ease(p.speed, p.paddle, 4, dt);
			if (p.speed > 1.5 * B) patter(p, dt, 0.45);
			const bath = p.bath;
			if (bath) {
				// water flying, for as long as it is at it
				if ((bath.spray -= dt) <= 0) {
					bath.spray = 0.24;
					splash(p, 0.6, 0.8);
				}
				if ((bath.left -= dt) <= 0) p.bath = null;
			} else if ((p.wander -= dt) <= 0) {
				p.wander = 1.2 + rnd() * 2.5;
				const whim = rnd();
				const back = berth(0.5, 0.5);
				// it keeps to open water
				p.heading = strayed(p) ? atan2(back.z - p.pos.z, back.x - p.pos.x) : p.yaw + jitter(1.2);
				p.paddle = whim < 0.5 ? 0.45 * B : 0;
				p.look = jitter(0.9);
				p.peer = whim > 0.85 ? -0.95 : 0;
				// with nothing to carry home, it may stop for a wash
				if (whim > 0.5 && whim < 0.8 && !p.fish && p.speed < B) {
					const span = 1.5 + rnd() * 0.9;
					p.bath = { kind: rnd() < 0.5 ? 'flap' : 'roll', span, left: span, spray: 0.2 };
					p.look = 0;
				}
			}
			p.yaw = wrap(p.yaw + clamp(wrap(p.heading - p.yaw) * 1.6, -1.4, 1.4) * dt);
			p.pos.x += cos(p.yaw) * p.speed * dt;
			p.pos.z += sin(p.yaw) * p.speed * dt;
			float(p, dt);
			if (p.bath || (p.dwell -= dt) > 0) return;
			p.t = 0;
			if (p.fish) {
				// with a catch it leaves, running toward whichever side has more open water
				const { left, right } = land.pool;
				const room = berth(project(p.pos).x < (left + right) / 2 ? 0.85 : 0.15);
				p.state = 'lift';
				p.heading = atan2(room.z - p.pos.z, room.x - p.pos.x);
			} else {
				p.state = 'dive';
				p.under = PLUNGE + 1.5 + rnd() * 2;
				splash(p, 0.7, 1.1);
			}
		},

		// Under: it tips up, kicks, and is gone for a while. Then it bobs up a little
		// way off, more often than not with a catch.
		dive(p, dt) {
			p.t += dt;
			if (p.t < PLUNGE) {
				p.pitch = ease(p.pitch, -1.15, 10, dt);
				p.headPitch = ease(p.headPitch, -0.4, 8, dt);
				// (it swims with its wings, half open)
				p.spread = ease(p.spread, 0.35, 8, dt);
				p.pos.x += cos(p.yaw) * 1.1 * B * dt;
				p.pos.z += sin(p.yaw) * 1.1 * B * dt;
				p.pos.y += 1.9 * B * smooth(0.05, 0.3, p.t) * dt;
				return;
			}
			if (p.t < p.under) return;
			const bearing = p.yaw + jitter(1.3);
			const hunt = (1.5 + rnd() * 2) * B;
			p.pos.x += cos(bearing) * hunt;
			p.pos.z += sin(bearing) * hunt;
			if (strayed(p)) Object.assign(p.pos, berth());
			p.pos.y = seaAt(p.pos.z) + 0.3 * B;
			p.yaw = p.heading = bearing;
			p.pitch = 0.45;
			p.spread = 0;
			p.speed = 0.8 * B;
			if (rnd() < 0.6) {
				p.fish = 1 + Math.floor(rnd() * 3);
				p.keep = Infinity;
			}
			p.state = 'afloat';
			p.dwell = 2.5 + rnd() * 3;
			p.paddle = p.peer = 0;
			p.wander = 1;
			splash(p, 0.8, 1.2);
		},

		// Off the water: it turns to open water and runs, wings going hard and feet
		// slapping the surface, until the air will carry it. Then home.
		lift(p, dt) {
			p.t += dt;
			p.yaw = easeAngle(p.yaw, p.heading, 4, dt);
			// (a moment to gather itself first)
			p.speed = Math.min(1.1 * LIFTOFF, p.speed + 4.4 * B * smooth(0.25, 0.6, p.t) * dt);
			const carried = clamp(p.speed / LIFTOFF, 0, 1);
			p.pos.x += cos(p.yaw) * p.speed * dt;
			p.pos.z += sin(p.yaw) * p.speed * dt;
			p.pos.y = ease(p.pos.y, seaAt(p.pos.z) - FLOAT - 0.42 * B * carried, 12, dt);
			p.pitch = ease(p.pitch, 0.22, 8, dt);
			p.roll = ease(p.roll, 0, 8, dt);
			p.spread = ease(p.spread, 1, 12, dt);
			p.gear = ease(p.gear, 1 - 0.3 * carried, 8, dt);
			wings(p, 0.74, 0.18, 6.8, dt);
			p.headYaw = p.yaw;
			p.headPitch = ease(p.headPitch, 0.1, 8, dt);
			if (carried > 0.2) patter(p, dt, 0.35);
			if (carried < 1 || p.t < 0.8) return;
			p.state = 'approach';
			p.climb = 0.12;
		},

		// Line up on a point out from the perch, so the landing comes in from open air.
		approach(p, dt) {
			const perch = standingAt(p);
			const gate = {
				x: perch.x + cos(p.exitYaw) * 5 * B,
				y: perch.y - 0.9 * B,
				z: perch.z + sin(p.exitYaw) * 5 * B - 0.4 * B
			};
			const left = gap(p.pos, gate);
			// And home is reached through open air. Coming up from the water, or in from
			// beyond the headland, it first makes for a point out from the lip and level
			// with the gate, so that it comes in over the rock and never through it.
			const out = {
				x: Math.min(gate.x, land.lip.x - 4 * B),
				y: p.onTurf ? Math.min(gate.y, land.lip.y - 2.5 * B) : gate.y,
				z: gate.z
			};
			const round = p.root.z === 0 && (p.pos.z > 0.5 * B || p.pos.y > out.y + 2 * B);
			const want = toward(p.pos, round ? out : gate);
			const hurry = 1 + 0.9 * clamp(p.pos.z / (2 * D), 0, 1);
			// A gate that is close but off to one side can't be turned onto at speed: the
			// bird would circle it for ever. So it brakes, and the turn tightens.
			const aside = abs(wrap(atan2(want.z, want.x) - p.yaw));
			const brake = 1 - 0.6 * smooth(0.5, 1.4, aside) * smooth(6 * B, 3 * B, left);
			steer(p, want, dt, {
				speed: p.cruise * hurry * brake * (0.35 + 0.65 * clamp(left / (8 * B), 0, 1))
			});
			if (!round && left < 1.4 * B) {
				p.state = 'final';
				p.closest = Infinity;
			}
		},

		// Brake: nose up, wings beating high, feet out in front.
		final(p, dt) {
			const perch = standingAt(p);
			const spot = { x: perch.x, y: perch.y - 0.25 * B, z: perch.z };
			const left = gap(p.pos, spot);
			steer(p, toward(p.pos, spot), dt, {
				speed: clamp(left * 2.6, 1.3 * B, 0.6 * LIFTOFF),
				agile: 2.5,
				grip: 6
			});
			const flare = 1 - clamp(left / (4 * B), 0, 1);
			p.pitch = ease(p.pitch, p.climb * 0.75 + flare * 0.95, 14, dt);
			p.gear = ease(p.gear, flare > 0.2 ? 1 : 0, 8, dt);
			wings(p, 0.7, 0.1 + 0.35 * flare, 6.4, dt);
			if (left < 0.3 * B || (left < 1.5 * B && left > p.closest + 0.05 * B)) {
				p.state = 'settle';
				p.t = 0;
				p.from = { ...p.pos };
				p.gaze = { yaw: p.yaw, pitch: 0, tilt: 0 };
				p.facing = p.yaw;
				// Puffins are not good at landing. Now and then one on the turf comes in
				// too fast, and its feet have to catch up with it.
				const room = p.onTurf ? stretch(p)[1] - here(p) : 0;
				const carry = Math.min(room, (0.7 + rnd() * 0.5) * B);
				const inland = cos(p.yaw) > 0.5 && carry > 0.6 * B && !onNest(here(p) + carry);
				p.stumble = inland && rnd() < 0.33 ? carry : 0;
				if (p.stumble) {
					p.stroll = p.step + p.stumble;
					p.pace = 4.4;
				}
			}
			p.closest = Math.min(p.closest, left);
		},

		// Feet down, a dip to take the landing, wings folding away.
		settle(p, dt) {
			p.t = Math.min(1, p.t + dt / 0.45);
			const eased = 1 - (1 - p.t) ** 3;
			if (p.stumble) wings(p, 0.45, 0.35, 6.5, dt);
			else wings(p, 0.3 * (1 - p.t), 0.3, 6, dt);
			stand(p, dt, sin(PI * p.t) * 0.8, p.stumble ? 1 : 1 - p.t);
			for (const axis of ['x', 'y', 'z'])
				p.pos[axis] = p.from[axis] + (p.pos[axis] - p.from[axis]) * eased;
			if (p.t < 1) return;
			// landed facing the rock: turn round to the view
			p.state = 'perched';
			p.idle = 2 + rnd() * 3;
			p.staying = 4 + rnd() * 4;
			p.drowsy = 4 + rnd() * 8;
			if (p.fish) p.keep = p.onTurf ? 2.5 + rnd() * 3 : 10 + rnd() * 8;
			if (p.stumble) begin(p, 'stumble', 1);
			else p.gaze = lookOutToSea(p);
			p.stumble = 0;
		}
	};

	function step(dt, night = dark) {
		dark = night;
		clock += dt;
		aloof -= dt;
		tryst -= dt;
		if (caller?.state !== 'fly') caller = null;
		if (bidden?.state !== 'perched') bidden = null;
		pointer.quiet += dt;
		held = bidden ?? (attentive() ? under() : null);
		foam = foam.filter((mark) => clock - mark.born < mark.life);

		// In the air the pointer is only a faint pull: the loop leans toward it,
		// slowly, and drifts home when it goes quiet. It never leans into the rock.
		const drawn = attentive() ? place(pointer.x, pointer.y, loopDepth) : home;
		const rim = land.lip.x - 1.5 * B - home.rx * 1.15;
		const leanX = clamp((drawn.x - home.x) * 0.45, -0.16 * W, 0.16 * W);
		const leanY = clamp((drawn.y - home.y) * 0.45, -0.14 * H, 0.1 * H);
		const drift = 1 - exp(-0.5 * dt);
		loop.x += (Math.min(home.x + leanX, rim) - loop.x) * drift;
		loop.y += (home.y + leanY - loop.y) * drift;

		// Every so often, if the air is quiet, somebody goes for a fly. Not while the
		// pointer has a bird's attention, nor for a moment after. By night it is only
		// the ones still up, and they go less.
		if (held) lull = Math.max(lull, 4);
		if ((lull -= dt) <= 0) {
			lull = (6 + rnd() * 9) * (dark ? 1.8 : 1);
			const resting = puffins.filter((p) => free(p) && p.staying <= 0 && arrived(p));
			// (no more than a couple in the air at once, nor too many away from the rock)
			const away = puffins.filter((p) => !grounded(p));
			const aloft = away.filter((p) => !WET.includes(p.state)).length;
			if (resting.length && aloft < 2 && away.length < 4)
				takeOff(resting[Math.floor(rnd() * resting.length)]);
		}

		for (const p of puffins) {
			update[p.state](p, dt);
			p.beat += dt * p.rate * PI * 2;
		}
		for (const nest of nests) tend(nest, dt);
	}

	// One bird is already on its way in from the sea as the page opens.
	const arriving = puffins[Math.floor(rnd() * puffins.length)];
	Object.assign(arriving, {
		state: 'approach',
		pos: { x: eye.x - 3 * B, y: eye.y - 5 * B, z: 2.4 * D },
		yaw: -PI / 2,
		speed: 1.6 * CRUISE,
		spread: 1,
		gear: 0,
		fish: 2,
		keep: Infinity
	});
	// Nests are as time has left them: an egg already laid, a chick part grown.
	for (const nest of nests) {
		Object.assign(nest, nestAt(nest, began));
		nest.laid = nest.stage === 'egg';
		nest.lined = nest.stage === 'empty' ? 0 : 1;
	}
	// And if it opens at night, the sleepers are asleep already, one of them on
	// each egg that has a sleeper near enough.
	for (const p of night ? puffins : []) {
		if (p.owl || p.state !== 'perched') continue;
		fallAsleep(p);
		p.rest = p.tuck = 1;
		const [lo, hi] = p.onTurf ? stretch(p) : [0, 0];
		const nest = nests.find((n) => n.stage === 'egg' && !n.tenant && n.x > lo && n.x < hi);
		if (!nest) continue;
		p.step = p.stroll = nest.x - p.root.x;
		p.act.nest = nest;
		nest.tenant = p;
	}
	// Then on to the present, unseen.
	for (let ahead = now / 1000 - began; ahead > 0; ahead -= 1 / 30) step(1 / 30);

	return {
		step,
		/** Depth of the sea stack's puffins, for layering against the scenery. */
		stackDepth: D * (1 / land.far - 1),
		/** Every bird, furthest first, as a pose for `drawPuffin`. Chicks are marked `chick`. */
		poses() {
			const chicks = nests.flatMap((nest) => nest.chick ?? []);
			return [...puffins, ...chicks]
				.toSorted((a, b) => b.pos.z - a.pos.z)
				.map((p) => {
					if (p.nest) {
						const seen = project(p.pos);
						const stood = !p.fledged || p.t < 1;
						return {
							...p,
							root: p,
							chick: true,
							state: p.fledged ? 'fledge' : 'chick',
							clock,
							depth: p.pos.z,
							x: seen.x,
							y: seen.y,
							size: B * p.scale * seen.s,
							feet: stood ? { x: p.nest.x, y: p.nest.y } : null,
							water: null,
							hidden: false
						};
					}
					const seen = project(p.pos);
					// feet are planted once it is down; a landing bird's meet the ground late
					const down = grounded(p) && !(p.state === 'settle' && p.t < 0.35);
					const feet = down ? project({ ...p.feet, y: p.feet.y - p.hop }) : null;
					const swimming = WET.includes(p.state);
					const giving = ['gulp', 'feed'].includes(p.act?.kind);
					const gulped = giving ? smooth(0.4, 0.7, 1 - p.act.left / p.act.span) : 0;
					return {
						...p,
						clock,
						depth: p.pos.z,
						x: seen.x,
						y: seen.y,
						size: B * seen.s,
						feet,
						soles: down ? { 1: sole(p, 1), [-1]: sole(p, -1) } : null,
						headYaw: p.headYaw + p.knock,
						headRoll: p.headRoll + 0.7 * p.knock,
						// for a bird on the water, where the surface cuts across it
						water: swimming ? project(surface(p)).y : null,
						hidden: p.state === 'dive' && p.t >= PLUNGE,
						fishShow: 1 - gulped
					};
				});
		},
		/**
		 * The nests: where each is, how much of one there is (lined, 0 … 1), whether an
		 * egg lies in it, how far that is tipped as it rocks and how far it has cracked
		 * (0 … 1), and how much is left of the shell once it has hatched (0 … 1).
		 */
		nests() {
			return nests.map((nest) => {
				// Near its time the egg stirs: in fits at first, then without stopping.
				const stirring = smooth(18, 3, due(nest));
				const fits = Math.max(0, sin(clock * 1.9 + nest.x)) ** 3;
				return {
					x: nest.x,
					y: nest.y,
					size: B,
					lined: nest.lined,
					egg: nest.stage === 'egg' && nest.laid,
					tip: 0.32 * stirring * Math.max(fits, smooth(4, 1, due(nest))) * sin(clock * 12),
					crack: smooth(8, 1.5, due(nest)),
					shell: 1 - smooth(14, 26, hatched(nest))
				};
			});
		},
		/** The broken water birds have left: where, how wide, and how far gone (0 … 1). */
		foam() {
			return foam.map((mark) => {
				const seen = project({ x: mark.x, y: seaAt(mark.z), z: mark.z });
				return { ...seen, half: mark.half * seen.s, age: (clock - mark.born) / mark.life };
			});
		},
		move(x, y) {
			Object.assign(pointer, { x, y, quiet: 0 });
		},
		leave() {
			pointer.quiet = Infinity;
		},
		/** A tap or click stirs the birds around it, and the one it lands on goes. */
		press(x, y) {
			Object.assign(pointer, { x, y, quiet: 0 });
			for (const p of puffins) {
				if (p.state === 'perched') p.stir = Math.min(0.85, p.stir + 0.5 * beside(reach(p).far));
			}
			bidden = under();
		}
	};
}
