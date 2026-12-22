// Turbo Teapot Kart Club — pure race logic (no DOM).
// Shared unchanged between the browser game and the Node unit tests.
(function (global) {
  "use strict";

  // ---- Track: closed Catmull-Rom loop -------------------------------------
  var CONTROL = [
    [0, -520], [330, -500], [560, -360], [620, -120], [470, 40],
    [520, 260], [330, 430], [60, 380], [-160, 500], [-430, 420],
    [-560, 180], [-420, -40], [-560, -280], [-330, -460]
  ];
  var HALF_WIDTH = 95;          // drivable half width of the asphalt
  var SAMPLES_PER_SEG = 40;

  function catmull(p0, p1, p2, p3, t) {
    var t2 = t * t, t3 = t2 * t;
    return [
      0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t +
        (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
        (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
      0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t +
        (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
        (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
    ];
  }

  function buildTrack() {
    var pts = [];
    var n = CONTROL.length;
    for (var i = 0; i < n; i++) {
      var p0 = CONTROL[(i - 1 + n) % n], p1 = CONTROL[i];
      var p2 = CONTROL[(i + 1) % n], p3 = CONTROL[(i + 2) % n];
      for (var j = 0; j < SAMPLES_PER_SEG; j++) {
        pts.push(catmull(p0, p1, p2, p3, j / SAMPLES_PER_SEG));
      }
    }
    var samples = [], total = 0;
    for (var k = 0; k < pts.length; k++) {
      var a = pts[k], b = pts[(k + 1) % pts.length];
      var dx = b[0] - a[0], dy = b[1] - a[1];
      var len = Math.hypot(dx, dy) || 1;
      samples.push({
        x: a[0], y: a[1],
        tx: dx / len, ty: dy / len,       // tangent
        nx: -dy / len, ny: dx / len,      // normal
        dist: total
      });
      total += len;
    }
    return { samples: samples, length: total, halfWidth: HALF_WIDTH };
  }

  var TRACK = buildTrack();
  var N = TRACK.samples.length;

  // Nearest sample to (x,y), searching a window around `hint` (or all).
  function nearestSample(x, y, hint) {
    var best = -1, bestD = Infinity;
    var from = 0, to = N;
    // Narrow window: the track folds near itself, a wide search would
    // snap to a parallel straight and corrupt progress/AI targets.
    if (typeof hint === "number" && hint >= 0) { from = hint - 14; to = hint + 28; }
    for (var i = from; i < to; i++) {
      var idx = ((i % N) + N) % N;
      var s = TRACK.samples[idx];
      var d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
      if (d < bestD) { bestD = d; best = idx; }
    }
    var s2 = TRACK.samples[best];
    var lateral = (x - s2.x) * s2.nx + (y - s2.y) * s2.ny;
    return { index: best, lateral: lateral, dist: Math.sqrt(bestD) };
  }

  // ---- Karts ---------------------------------------------------------------
  var RACERS = [
    { name: "You", color: "#ffcf3f", dark: "#c9930a", skill: 1.0, player: true },
    { name: "Pippa", color: "#ff5d8f", dark: "#c22e5c", skill: 0.985 },
    { name: "Barnaby", color: "#4db2ff", dark: "#1d6fb8", skill: 0.975 },
    { name: "Miso", color: "#7ee081", dark: "#3d9b42", skill: 0.965 },
    { name: "Comet", color: "#b18cff", dark: "#7447d6", skill: 0.955 },
    { name: "Tangerine", color: "#ff9440", dark: "#cc5f14", skill: 0.945 },
    { name: "Noodle", color: "#4fe0d0", dark: "#1d9b8f", skill: 0.935 },
    { name: "Pickle", color: "#a8e063", dark: "#6da544", skill: 0.925 }
  ];
  var LAPS = 3;
  var MAX_SPEED = 430;        // px/s on asphalt
  var GRASS_SPEED = 175;
  var ACCEL = 330;
  var BRAKE = 520;
  var REVERSE_SPEED = 130;

  function gridSlot(i) {
    // Two columns behind the start line (sample 0), staggered.
    var back = 55 + Math.floor(i / 2) * 78;
    var side = (i % 2 === 0 ? -1 : 1) * 42;
    var idx = ((N - Math.round(back / (TRACK.length / N))) % N + N) % N;
    var s = TRACK.samples[idx];
    return {
      x: s.x + s.nx * side, y: s.y + s.ny * side,
      angle: Math.atan2(s.ty, s.tx), sample: idx
    };
  }

  function makeKart(i) {
    var g = gridSlot(i);
    return {
      id: i, name: RACERS[i].name, color: RACERS[i].color, dark: RACERS[i].dark,
      skill: RACERS[i].skill, isPlayer: !!RACERS[i].player,
      x: g.x, y: g.y, angle: g.angle, speed: 0,
      sample: g.sample, lateral: 0, offTrack: false,
      lap: 1, progress: -((55 + Math.floor(i / 2) * 78) / TRACK.length),
      checkpoint: 0, finished: false, finishTime: 0, place: 0,
      item: null, boostT: 0, shieldT: 0, spinT: 0, driftCharge: 0, drifting: false,
      lapStart: 0, lapTimes: [], bestLap: 0,
      aiOffset: (i % 2 === 0 ? -1 : 1) * (18 + (i * 13) % 40),
      aiWobble: i * 1.7
    };
  }

  // Item boxes: rows across the track at fixed fractions of the lap.
  var ITEM_ROWS = [0.16, 0.38, 0.58, 0.8];
  function makeItemBoxes() {
    var boxes = [];
    ITEM_ROWS.forEach(function (frac) {
      [-52, 0, 52].forEach(function (side) {
        var idx = Math.floor(frac * N) % N;
        var s = TRACK.samples[idx];
        boxes.push({ x: s.x + s.nx * side, y: s.y + s.ny * side, active: true, respawnT: 0 });
      });
    });
    return boxes;
  }

  var ITEMS = ["turbo", "shield", "banana"];

  function createRace(seed) {
    var karts = RACERS.map(function (_, i) { return makeKart(i); });
    return {
      state: "countdown",           // countdown -> racing -> finished
      countdownT: 3.6,
      time: 0,
      laps: LAPS,
      karts: karts,
      boxes: makeItemBoxes(),
      bananas: [],
      rngState: (seed || 1234567) >>> 0,
      message: "", messageT: 0,
      finishOrder: []
    };
  }

  function rng(race) {
    // mulberry32 — deterministic for tests
    race.rngState = (race.rngState + 0x6D2B79F5) >>> 0;
    var t = race.rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function angleDiff(a, b) {
    var d = a - b;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return d;
  }

  // AI / autopilot input for a kart.
  function aiInput(race, kart, dt) {
    var lookAhead = 130 + kart.speed * 0.55;
    var step = TRACK.length / N;
    var idx = (kart.sample + Math.round(lookAhead / step)) % N;
    var s = TRACK.samples[idx];
    var wobble = Math.sin(race.time * 0.35 + kart.aiWobble) * 16;
    var tx = s.x + s.nx * (kart.aiOffset + wobble);
    var ty = s.y + s.ny * (kart.aiOffset + wobble);
    // Steer around bananas just ahead.
    for (var i = 0; i < race.bananas.length; i++) {
      var b = race.bananas[i];
      var bd = Math.hypot(b.x - kart.x, b.y - kart.y);
      if (bd < 120) { tx += (kart.x - b.x) * 0.8; ty += (kart.y - b.y) * 0.8; }
    }
    var want = Math.atan2(ty - kart.y, tx - kart.x);
    var diff = angleDiff(want, kart.angle);
    var steer = Math.max(-1, Math.min(1, diff * 2.4));
    // Slow for sharp bends ahead.
    var far = TRACK.samples[(kart.sample + Math.round(260 / step)) % N];
    var bend = Math.abs(angleDiff(Math.atan2(far.ty, far.tx), kart.angle));
    var target = MAX_SPEED * kart.skill * (bend > 0.9 ? 0.62 : bend > 0.55 ? 0.8 : 1);
    // Mild rubber-banding keeps the pack honest but close.
    var player = race.karts[0];
    if (!kart.isPlayer) {
      var gap = (player.progress - kart.progress) * TRACK.length;
      target *= 1 + Math.max(-0.035, Math.min(0.05, gap / 9000));
    }
    return {
      steer: steer,
      throttle: kart.speed < target ? 1 : 0,
      brake: kart.speed > target + 60 ? 1 : 0,
      drift: Math.abs(diff) > 0.75 && kart.speed > 300,
      useItem: false
    };
  }

  function useItem(race, kart) {
    if (!kart.item || kart.spinT > 0) return null;
    var item = kart.item;
    kart.item = null;
    if (item === "turbo") kart.boostT = Math.max(kart.boostT, 1.6);
    if (item === "shield") kart.shieldT = 6;
    if (item === "banana") {
      race.bananas.push({
        x: kart.x - Math.cos(kart.angle) * 46,
        y: kart.y - Math.sin(kart.angle) * 46,
        owner: kart.id, age: 0
      });
    }
    return item;
  }

  function stepKart(race, kart, input, dt) {
    if (kart.finished) {
      // Coast to a stop after the line.
      kart.speed = Math.max(0, kart.speed - 160 * dt);
    }
    if (kart.spinT > 0) {
      kart.spinT -= dt;
      kart.angle += 11 * dt;
      kart.speed = Math.max(0, kart.speed - 420 * dt);
      input = { steer: 0, throttle: 0, brake: 0, drift: false };
    }
    kart.boostT = Math.max(0, kart.boostT - dt);
    kart.shieldT = Math.max(0, kart.shieldT - dt);

    var near = nearestSample(kart.x, kart.y, kart.sample);
    kart.sample = near.index;
    kart.lateral = near.lateral;
    kart.offTrack = Math.abs(near.lateral) > HALF_WIDTH;

    var topSpeed = kart.offTrack ? GRASS_SPEED : MAX_SPEED;
    if (kart.boostT > 0) topSpeed = 600;
    if (!kart.isPlayer) topSpeed *= kart.skill;

    if (input.throttle && !kart.finished) {
      kart.speed += ACCEL * (kart.boostT > 0 ? 1.7 : 1) * dt;
    }
    if (input.brake) {
      if (kart.speed > 12) kart.speed -= BRAKE * dt;
      else kart.speed = Math.max(-REVERSE_SPEED, kart.speed - 240 * dt);
    }
    // Drag toward the surface top speed.
    if (kart.speed > topSpeed) kart.speed = Math.max(topSpeed, kart.speed - 300 * dt);
    if (!input.throttle && !input.brake) {
      kart.speed -= kart.speed * 0.55 * dt;
      if (Math.abs(kart.speed) < 4) kart.speed = 0;
    }
    if (kart.offTrack && kart.speed > GRASS_SPEED && kart.boostT <= 0) {
      kart.speed = Math.max(GRASS_SPEED, kart.speed - 380 * dt);
    }

    // Steering: sharper while drifting; drift charges a mini-turbo.
    var speedFactor = Math.min(1, Math.abs(kart.speed) / 150);
    var turnRate = (input.drift ? 3.1 : 2.15) * speedFactor;
    if (kart.speed < 0) turnRate = -turnRate;
    kart.drifting = !!input.drift && Math.abs(input.steer) > 0.25 && kart.speed > 230;
    if (kart.drifting) {
      kart.driftCharge = Math.min(1.4, kart.driftCharge + dt);
      kart.speed -= 26 * dt;
    } else {
      if (kart.driftCharge > 0.55) kart.boostT = Math.max(kart.boostT, 0.55 + kart.driftCharge * 0.5);
      kart.driftCharge = 0;
    }
    kart.angle += input.steer * turnRate * dt;

    kart.x += Math.cos(kart.angle) * kart.speed * dt;
    kart.y += Math.sin(kart.angle) * kart.speed * dt;

    // Soft wall at the grass edge so nobody leaves the park.
    var near2 = nearestSample(kart.x, kart.y, kart.sample);
    kart.sample = near2.index;
    kart.lateral = near2.lateral;
    var limit = HALF_WIDTH + 85;
    if (Math.abs(near2.lateral) > limit) {
      var s = TRACK.samples[near2.index];
      var push = Math.abs(near2.lateral) - limit;
      var sign = Math.sign(near2.lateral);
      kart.x -= s.nx * sign * push;
      kart.y -= s.ny * sign * push;
      kart.speed *= 0.82;
    }

    updateProgress(race, kart);
  }

  function updateProgress(race, kart) {
    var frac = kart.sample / N;
    var prevLapFrac = kart.progress - Math.floor(kart.progress);
    // Crossing the line forward: frac wraps from ~1 to ~0 with all checkpoints hit.
    if (prevLapFrac > 0.82 && frac < 0.18 && kart.checkpoint === 3 && !kart.finished) {
      var lapTime = race.time - kart.lapStart;
      if (kart.lap >= 1 && race.time > 1) {
        kart.lapTimes.push(lapTime);
        if (!kart.bestLap || lapTime < kart.bestLap) kart.bestLap = lapTime;
      }
      kart.lapStart = race.time;
      kart.lap += 1;
      kart.checkpoint = 0;
      if (kart.lap > race.laps) {
        kart.finished = true;
        kart.finishTime = race.time;
        race.finishOrder.push(kart.id);
        kart.place = race.finishOrder.length;
        if (kart.isPlayer) {
          race.state = "finished";
          race.message = kart.place === 1 ? "You win the Teapot Trophy!" :
            "Finished P" + kart.place + " of " + race.karts.length;
          race.messageT = 99;
        } else if (race.state === "racing") {
          race.message = kart.name + " finished P" + kart.place;
          race.messageT = 3;
        }
      } else if (kart.isPlayer && race.state === "racing") {
        race.message = kart.lap === race.laps ? "Final lap!" : "Lap " + kart.lap + " / " + race.laps;
        race.messageT = 2.4;
      }
    }
    // Quarter checkpoints (updated after the crossing check) stop
    // start-line camping from counting laps.
    var quarter = Math.floor(frac * 4) % 4;
    if (quarter === (kart.checkpoint + 1) % 4) kart.checkpoint = quarter;
    var base = Math.max(0, kart.lap - 1);
    if (kart.progress < 0 && frac > 0.5) base = -1; // still behind the line on the grid
    kart.progress = base + frac;
    if (kart.finished) kart.progress = race.laps + (1 - kart.place / 100);
  }

  function standings(race) {
    return race.karts.slice().sort(function (a, b) {
      if (a.finished && b.finished) return a.place - b.place;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
  }

  function stepRace(race, playerInput, dt) {
    dt = Math.min(dt, 1 / 30);
    if (race.state === "countdown") {
      race.countdownT -= dt;
      race.karts.forEach(function (k) { k.speed = 0; });
      if (race.countdownT <= 0) {
        race.state = "racing";
        race.time = 0;
        race.karts.forEach(function (k) { k.lapStart = 0; });
        race.message = "GO!";
        race.messageT = 1.2;
      }
      return race;
    }
    if (race.state === "racing") race.time += dt;
    race.messageT = Math.max(0, race.messageT - dt);

    race.karts.forEach(function (kart) {
      var input = kart.isPlayer && playerInput ? playerInput : aiInput(race, kart, dt);
      if (input.useItem) useItem(race, kart);
      // AI spends items: turbo on straights, banana when chased.
      if (!kart.isPlayer && kart.item && race.state === "racing") {
        if (kart.item === "turbo" && kart.speed > 300 && rng(race) < dt * 0.5) useItem(race, kart);
        else if (kart.item === "shield" && rng(race) < dt * 0.4) useItem(race, kart);
        else if (kart.item === "banana" && rng(race) < dt * 0.25) useItem(race, kart);
      }
      stepKart(race, kart, input, dt);
    });

    // Kart-to-kart bumps.
    for (var i = 0; i < race.karts.length; i++) {
      for (var j = i + 1; j < race.karts.length; j++) {
        var a = race.karts[i], b = race.karts[j];
        var dx = b.x - a.x, dy = b.y - a.y;
        var d = Math.hypot(dx, dy);
        if (d > 0.01 && d < 44) {
          var push = (44 - d) / 2;
          var ux = dx / d, uy = dy / d;
          a.x -= ux * push; a.y -= uy * push;
          b.x += ux * push; b.y += uy * push;
          var avg = (a.speed + b.speed) / 2;
          a.speed = a.speed * 0.7 + avg * 0.3;
          b.speed = b.speed * 0.7 + avg * 0.3;
        }
      }
    }

    // Item boxes.
    race.boxes.forEach(function (box) {
      if (!box.active) {
        box.respawnT -= dt;
        if (box.respawnT <= 0) box.active = true;
        return;
      }
      for (var k = 0; k < race.karts.length; k++) {
        var kart = race.karts[k];
        if (!kart.item && Math.hypot(kart.x - box.x, kart.y - box.y) < 40) {
          kart.item = ITEMS[Math.floor(rng(race) * ITEMS.length)];
          box.active = false;
          box.respawnT = 6;
          if (kart.isPlayer) { race.message = "Item: " + kart.item.toUpperCase() + "  (E to use)"; race.messageT = 2; }
          break;
        }
      }
    });

    // Bananas.
    race.bananas = race.bananas.filter(function (banana) {
      banana.age += dt;
      for (var k = 0; k < race.karts.length; k++) {
        var kart = race.karts[k];
        if (banana.age < 0.8 && kart.id === banana.owner) continue;
        if (Math.hypot(kart.x - banana.x, kart.y - banana.y) < 34) {
          if (kart.shieldT > 0) {
            kart.shieldT = 0;
            if (kart.isPlayer) { race.message = "Shield blocked a banana!"; race.messageT = 2; }
          } else {
            kart.spinT = 1.15;
            if (kart.isPlayer) { race.message = "Banana! You spun out"; race.messageT = 2; }
          }
          return false;
        }
      }
      return banana.age < 45;
    });

    return race;
  }

  function formatTime(t) {
    if (!t && t !== 0) return "--:--.-";
    var m = Math.floor(t / 60);
    var s = t - m * 60;
    return m + ":" + (s < 10 ? "0" : "") + s.toFixed(1);
  }

  var api = {
    TRACK: TRACK, RACERS: RACERS, LAPS: LAPS, ITEMS: ITEMS,
    MAX_SPEED: MAX_SPEED, GRASS_SPEED: GRASS_SPEED,
    createRace: createRace, stepRace: stepRace, aiInput: aiInput,
    useItem: useItem, standings: standings, nearestSample: nearestSample,
    formatTime: formatTime, angleDiff: angleDiff
  };
  global.KartLogic = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
