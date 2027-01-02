// How the bots think. They only know what they have seen or heard: sight needs a clear line and takes
// longer at range, sounds give a rough direction, and a lost target is searched for where it was last seen.

const BOTS = (function () {
  // react: seconds before the first shot. sigma: aim wobble (radians). detect: how fast they notice you.
  // fov: half the view angle. cap: best chance any shot can have. head: share of hits that are headshots.
  const SKILLS = {
    Recruit: { react: 0.85, sigma: 0.016, detect: 0.8, fov: 1.0, hear: 0.7, cap: 0.38, head: 0.02, pace: 0.85, clever: 0.25 },
    Regular: { react: 0.55, sigma: 0.011, detect: 1.2, fov: 1.15, hear: 0.9, cap: 0.5, head: 0.05, pace: 0.95, clever: 0.55 },
    Veteran: { react: 0.36, sigma: 0.0078, detect: 1.7, fov: 1.25, hear: 1.1, cap: 0.62, head: 0.08, pace: 1.05, clever: 0.85 },
    Elite: { react: 0.27, sigma: 0.006, detect: 2.2, fov: 1.35, hear: 1.25, cap: 0.7, head: 0.11, pace: 1.12, clever: 1 }
  };
  const CHOICES = ['Recruit', 'Regular', 'Veteran', 'Elite', 'Mixed'];
  const rand = (a, b) => a + Math.random() * (b - a);
  const turnBy = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  let sounds = [], last = new WeakMap(), budget = { path: 0, cover: 0 };

  // something loud happened at x, z. who made it, so nobody chases their own noise
  function noise(x, z, radius, who) {
    sounds.push({ x, z, radius, who, t: performance.now() });
    if (sounds.length > 60) sounds.shift();
  }

  function reset(bot, now, index, choice, grace) {
    const name = choice === 'Mixed' ? ['Regular', 'Veteran', 'Recruit', 'Veteran', 'Elite', 'Regular'][index % 6] : choice;
    bot.ai = {
      skill: SKILLS[name] || SKILLS.Veteran, level: name, state: 'patrol', target: null, sees: false, aware: new Map(),
      mem: null, path: [], goal: null, pace: 1.9, until: 0, think: now + index * 23, heardAt: now, react: 0, track: 0,
      next: now + grace, vel: { x: 0, z: 0 }, stuck: 0, checked: now, was: null, wait: 0, cover: null, steps: 0,
      crouch: false, lookAt: null, alert: 0, scan: 0, scanAt: 0, flinch: false, kick: false, targetY: null,
      lean: Math.random() < 0.5 ? 1 : -1, look: Math.random() * 7, noiseAt: 0, shots: 0
    };
  }

  // everyone who can be seen: where their head and chest are, and how fast they move
  function actors(game, now, dt) {
    const list = [];
    const add = (ref, x, y, z, headY, chestY, low, team) => {
      let was = last.get(ref);
      if (!was) { was = { x, z, vx: 0, vz: 0 }; last.set(ref, was); }
      const k = Math.min(1, dt * 8);
      if (dt > 0 && Math.hypot(x - was.x, z - was.z) < 3) { was.vx += ((x - was.x) / dt - was.vx) * k; was.vz += ((z - was.z) / dt - was.vz) * k; }
      else was.vx = was.vz = 0;
      was.x = x; was.z = z;
      list.push({ ref, x, y, z, head: { x, y: headY, z }, chest: { x, y: chestY, z }, vx: was.vx, vz: was.vz, speed: Math.hypot(was.vx, was.vz), low, team });
    };
    game.bots.forEach(b => {
      if (!b.alive) return;
      const p = b.el.object3D.position;
      const J = b.el.object3D.children[0].userData.rig.J;
      add(b, p.x, p.y, p.z, p.y + J[6].y - 0.03, p.y + J[2].y - 0.14, J[0].y < 0.72, b.team);
    });
    if (game.inArena && game.me.alive !== false && !game.spectating) {
      const h = game.el.camera.getWorldPosition(new THREE.Vector3());
      add(game.me, h.x, game.floorY, h.z, h.y, h.y - 0.35, game.stance > 0 || h.y - game.floorY < 1.25, game.woods ? 'me' : 'blue');
    }
    return list;
  }

  const eyeOf = (bot) => { const p = bot.el.object3D.position; return { x: p.x, y: p.y + bot.el.object3D.children[0].userData.rig.J[6].y - 0.07, z: p.z }; };
  const canSee = (world, eye, a) => world.sees(eye, a.head) || world.sees(eye, a.chest);

  function think(bot, list, world, now, dt) {
    const ai = bot.ai, s = ai.skill, p = bot.el.object3D.position, facing = bot.el.object3D.rotation.y, eye = eyeOf(bot);
    let best = null, bestScore = Infinity;
    list.forEach(a => {
      if (a.ref === bot || a.team === bot.team && !world.everyone) return;
      const d = flat(a, p);
      let aware = ai.aware.get(a.ref) || 0;
      const off = Math.abs(turnBy(Math.atan2(a.x - p.x, a.z - p.z) - facing));
      const seen = d < 110 && (off < s.fov || d < 3.5) && canSee(world, eye, a);
      if (seen) {
        const firing = now - (a.ref.firedAt || 0) < 900;
        const rate = s.detect * Math.max(0.2, Math.min(7, 32 / d)) * (a.speed > 0.8 ? 1.5 : 1) * (a.low ? 0.55 : 1) * (off < 0.5 ? 1 : 0.6) * (firing ? 3 : 1);
        aware = Math.min(1.6, aware + rate * dt);
      } else aware = Math.max(0, aware - dt * 0.45);
      ai.aware.set(a.ref, aware);
      // something half-seen: stop and look that way until sure
      if (seen && aware < 1 && aware > 0.08) ai.glimpse = { x: a.x, z: a.z, until: now + 900 };
      if (seen && aware >= 1) {
        const score = d * (a.ref === ai.target ? 0.65 : 1);
        if (score < bestScore) { bestScore = score; best = a; }
      }
    });
    if (best) {
      if (ai.target !== best.ref || !ai.sees) {
        const fresh = ai.target !== best.ref || now - (ai.mem ? ai.mem.t : 0) > 2500;
        ai.react = now + s.react * rand(0.8, 1.35) * (fresh ? 1000 : 450);
        // a new face: stand and shoot first, think about moving afterwards
        if (fresh) { ai.track = 0; ai.shots = 0; ai.tactic = 'strafe'; ai.cover = null; ai.goal = null; ai.path = []; ai.until = ai.react + rand(500, 1400); ai.wait = ai.react + 250; }
      }
      ai.target = best.ref;
      ai.sees = true;
      ai.mem = { x: best.x, z: best.z, t: now };
      ai.targetY = best.chest.y;
      ai.alert = now + 7000;
      if (ai.state !== 'engage' && ai.state !== 'reposition') { ai.state = 'engage'; ai.until = 0; }
    } else {
      ai.sees = false;
      // ducked behind cover on purpose is not the same as having lost them
      const hiding = ai.tactic === 'cover' && ai.cover && now < ai.until && ai.mem && now - ai.mem.t < 4500;
      if (ai.state === 'engage' && !hiding) { ai.state = 'hunt'; ai.until = now + rand(700, 2200); ai.steps = 0; ai.goal = null; ai.path = []; }
    }
    // sounds since the last look round
    sounds.forEach(n => {
      if (n.t <= ai.heardAt || n.who === bot || ai.sees) return;
      if (!world.everyone && n.who && (n.who.team || 'blue') === bot.team) return;
      const d = Math.hypot(n.x - p.x, n.z - p.z);
      if (d > n.radius * s.hear || Math.random() > 1.15 - d / (n.radius * s.hear)) return;
      const err = d * 0.13;
      ai.lookAt = { x: n.x, z: n.z, until: now + rand(1600, 3200) };
      ai.alert = now + 6000;
      if (ai.state === 'patrol' || ai.state === 'investigate') {
        ai.state = 'investigate'; ai.steps = 0; ai.path = []; ai.wait = now + rand(150, 600);
        ai.goal = { x: n.x + rand(-err, err), z: n.z + rand(-err, err) };
        ai.mem = { x: ai.goal.x, z: ai.goal.z, t: now };
      }
    });
    ai.heardAt = now;
  }

  // hit, or a round cracked past: get out of the line of fire and work out roughly where it came from
  function attacked(bot, from, now) {
    const ai = bot.ai;
    if (!ai || !from) return;
    const p = bot.el.object3D.position, err = Math.hypot(from.x - p.x, from.z - p.z) * 0.08;
    if (!ai.sees) ai.mem = { x: from.x + rand(-err, err), z: from.z + rand(-err, err), t: now };
    ai.flinch = true;
    ai.alert = now + 8000;
    ai.lookAt = { x: ai.mem.x, z: ai.mem.z, until: now + 2500 };
    if (ai.state !== 'reposition' && Math.random() < 0.35 + ai.skill.clever * 0.6) { ai.state = 'reposition'; ai.cover = null; ai.goal = null; ai.path = []; ai.until = now + 4500; }
    else if (!ai.sees && ai.state !== 'reposition') { ai.state = 'hunt'; ai.until = now + 400; ai.steps = 0; ai.goal = null; ai.path = []; }
  }

  // somewhere out of the threat's view with a spot a step to one side that has a shot
  function findCover(bot, world, threat, now) {
    if (budget.cover <= 0) return undefined;
    budget.cover--;
    const p = bot.el.object3D.position, eye = { x: threat.x, y: world.ground(threat.x, threat.z) + 1.55, z: threat.z };
    let best = null, score = -Infinity;
    for (let i = 0; i < 20; i++) {
      const a = i / 20 * Math.PI * 2 + Math.random() * 0.3, r = rand(2.5, 15);
      const x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r;
      if (world.blocked(x, z, 0.4)) continue;
      const g = world.ground(x, z);
      const tall = world.sees(eye, { x, y: g + 1.5, z });
      if (tall && world.sees(eye, { x, y: g + 0.95, z })) continue;
      const dx = x - eye.x, dz = z - eye.z, l = Math.hypot(dx, dz) || 1;
      let peek = tall ? { x, z } : null;
      for (const side of tall ? [] : [1.3, -1.3, 2.2, -2.2]) {
        const px = x - dz / l * side, pz = z + dx / l * side;
        if (!world.blocked(px, pz, 0.3) && world.sees(eye, { x: px, y: world.ground(px, pz) + 1.6, z: pz })) { peek = { x: px, z: pz }; break; }
      }
      const v = -r - Math.abs(l - 24) * 0.12 + (peek ? 8 : 0) + Math.random() * 4;
      if (v > score) { score = v; best = { x, z, peek }; }
    }
    return best;
  }

  function route(bot, world, goal) {
    if (budget.path <= 0) return false;
    budget.path--;
    const p = bot.el.object3D.position;
    bot.ai.goal = goal;
    bot.ai.path = world.path(p.x, p.z, goal.x, goal.z);
    if (!bot.ai.path.length) { bot.ai.goal = null; return false; }
    return true;
  }
  const arrived = (ai) => ai.goal && !ai.path.length;
  const stop = (ai) => { ai.goal = null; ai.path = []; };
  const around = (x, z, angle, r) => ({ x: x + Math.sin(angle) * r, z: z + Math.cos(angle) * r });

  // decide where to be
  function plan(bot, world, now) {
    const ai = bot.ai, p = bot.el.object3D.position, s = ai.skill, mem = ai.mem;
    const bearing = mem ? Math.atan2(p.x - mem.x, p.z - mem.z) : 0, range = mem ? flat(mem, p) : 0;
    ai.crouch = false;
    if (ai.state === 'patrol') {
      if (arrived(ai)) { stop(ai); ai.wait = now + (Math.random() < 0.4 ? rand(700, 2600) : 0); ai.kneel = Math.random() < 0.3; }
      ai.crouch = ai.kneel && !ai.goal && now < ai.wait;
      if (!ai.goal && now > ai.wait) route(bot, world, world.spot(bot, now));
      ai.pace = ai.searched ? 3.7 : 1.9;
    } else if (ai.state === 'investigate') {
      ai.pace = 2.5;
      // creep the last stretch towards a noise
      if (mem && range < 13 && ai.skill.clever > 0.4) { ai.pace = 1.3; ai.crouch = 0.6; }
      if (ai.goal && !ai.path.length) {
        if (now < ai.wait) return;
        if (!ai.walked) { route(bot, world, ai.goal); ai.walked = true; return; }
        // there: look about, then try a couple of places nearby
        ai.walked = false; stop(ai); ai.steps++; ai.wait = now + rand(900, 2200);
      } else if (!ai.goal && now > ai.wait) {
        if (ai.steps > 2 || !mem) { ai.state = 'patrol'; return; }
        if (route(bot, world, around(mem.x, mem.z, Math.random() * 7, rand(4, 11)))) ai.walked = true;
      }
    } else if (ai.state === 'hunt') {
      ai.pace = 2.6;
      if (!mem || now - mem.t > 16000) { ai.state = 'patrol'; stop(ai); return; }
      if (now < ai.until) { ai.crouch = range > 18 && ai.lean > 0; return; }   // hold the aim on where they went for a moment
      if (ai.goal && ai.path.length) return;
      stop(ai);
      let goal;
      if (ai.steps === 0 && range > 14 && Math.random() < s.clever) goal = around(mem.x, mem.z, bearing + ai.lean * rand(0.7, 1.5), rand(9, Math.min(24, range)));
      else if (ai.steps < 2) goal = { x: mem.x, z: mem.z };
      else goal = around(mem.x, mem.z, Math.random() * 7, rand(5, 14));
      if (route(bot, world, goal)) { ai.steps++; ai.until = now + rand(0, 500); }
      if (ai.steps > 4) { ai.state = 'patrol'; ai.mem = null; }
    } else if (ai.state === 'reposition') {
      ai.pace = 3.9;
      if (!ai.cover && mem) {
        const c = findCover(bot, world, mem, now);
        if (c === undefined) return;
        ai.cover = c || around(p.x, p.z, bearing + ai.lean * rand(1, 1.9), rand(5, 10));
        stop(ai);
        if (!route(bot, world, { x: ai.cover.x, z: ai.cover.z })) ai.until = now + 600;
      }
      if (arrived(ai) || now > ai.until || !mem) {
        ai.state = ai.sees ? 'engage' : 'hunt';
        ai.tactic = ai.cover && ai.cover.peek && arrived(ai) ? 'cover' : null;
        if (ai.tactic === 'cover') ai.state = 'engage';
        ai.until = now + rand(900, 2000); ai.peeking = false; ai.swap = now + rand(600, 1500); ai.steps = 0; stop(ai);
      }
    } else if (ai.state === 'engage') {
      if (!mem) return;
      if (now > ai.until) {
        const r = Math.random(), clever = s.clever;
        ai.tactic = range < 11 ? (r < 0.75 ? 'strafe' : 'cover') : range > 18 && r > 0.93 - 0.22 * clever ? 'kneel' : r < 0.45 * clever ? 'cover' : r < 0.75 * clever ? 'flank' : range > 45 && r < 0.9 ? 'advance' : 'strafe';
        ai.until = now + rand(2200, 5000);
        ai.cover = null; stop(ai);
        if (Math.random() < 0.5) ai.lean = -ai.lean;
        if (ai.tactic === 'flank' || ai.tactic === 'advance') {
          const goal = ai.tactic === 'flank' ? around(mem.x, mem.z, bearing + ai.lean * rand(0.6, 1.5), Math.max(9, Math.min(34, range * rand(0.6, 0.95))))
            : around(mem.x, mem.z, bearing + ai.lean * rand(0.2, 0.6), range - rand(10, 18));
          if (!world.blocked(goal.x, goal.z, 0.3)) route(bot, world, goal); else ai.tactic = 'strafe';
        }
      }
      if (ai.tactic === 'cover') {
        if (!ai.cover) {
          const c = findCover(bot, world, mem, now);
          if (c === undefined) return;
          if (!c || !c.peek) { ai.tactic = 'strafe'; return; }
          ai.cover = c; ai.peeking = false; ai.swap = now + rand(900, 2200);
          route(bot, world, { x: c.x, z: c.z });
          ai.until = now + rand(6000, 10000);
        }
        ai.pace = 3.4;
        if (!ai.path.length && now > ai.swap) {
          ai.peeking = !ai.peeking;
          ai.swap = now + (ai.peeking ? rand(1100, 2600) : rand(500, 1700));
          const to = ai.peeking ? ai.cover.peek : ai.cover;
          ai.goal = { x: to.x, z: to.z }; ai.path = [[to.x, to.z]]; ai.pace = 2.6;
        }
        ai.crouch = !ai.peeking && !ai.path.length;
      } else if (ai.tactic === 'kneel') {
        stop(ai); ai.crouch = true;
      } else if (ai.tactic === 'strafe') {
        ai.pace = range < 11 ? 2.4 : 1.5;
        if (!ai.path.length && now > ai.wait) {
          ai.lean = Math.random() < 0.7 ? -ai.lean : ai.lean;
          const goal = around(p.x, p.z, bearing + Math.PI / 2 * ai.lean + rand(-0.4, 0.4), rand(0.8, 2.8));
          if (!world.blocked(goal.x, goal.z, 0.3)) { ai.goal = goal; ai.path = [[goal.x, goal.z]]; }
          ai.wait = now + rand(250, 1100);
        }
      } else ai.pace = 3.3;
    }
  }

  function walk(bot, list, world, now, dt) {
    const ai = bot.ai, o = bot.el.object3D, p = o.position, x0 = p.x, z0 = p.z;
    let heading = null;
    const staring = !ai.sees && ai.glimpse && now < ai.glimpse.until && ai.state !== 'reposition';
    if (ai.path.length && !staring) {
      // cut corners when the way past is clear, so routes look walked rather than plotted
      if (ai.path.length > 1 && now % 5 < 2) {
        const [nx, nz] = ai.path[1];
        let clear = Math.hypot(nx - p.x, nz - p.z) < 6;
        for (let i = 1; clear && i <= 5; i++) clear = !world.blocked(p.x + (nx - p.x) * i / 5, p.z + (nz - p.z) * i / 5, 0.38);
        if (clear) ai.path.shift();
      }
      const [tx, tz] = ai.path[0], dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz), step = ai.pace * ai.skill.pace * (ai.crouch ? 0.55 : 1) * dt;
      if (d > 0.01) heading = Math.atan2(dx, dz);
      let mx = d <= step ? dx : dx / d * step, mz = d <= step ? dz : dz / d * step;
      if (d <= step) ai.path.shift();
      if (world.walk) { const got = world.walk(p, { x: p.x + mx, z: p.z + mz }, p.y, ai.crouch ? 1.2 : 1.75, 0.25); p.x = got.x; p.z = got.z; }   // slides along the real shapes
      else if (!world.blocked(p.x + mx, p.z + mz, 0.25) || world.blocked(p.x, p.z, 0.25)) { p.x += mx; p.z += mz; }
      else if (!world.blocked(p.x + mx, p.z, 0.25)) p.x += mx;
      else if (!world.blocked(p.x, p.z + mz, 0.25)) p.z += mz;
    }
    // do not stand inside each other
    list.forEach(a => {
      if (a.ref === bot) return;
      const dx = p.x - a.x, dz = p.z - a.z, d = Math.hypot(dx, dz);
      if (d > 0.01 && d < 0.75) { const k = (0.75 - d) * Math.min(1, dt * 6) / d; if (!world.blocked(p.x + dx * k, p.z + dz * k, 0.25)) { p.x += dx * k; p.z += dz * k; } }
    });
    // going nowhere: try another way round, then give up on that place
    if (now - ai.checked > 800) {
      if (!staring && ai.goal && ai.path.length && ai.was && Math.hypot(p.x - ai.was.x, p.z - ai.was.z) < 0.3) {
        ai.stuck++;
        const g = ai.goal;
        stop(ai);
        if (ai.stuck < 3) route(bot, world, { x: g.x + rand(-3, 3), z: g.z + rand(-3, 3) });
        else { ai.stuck = 0; ai.state = 'patrol'; ai.mem = null; ai.cover = null; }
      } else if (ai.path.length) ai.stuck = 0;
      // (standing still to look is not being stuck)
      ai.was = { x: p.x, z: p.z };
      ai.checked = now;
    }
    ai.vel.x = (p.x - x0) / dt; ai.vel.z = (p.z - z0) / dt;
    // where to look
    let face = heading, rate = 6;
    if (!staring && ai.mem && (ai.sees || ai.state === 'engage' || ai.state === 'reposition' && now - ai.mem.t < 1200 || ai.state === 'hunt' && now < ai.until)) { face = Math.atan2(ai.mem.x - p.x, ai.mem.z - p.z); rate = 5 + ai.skill.clever * 4; }
    else if (staring) { face = Math.atan2(ai.glimpse.x - p.x, ai.glimpse.z - p.z); rate = 5; }
    else if (face === null) face = ai.lookAt && now < ai.lookAt.until ? Math.atan2(ai.lookAt.x - p.x, ai.lookAt.z - p.z) : o.rotation.y;
    const turn = turnBy(face - o.rotation.y);
    o.rotation.y += Math.sign(turn) * Math.min(Math.abs(turn), rate * dt);
    const moved = Math.hypot(p.x - x0, p.z - z0) / dt;
    p.y = world.ground(p.x, p.z);
    if (moved > 3 && now > ai.noiseAt) { ai.noiseAt = now + 600; noise(p.x, p.z, 11, bot); }
  }

  function shoot(game, bot, list, world, now, dt) {
    const ai = bot.ai, s = ai.skill;
    if (ai.sees) ai.track += dt;
    else ai.track = Math.max(0, ai.track - dt * 2);
    if (!ai.sees || now < ai.react || now < ai.next || bot.el.object3D.children[0].userData.rig.aim < 0.85) return;
    const a = list.find(x => x.ref === ai.target);
    if (!a || a.ref.alive === false) return;
    const p = bot.el.object3D.position, d = flat(a, p);
    if (Math.abs(turnBy(Math.atan2(a.x - p.x, a.z - p.z) - bot.el.object3D.rotation.y)) > 0.3) return;
    if (!canSee(world, eyeOf(bot), a)) { ai.next = now + 150; return; }
    const close = d < 13;
    ai.next = now + (close ? rand(260, 480) : rand(850, 1650) - s.clever * 150);
    const moving = Math.hypot(ai.vel.x, ai.vel.z);
    const sigma = s.sigma * (1 + 3 * Math.exp(-ai.track / 0.8)) + moving * 0.002;
    const spread = Math.max(0.05, sigma * d), size = a.low ? 0.22 : 0.29;
    let chance = (1 - Math.exp(-size * size / (2 * spread * spread))) / (1 + a.speed * 0.22);
    chance = Math.min(s.cap, chance) * (ai.shots === 0 ? 0.6 : 1);
    const hit = Math.random() < chance;
    const roll = Math.random();
    const part = ai.shots > 0 && roll < s.head ? 'head' : roll < s.head + 0.24 ? (Math.random() < 0.5 ? 'leg' : 'arm') : 'torso';
    ai.shots++;
    ai.kick = true;
    bot.firedAt = now;
    noise(p.x, p.z, 75, bot);
    game.botShot(bot, a.ref, d, { hit, part, damage: part === 'head' ? 100 : part === 'torso' ? (close ? 26 : 35) : (close ? 17 : 23) });
  }

  // stance, weapon and gaze for this frame
  function pose(game, bot, dt) {
    const mesh = bot.el.object3D.children[0], o = bot.el.object3D, p = o.position, ai = game.playing && bot.ai, now = performance.now();
    const woods = game.woods, want = { ground: woods ? WOODS.height : () => p.y, aim: 0, crouch: 0, look: { yaw: 0, pitch: 0 }, pitch: 0 };
    if (ai) {
      const moving = Math.hypot(ai.vel.x, ai.vel.z);
      const sprinting = moving > 2.9 && !ai.sees;
      const alert = ai.sees || ai.state === 'engage' || ai.state === 'hunt' || now < ai.alert || (ai.glimpse && now < ai.glimpse.until) || now - (bot.firedAt || 0) < 1500;
      want.aim = alert && !sprinting ? 1 : 0;
      want.crouch = +ai.crouch;
      let at = null;
      if (ai.mem && (ai.sees || ai.state === 'engage' || ai.state === 'hunt')) at = ai.mem;
      else if (ai.glimpse && now < ai.glimpse.until) at = ai.glimpse;
      else if (ai.lookAt && now < ai.lookAt.until) at = ai.lookAt;
      if (at) {
        const d = Math.hypot(at.x - p.x, at.z - p.z);
        want.look.yaw = turnBy(Math.atan2(at.x - p.x, at.z - p.z) - o.rotation.y);
        if (ai.targetY !== null && d > 0.5) want.pitch = want.look.pitch = Math.atan2(ai.targetY - (p.y + mesh.userData.rig.J[2].y), d);
      } else {
        // glancing about: look somewhere, hold it, look somewhere else
        if (now > ai.scanAt) { ai.scan = Math.random() < 0.35 ? 0 : rand(-1.2, 1.2); ai.scanAt = now + rand(900, 3200); }
        want.look.yaw = ai.scan;
      }
      want.flinch = ai.flinch;
      want.kick = ai.kick;
      ai.flinch = ai.kick = false;
    }
    RIG.animate(mesh, want, dt);
  }

  return {
    SKILLS, CHOICES, noise, reset, attacked, pose,
    clear: () => { sounds = []; },
    tick: function (game, world, dt) {
      const now = performance.now();
      budget = { path: 2, cover: 1 };
      sounds = sounds.filter(n => now - n.t < 1500);
      const list = actors(game, now, dt);
      const alive = game.bots.filter(b => b.alive && b.ai);
      // start at a different bot each frame, so the path and cover allowance is shared fairly
      const first = (this.turnAt = ((this.turnAt || 0) + 1) % (alive.length || 1));
      for (let i = 0; i < alive.length; i++) {
        const b = alive[(first + i) % alive.length];
        if (!game.playing || !b.alive) continue;
        if (now >= b.ai.think) { const since = Math.min(0.4, (now - (b.ai.thought || now - 150)) / 1000); b.ai.thought = now; b.ai.think = now + rand(110, 170); think(b, list, world, now, since); }
        plan(b, world, now);
        walk(b, list, world, now, dt);
        shoot(game, b, list, world, now, dt);
      }
    }
  };
})();

// ---------- the two maps, as the bots see them ----------
const FIELDS = {
  woods: function (game) {
    // places with a roof over them, found once: cabins, sheds, the mill
    if (!FIELDS.indoors) {
      FIELDS.indoors = [];
      for (let x = -84; x <= 84; x += 3) for (let z = -84; z <= 84; z += 3) {
        if (WOODS.blocked(x, z, 0.4) || !WOODS.openAt(x, z)) continue;
        if (WOODS.ray({ x, y: WOODS.height(x, z) + 1.7, z }, { x: 0, y: 1, z: 0 }, 7) < Infinity) FIELDS.indoors.push([x, z]);
      }
    }
    const POI = [[0, 10], [24, 26], [-50, 46], [6, 58], [56, 18], [-60, 4], [40, -40], [-30, -36], [4, -60], [-20, 20], [40, 40], [-4, -24], [0, -6], [20, -5]];
    return {
      everyone: true,
      sees: WOODS.sees, blocked: WOODS.blocked, ground: WOODS.height, path: WOODS.path, walk: WOODS.walk,
      // the longer a round goes, the closer to the middle everyone looks, so it always finishes
      spot: (bot, now) => {
        const t = (now - game.roundStart) / 1000;
        if (t < 100 && game.alivePlayers().length > 4) {
          const p = bot.el.object3D.position;
          const near = Math.random() < 0.4 ? FIELDS.indoors.filter(s => Math.hypot(s[0] - p.x, s[1] - p.z) < 40) : [];
          if (near.length) { const s = near[Math.floor(Math.random() * near.length)]; return { x: s[0], z: s[1] }; }
          const s = POI[Math.floor(Math.random() * POI.length)];
          return { x: s[0] + (Math.random() - 0.5) * 16, z: s[1] + (Math.random() - 0.5) * 16 };
        }
        // late on, or with few left: search the whole map place by place, nearest unsearched first
        const ai = bot.ai, p = bot.el.object3D.position, all = WOODS.SPAWNS.concat(POI);
        ai.searched = ai.searched || new Set();
        if (ai.searched.size >= all.length - 2) ai.searched.clear();
        let best = 0, score = Infinity;
        all.forEach((s, i) => {
          if (ai.searched.has(i)) return;
          const v = Math.hypot(s[0] - p.x, s[1] - p.z) * (0.6 + Math.random() * 0.8);
          if (v < score) { score = v; best = i; }
        });
        ai.searched.add(best);
        return { x: all[best][0], z: all[best][1] };
      }
    };
  },

  // the two rooftops: each bot keeps to its own, and shoots across the gap
  roofs: function (game) {
    const boxes = game.walls.map(w => { w.object3D.updateMatrixWorld(true); return new THREE.Box3().setFromObject(w.object3D); });
    const ray = new THREE.Ray(), from = new THREE.Vector3(), dir = new THREE.Vector3(), at = new THREE.Vector3();
    const sees = (a, b) => {
      from.set(a.x, a.y, a.z);
      dir.set(b.x - a.x, b.y - a.y, b.z - a.z);
      const l = dir.length();
      ray.set(from, dir.normalize());
      return !boxes.some(box => ray.intersectBox(box, at) && at.distanceTo(from) < l - 0.2);
    };
    const blocked = (x, z, r) => Math.abs(x) > 13.6 || Math.abs(z) < 3.2 || Math.abs(z) > 29.6 ||
      game.solids.some(o => Math.abs(x - o.x) < o.w - 0.25 + (r || 0.25) && Math.abs(z - o.z) < o.d - 0.25 + (r || 0.25));
    const STEP = 0.8, W = 35, H = 34;
    const path = (fx, fz, tx, tz) => {
      const side = fz < 0 ? -1 : 1;
      const cell = (x, z) => [Math.max(0, Math.min(W - 1, Math.round((x + 13.6) / STEP))), Math.max(0, Math.min(H - 1, Math.round((side * z - 3.2) / STEP)))];
      const point = (i, j) => [i * STEP - 13.6, side * (j * STEP + 3.2)];
      const [si, sj] = cell(fx, fz), [gi, gj] = cell(tx, tz), came = new Map([[si * H + sj, -1]]), queue = [si * H + sj];
      let nearest = si * H + sj, best = Infinity;
      for (let q = 0; q < queue.length; q++) {
        const c = queue[q], i = Math.floor(c / H), j = c % H, d = Math.hypot(i - gi, j - gj);
        if (d < best) { best = d; nearest = c; }
        if (d === 0) break;
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, b]) => {
          const ni = i + a, nj = j + b, n = ni * H + nj;
          if (ni < 0 || nj < 0 || ni >= W || nj >= H || came.has(n)) return;
          const [x, z] = point(ni, nj);
          if (blocked(x, z, 0.3)) return;
          came.set(n, c);
          queue.push(n);
        });
      }
      const out = [];
      for (let c = nearest; c >= 0 && c !== si * H + sj; c = came.get(c)) out.unshift(point(Math.floor(c / H), c % H));
      return out;
    };
    return {
      everyone: false, sees, blocked, path, ground: () => 0,
      spot: bot => {
        const side = bot.team === 'blue' ? 1 : -1;
        return { x: (Math.random() - 0.5) * 24, z: side * (4 + Math.random() * 18) };
      }
    };
  }
};
