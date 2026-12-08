import { STANDING_HEIGHT, STANDING_PITCH } from './puffin.js';
import { clamp, smooth, wrap } from './rand.js';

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
 */
export function createColony(land, rnd) {
	const { u, W, H, bird: B } = land; // B: a puffin's body length at the cliff's distance
	// A real puffin covers some eighty body lengths a second on 300 to 400
	// wingbeats a minute. The beat is kept true; the speed is as much of the
	// truth as stays calm on a page.
	const CRUISE = 10 * B;
	const LIFTOFF = 5.3 * B; // the airspeed at which the wings start to carry it
	const GRAVITY = 20 * B;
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
			gait: 0,
			stir: 0, // how restless the pointer has made it, 0 … 1
			patience: patience(),
			heed: 0, // how long the pointer has had its attention
			nerve: 0.15 + rnd() * 0.4, // how long it takes to react
			aside: false, // looking away for a moment
			glance: 0, // until it next looks away, or back
			cock: 0, // which way it tilts its head when curious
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
			cruise: CRUISE * (0.9 + rnd() * 0.22),
			orbit: 0.75 + rnd() * 0.4,
			lift: jitter(1.1 * B)
		};
	});

	const grounded = (p) => p.state === 'perched' || p.state === 'coil' || p.state === 'settle';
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

	// ---- on the ground ----

	function takeOff(p) {
		if (p.state !== 'perched') return;
		p.state = 'coil';
		p.t = 0;
		p.act = null;
		p.hop = p.sway = 0;
		p.patience = patience();
	}

	const lookOutToSea = (p) => ({
		yaw: inView(p.seaward + jitter(0.6)),
		pitch: jitter(0.2),
		tilt: 0
	});
	const begin = (p, kind, span) => {
		p.act = { kind, span, left: span, side: rnd() < 0.5 ? -1 : 1 };
	};

	// What a standing bird does next. A restless one fidgets sooner and bigger.
	function fidget(p) {
		p.idle = (1.5 + rnd() * 4) / (1 + 2 * p.stir);
		if (rnd() < 0.5 * p.stir)
			return begin(p, rnd() < 0.6 ? 'hop' : 'stretch', rnd() < 0.6 ? 0.6 : 1.3);
		const whim = rnd();
		if (whim < 0.36) p.gaze = lookOutToSea(p);
		else if (whim < 0.54) p.gaze = { yaw: -PI / 2 + jitter(0.7), pitch: jitter(0.15), tilt: 0 };
		else if (whim < 0.66) p.gaze = { ...p.gaze, tilt: jitter(0.4) };
		else if (whim < 0.74) p.stroll = jitter(p.room);
		else if (whim < 0.86) begin(p, 'preen', 1.8 + rnd());
		else if (whim < 0.94) begin(p, 'stretch', 1.3);
		else begin(p, 'shake', 0.5);
	}

	// Standing posture: feet wherever it has wandered to, head easing toward its
	// gaze, body coming round once the head has turned far enough.
	function stand(p, dt, crouch, open) {
		const stride = clamp(p.stroll - p.step, -1.1 * B * dt, 1.1 * B * dt);
		p.step += stride;
		p.gait += (abs(stride) / (0.2 * B)) * PI;
		const walking = clamp(abs(p.stroll - p.step) / (0.1 * B), 0, 1);
		p.feet.x = p.root.x + p.step;
		if (p.onTurf) p.feet.y = land.crestAt(p.feet.x) + 0.6 * u;

		p.headYaw = turnInView(p.headYaw, p.gaze.yaw, 4, dt);
		p.headPitch = ease(p.headPitch, p.gaze.pitch, 4, dt);
		p.headRoll = ease(p.headRoll, p.gaze.tilt, 5, dt);
		// the body comes round sooner for something it is watching
		const preening = p.act?.kind === 'preen';
		const slack = p.heed > 0 ? 0.6 : 1;
		if (!preening && abs(wrap(p.gaze.yaw - p.facing)) > slack) p.facing = inView(p.gaze.yaw);
		p.yaw = turnInView(p.yaw, p.facing, 3, dt);
		const breathing = 0.03 * sin(clock * 1.9 + p.breath);
		p.crouch = ease(p.crouch, crouch + breathing, 10, dt);
		p.spread = ease(p.spread, open, 7, dt);
		p.pitch = ease(p.pitch, STANDING_PITCH - 0.4 * p.crouch, 10, dt);
		// a waddle when walking: rocking from foot to foot
		p.roll = ease(p.roll, 0.13 * sin(p.gait) * walking + p.sway, 14, dt);
		p.gear = 1;
		const centre = standingAt(p);
		p.pos.x = centre.x;
		p.pos.z = centre.z;
		p.pos.y = centre.y - p.hop + B * (0.13 * p.crouch - 0.02 * abs(sin(p.gait)) * walking);
	}

	const update = {
		perched(p, dt) {
			const { dx, dy, far, unit } = reach(p);
			p.staying -= dt;

			// Near the pointer a bird watches it. The one the pointer rests on grows
			// restless and then goes; left alone again first, it soon settles.
			const noticed = attentive() ? smooth(40, 14, far) : 0;
			p.stir = clamp(p.stir + (p === held ? dt / p.patience : -dt / 1.5), 0, 1);
			if (p.stir >= 1) return takeOff(p);

			// Watching: after a beat the head turns to the pointer and follows it,
			// with a look away now and then so it never stares, and a tilt of the
			// head if the pointer holds still.
			const watching = noticed > 0.1 && !p.act;
			if (!watching) {
				p.heed = 0;
				p.aside = false;
			} else {
				if (p.heed === 0) {
					p.glance = 2.5 + rnd() * 3.5;
					p.cock = (rnd() < 0.5 ? -1 : 1) * (0.2 + rnd() * 0.2);
				}
				p.heed += dt;
				if ((p.glance -= dt) <= 0) {
					p.aside = !p.aside;
					p.glance = p.aside ? 0.5 + rnd() * 0.8 : 2.5 + rnd() * 3.5;
					if (p.aside) p.gaze = lookOutToSea(p);
				}
				if (!p.aside && p.heed > p.nerve) {
					const eyeline = 24 * unit;
					p.gaze = {
						yaw: atan2(-eyeline, dx),
						pitch: clamp(atan2(-dy, hypot(dx, eyeline)) * 0.6, -0.4, 0.5),
						tilt: pointer.quiet > 0.7 ? p.cock : 0
					};
				}
			}

			// alert birds stand a little taller
			let crouch = -0.08 * noticed - 0.2 * smooth(0.2, 0.8, p.stir);
			let open = 0;
			const act = p.act;
			if (act) {
				const done = 1 - act.left / act.span;
				if (act.kind === 'stretch') {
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
				if ((act.left -= dt) <= 0) {
					p.act = null;
					p.hop = p.sway = 0;
					if (act.kind === 'preen') p.gaze = lookOutToSea(p);
				}
			} else if (watching) {
				// too interested to preen, but a restless one may still hop or stretch
				if (rnd() < 0.6 * p.stir * dt)
					begin(p, rnd() < 0.6 ? 'hop' : 'stretch', rnd() < 0.6 ? 0.6 : 1.3);
			} else if ((p.idle -= dt) <= 0) {
				fidget(p);
			}
			if (!open) wings(p, 0, 0, 6, dt);
			stand(p, dt, crouch, open);
		},

		// A moment to turn toward open air, crouch and raise the wings.
		coil(p, dt) {
			p.t += dt;
			p.gaze = { yaw: p.exitYaw, pitch: -0.1, tilt: 0 };
			p.stroll = p.step;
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
			// one flight in four heads right out toward the horizon before turning back
			p.toSea = rnd() < 0.25 ? (1.6 + rnd() * 1.6) * D : 0;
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
			}
		},

		fly(p, dt) {
			if (p.toSea) {
				// away toward the horizon, shrinking, then home again
				const out = { x: eye.x + p.lift * 4, y: eye.y - 4 * B, z: 8 * D };
				steer(p, toward(p.pos, out), dt, { speed: 1.3 * p.cruise });
				if (p.pos.z > p.toSea) p.state = 'approach';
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
			if ((p.stamina -= dt) <= 0) p.state = 'approach';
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
			const hurry = 1 + 0.9 * clamp(p.pos.z / (2 * D), 0, 1);
			steer(p, toward(p.pos, gate), dt, {
				speed: p.cruise * hurry * (0.35 + 0.65 * clamp(left / (8 * B), 0, 1))
			});
			if (left < 1.4 * B) {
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
			}
			p.closest = Math.min(p.closest, left);
		},

		// Feet down, a dip to take the landing, wings folding away.
		settle(p, dt) {
			p.t = Math.min(1, p.t + dt / 0.45);
			const eased = 1 - (1 - p.t) ** 3;
			wings(p, 0.3 * (1 - p.t), 0.3, 6, dt);
			stand(p, dt, sin(PI * p.t) * 0.8, 1 - p.t);
			for (const axis of ['x', 'y', 'z'])
				p.pos[axis] = p.from[axis] + (p.pos[axis] - p.from[axis]) * eased;
			if (p.t < 1) return;
			// landed facing the rock: turn round to the view
			p.state = 'perched';
			p.idle = 2 + rnd() * 3;
			p.staying = 4 + rnd() * 4;
			p.gaze = lookOutToSea(p);
		}
	};

	function step(dt) {
		clock += dt;
		aloof -= dt;
		if (caller?.state !== 'fly') caller = null;
		if (bidden?.state !== 'perched') bidden = null;
		pointer.quiet += dt;
		held = bidden ?? (attentive() ? under() : null);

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
		// pointer has a bird's attention, nor for a moment after.
		if (held) lull = Math.max(lull, 4);
		if ((lull -= dt) <= 0) {
			lull = 6 + rnd() * 9;
			const resting = puffins.filter((p) => p.state === 'perched' && p.staying <= 0);
			const aloft = puffins.filter((p) => !grounded(p)).length;
			if (resting.length && aloft < 2) takeOff(resting[Math.floor(rnd() * resting.length)]);
		}

		for (const p of puffins) {
			update[p.state](p, dt);
			p.beat += dt * p.rate * PI * 2;
		}
	}

	// One bird is already on its way in from the sea as the page opens.
	const arriving = puffins[Math.floor(rnd() * puffins.length)];
	Object.assign(arriving, {
		state: 'approach',
		pos: { x: eye.x - 3 * B, y: eye.y - 5 * B, z: 2.4 * D },
		yaw: -PI / 2,
		speed: 1.6 * CRUISE,
		spread: 1,
		gear: 0
	});

	return {
		step,
		/** Depth of the sea stack's puffins, for layering against the scenery. */
		stackDepth: D * (1 / land.far - 1),
		/** Every bird, furthest first, as a pose for `drawPuffin`. */
		poses() {
			return puffins
				.toSorted((a, b) => b.pos.z - a.pos.z)
				.map((p) => {
					const seen = project(p.pos);
					// feet are planted once it is down; a landing bird's meet the ground late
					const down = grounded(p) && !(p.state === 'settle' && p.t < 0.35);
					const feet = down ? project({ ...p.feet, y: p.feet.y - p.hop }) : null;
					return { ...p, clock, depth: p.pos.z, x: seen.x, y: seen.y, size: B * seen.s, feet };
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
