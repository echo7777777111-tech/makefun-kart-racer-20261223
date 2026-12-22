import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const L = require("../game/logic.js");

function runRace(seed, seconds) {
  const race = L.createRace(seed);
  const dt = 1 / 60;
  let steps = 0;
  while (race.state !== "finished" && steps < 60 * (seconds || 180)) {
    L.stepRace(race, null, dt); // null input = autopilot drives the player kart
    steps++;
  }
  return race;
}

test("track is a closed loop with sane length", () => {
  assert.ok(L.TRACK.length > 3000 && L.TRACK.length < 5000);
  assert.equal(L.TRACK.samples.length, 560);
});

test("full race finishes: 3 laps, standings, lap times recorded", () => {
  const race = runRace(42);
  assert.equal(race.state, "finished");
  const player = race.karts[0];
  assert.equal(player.finished, true);
  assert.ok(player.place >= 1 && player.place <= 8);
  assert.equal(player.lapTimes.length, 3);
  assert.ok(player.bestLap > 5 && player.bestLap < 20);
  assert.ok(race.time > 15 && race.time < 90);
  const order = L.standings(race);
  assert.equal(order.length, 8);
  assert.equal(order[0].place, 1);
});

test("grid start does not count as a lap", () => {
  const race = L.createRace(7);
  const dt = 1 / 60;
  for (let i = 0; i < 60 * 8; i++) L.stepRace(race, null, dt);
  assert.equal(race.karts[0].lap, 1);
  assert.equal(race.karts[0].lapTimes.length, 0);
});

test("items: turbo boosts, banana spins, shield blocks", () => {
  const race = L.createRace(99);
  race.state = "racing";
  const kart = race.karts[0];
  kart.item = "turbo";
  assert.equal(L.useItem(race, kart), "turbo");
  assert.ok(kart.boostT > 0);
  assert.equal(kart.item, null);

  const rival = race.karts[1];
  rival.item = "banana";
  L.useItem(race, rival);
  assert.equal(race.bananas.length, 1);
  const banana = race.bananas[0];
  banana.age = 2;
  kart.x = banana.x; kart.y = banana.y; kart.shieldT = 0; kart.spinT = 0;
  L.stepRace(race, { steer: 0, throttle: 0, brake: 0, drift: false }, 1 / 60);
  assert.ok(kart.spinT > 0, "banana should spin the player");

  const race2 = L.createRace(5);
  race2.state = "racing";
  const k2 = race2.karts[0];
  k2.item = "shield";
  L.useItem(race2, k2);
  race2.bananas.push({ x: k2.x, y: k2.y, owner: 3, age: 2 });
  L.stepRace(race2, { steer: 0, throttle: 0, brake: 0, drift: false }, 1 / 60);
  assert.equal(k2.spinT, 0, "shield should block the banana");
  assert.equal(k2.shieldT, 0, "shield is consumed");
});

test("item boxes grant items and respawn", () => {
  const race = L.createRace(11);
  race.state = "racing";
  const kart = race.karts[0];
  const box = race.boxes[0];
  kart.x = box.x; kart.y = box.y; kart.item = null;
  L.stepRace(race, { steer: 0, throttle: 0, brake: 0, drift: false }, 1 / 60);
  assert.ok(L.ITEMS.includes(kart.item));
  assert.equal(box.active, false);
});

test("grass is slower than asphalt", () => {
  const race = L.createRace(3);
  race.state = "racing";
  const kart = race.karts[0];
  // Park the kart well off-track and floor it.
  const s = L.TRACK.samples[100];
  kart.x = s.x + s.nx * (L.TRACK.halfWidth + 40);
  kart.y = s.y + s.ny * (L.TRACK.halfWidth + 40);
  kart.sample = 100;
  kart.angle = Math.atan2(s.ty, s.tx);
  kart.speed = L.MAX_SPEED;
  for (let i = 0; i < 120; i++) {
    L.stepRace(race, { steer: 0, throttle: 1, brake: 0, drift: false }, 1 / 60);
    // keep it on the grass strip for the measurement
    const near = L.nearestSample(kart.x, kart.y, kart.sample);
    if (Math.abs(near.lateral) < L.TRACK.halfWidth + 20) {
      const sm = L.TRACK.samples[near.index];
      kart.x += sm.nx * Math.sign(near.lateral || 1) * 30;
      kart.y += sm.ny * Math.sign(near.lateral || 1) * 30;
    }
  }
  assert.ok(kart.speed <= L.GRASS_SPEED + 60, `grass speed ${kart.speed}`);
});

test("drift charges a mini-turbo on release", () => {
  const race = L.createRace(21);
  race.state = "racing";
  const kart = race.karts[0];
  kart.speed = 380;
  for (let i = 0; i < 50; i++) {
    kart.speed = Math.max(kart.speed, 340);
    L.stepRace(race, { steer: 1, throttle: 1, brake: 0, drift: true }, 1 / 60);
  }
  assert.ok(kart.driftCharge > 0.55, `charge ${kart.driftCharge}`);
  L.stepRace(race, { steer: 0, throttle: 1, brake: 0, drift: false }, 1 / 60);
  assert.ok(kart.boostT > 0, "release should grant mini-turbo");
});
