// Turbo Teapot Kart Club — canvas rendering, input and WebAudio sound.
// All race rules live in logic.js (KartLogic); this file only draws them.
(function () {
  "use strict";
  var L = window.KartLogic;
  var canvas = document.getElementById("game");
  var ctx = canvas.getContext("2d");
  var W = canvas.width, H = canvas.height;

  var params = new URLSearchParams(location.search);
  var shot = params.get("shot");           // grid | race | drift | finish (screenshot demos)
  var demo = !!shot || params.get("demo") === "1";

  var race = L.createRace(20261223);
  var keys = {};
  var particles = [];
  var muted = false;
  var paused = false;
  var camX = race.karts[0].x, camY = race.karts[0].y;
  var shake = 0;
  var lastBeep = 99;

  // Deterministic decorations scattered off-track.
  var decor = [];
  (function () {
    var s = 987654321;
    function rnd() { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return s / 0x7fffffff; }
    var tries = 0;
    while (decor.length < 240 && tries++ < 4000) {
      var x = -950 + rnd() * 1900, y = -900 + rnd() * 1800;
      var near = L.nearestSample(x, y, -1);
      if (Math.abs(near.lateral) < L.TRACK.halfWidth + 55) continue;
      var kind = rnd();
      decor.push({
        x: x, y: y, r: 12 + rnd() * 26,
        kind: kind < 0.62 ? "tree" : kind < 0.8 ? "flower" : kind < 0.92 ? "rock" : "tent",
        hue: rnd()
      });
    }
  })();

  // ---- Sound (WebAudio synth, no assets) -----------------------------------
  var audio = null, engineOsc = null, engineGain = null;
  function ensureAudio() {
    if (audio || muted) return;
    try {
      audio = new (window.AudioContext || window.webkitAudioContext)();
      engineOsc = audio.createOscillator();
      engineOsc.type = "sawtooth";
      engineGain = audio.createGain();
      engineGain.gain.value = 0;
      var filter = audio.createBiquadFilter();
      filter.type = "lowpass"; filter.frequency.value = 900;
      engineOsc.connect(filter); filter.connect(engineGain);
      engineGain.connect(audio.destination);
      engineOsc.start();
    } catch (e) { audio = null; }
  }
  function beep(freq, dur, type, vol) {
    if (!audio || muted) return;
    var o = audio.createOscillator(), g = audio.createGain();
    o.type = type || "square"; o.frequency.value = freq;
    g.gain.setValueAtTime(vol || 0.08, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
    o.connect(g); g.connect(audio.destination);
    o.start(); o.stop(audio.currentTime + dur);
  }
  function jingle(notes) {
    notes.forEach(function (n, i) {
      setTimeout(function () { beep(n, 0.22, "triangle", 0.12); }, i * 130);
    });
  }

  // ---- Input ----------------------------------------------------------------
  window.addEventListener("keydown", function (e) {
    keys[e.key.toLowerCase()] = true;
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].indexOf(e.key.toLowerCase()) >= 0) e.preventDefault();
    ensureAudio();
    if (e.key.toLowerCase() === "m") { muted = !muted; if (engineGain) engineGain.gain.value = 0; }
    if (e.key.toLowerCase() === "p" && race.state === "racing") paused = !paused;
    if (e.key.toLowerCase() === "r") restart();
    if (e.key === "Enter" && race.state === "finished") restart();
  });
  window.addEventListener("keyup", function (e) { keys[e.key.toLowerCase()] = false; });
  canvas.addEventListener("pointerdown", function () { ensureAudio(); keys["e"] = true; });
  window.addEventListener("pointerup", function () { keys["e"] = false; });
  document.getElementById("restartBtn").addEventListener("click", restart);
  document.getElementById("soundBtn").addEventListener("click", function () {
    muted = !muted; ensureAudio();
    this.textContent = muted ? "Sound: off (M)" : "Sound: on (M)";
  });

  function restart() {
    race = L.createRace((Math.random() * 1e9) >>> 0);
    particles = [];
    paused = false;
    lastBeep = 99;
    camX = race.karts[0].x; camY = race.karts[0].y;
  }

  function playerInput() {
    if (demo) return null; // autopilot drives in demo/screenshot mode
    return {
      steer: (keys["arrowleft"] || keys["a"] ? -1 : 0) + (keys["arrowright"] || keys["d"] ? 1 : 0),
      throttle: keys["arrowup"] || keys["w"] ? 1 : 0,
      brake: keys["arrowdown"] || keys["s"] ? 1 : 0,
      drift: !!(keys["shift"] || keys[" "]),
      useItem: !!keys["e"]
    };
  }

  // ---- Drawing helpers --------------------------------------------------------
  function worldToScreen(x, y) {
    return [W / 2 + (x - camX), H / 2 + (y - camY)];
  }

  function drawTrack() {
    var samples = L.TRACK.samples, n = samples.length;
    // Grass
    var grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, "#57b25e"); grad.addColorStop(1, "#3f9448");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    // Mow stripes in world space
    ctx.save();
    ctx.translate(W / 2 - camX, H / 2 - camY);
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    var stripe = 160;
    var x0 = Math.floor((camX - W / 2) / stripe) * stripe;
    for (var sx = x0; sx < camX + W / 2; sx += stripe * 2) {
      ctx.fillRect(sx, camY - H / 2, stripe, H);
    }
    ctx.restore();

    function strokePath(width, style, dash, offset) {
      ctx.beginPath();
      for (var i = 0; i <= n; i++) {
        var s = samples[i % n];
        var p = worldToScreen(s.x + s.nx * (offset || 0), s.y + s.ny * (offset || 0));
        if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
      }
      ctx.lineWidth = width;
      ctx.strokeStyle = style;
      ctx.lineJoin = "round"; ctx.lineCap = "round";
      ctx.setLineDash(dash || []);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    var hw = L.TRACK.halfWidth;
    strokePath(hw * 2 + 34, "#e8e3d8");                    // apron
    // Red/white kerbs: alternating segments just outside the asphalt
    for (var i = 0; i < n; i += 4) {
      var a = samples[i], b = samples[(i + 4) % n];
      ctx.strokeStyle = (i / 4) % 2 ? "#d93b3b" : "#f6f2ea";
      ctx.lineWidth = 15; ctx.lineCap = "butt";
      [-1, 1].forEach(function (side) {
        var pa = worldToScreen(a.x + a.nx * side * (hw + 7), a.y + a.ny * side * (hw + 7));
        var pb = worldToScreen(b.x + b.nx * side * (hw + 7), b.y + b.ny * side * (hw + 7));
        ctx.beginPath(); ctx.moveTo(pa[0], pa[1]); ctx.lineTo(pb[0], pb[1]); ctx.stroke();
      });
    }
    strokePath(hw * 2, "#4a4f57");                          // asphalt
    strokePath(hw * 2 - 26, "#535861");
    strokePath(5, "rgba(255,255,255,0.85)", null, hw - 9);  // edge lines
    strokePath(5, "rgba(255,255,255,0.85)", null, -hw + 9);
    strokePath(6, "rgba(255,214,90,0.75)", [26, 34]);       // centre dashes

    // Start/finish chequer line
    var s0 = samples[0];
    var rows = 3, cols = 12;
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        var lat = -hw + (c + 0.5) * (hw * 2 / cols);
        var along = (r - 1) * 13;
        var px = s0.x + s0.nx * lat + s0.tx * along;
        var py = s0.y + s0.ny * lat + s0.ty * along;
        var sp = worldToScreen(px, py);
        ctx.save();
        ctx.translate(sp[0], sp[1]);
        ctx.rotate(Math.atan2(s0.ty, s0.tx));
        ctx.fillStyle = (r + c) % 2 ? "#191b1f" : "#ffffff";
        ctx.fillRect(-7, -hw * 2 / cols / 2, 14, hw * 2 / cols);
        ctx.restore();
      }
    }
    // Start gantry banner
    var gp = worldToScreen(s0.x, s0.y);
    ctx.save();
    ctx.translate(gp[0], gp[1]);
    ctx.rotate(Math.atan2(s0.ty, s0.tx) + Math.PI / 2);
    ctx.fillStyle = "#20304a";
    ctx.fillRect(-hw - 26, -46, 14, 92);
    ctx.fillRect(hw + 12, -46, 14, 92);
    ctx.fillStyle = "#ffcf3f";
    ctx.fillRect(-hw - 26, -46, hw * 2 + 52, 30);
    ctx.fillStyle = "#20304a";
    ctx.font = "900 21px system-ui, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("TURBO TEAPOT KART CLUB", 0, -30);
    ctx.restore();
  }

  function drawDecor() {
    decor.forEach(function (d) {
      var p = worldToScreen(d.x, d.y);
      if (p[0] < -80 || p[0] > W + 80 || p[1] < -80 || p[1] > H + 80) return;
      if (d.kind === "tree") {
        ctx.fillStyle = "rgba(0,0,0,0.18)";
        ctx.beginPath(); ctx.ellipse(p[0] + 6, p[1] + 8, d.r, d.r * 0.8, 0, 0, 7); ctx.fill();
        ctx.fillStyle = d.hue < 0.5 ? "#2e7d3b" : "#35924a";
        ctx.beginPath(); ctx.arc(p[0], p[1], d.r, 0, 7); ctx.fill();
        ctx.fillStyle = d.hue < 0.5 ? "#3f9e4d" : "#48ab5c";
        ctx.beginPath(); ctx.arc(p[0] - d.r * 0.3, p[1] - d.r * 0.3, d.r * 0.62, 0, 7); ctx.fill();
        ctx.fillStyle = "#7a4a21";
        ctx.beginPath(); ctx.arc(p[0], p[1], 4, 0, 7); ctx.fill();
      } else if (d.kind === "flower") {
        var cols = ["#ff8fb3", "#ffd93f", "#ffffff", "#c39bff"];
        for (var i = 0; i < 7; i++) {
          var a = i * 2.4 + d.hue * 9;
          ctx.fillStyle = cols[i % 4];
          ctx.beginPath();
          ctx.arc(p[0] + Math.cos(a) * d.r * 0.7, p[1] + Math.sin(a) * d.r * 0.7, 4.5, 0, 7);
          ctx.fill();
        }
      } else if (d.kind === "rock") {
        ctx.fillStyle = "#9aa3ab";
        ctx.beginPath(); ctx.ellipse(p[0], p[1], d.r * 0.8, d.r * 0.55, d.hue * 3, 0, 7); ctx.fill();
        ctx.fillStyle = "#b7bfc6";
        ctx.beginPath(); ctx.ellipse(p[0] - 4, p[1] - 4, d.r * 0.45, d.r * 0.3, d.hue * 3, 0, 7); ctx.fill();
      } else {
        ctx.fillStyle = d.hue < 0.5 ? "#ff7a59" : "#4db2ff";
        ctx.beginPath();
        ctx.moveTo(p[0] - d.r, p[1] + d.r * 0.7);
        ctx.lineTo(p[0], p[1] - d.r);
        ctx.lineTo(p[0] + d.r, p[1] + d.r * 0.7);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.beginPath();
        ctx.moveTo(p[0] - d.r * 0.35, p[1] + d.r * 0.7);
        ctx.lineTo(p[0], p[1] - d.r * 0.25);
        ctx.lineTo(p[0] + d.r * 0.35, p[1] + d.r * 0.7);
        ctx.closePath(); ctx.fill();
      }
    });
  }

  function drawItemBox(box, t) {
    var p = worldToScreen(box.x, box.y);
    if (p[0] < -60 || p[0] > W + 60 || p[1] < -60 || p[1] > H + 60) return;
    var bob = Math.sin(t * 3 + box.x * 0.05) * 4;
    ctx.save();
    ctx.translate(p[0], p[1] + bob);
    ctx.rotate(Math.sin(t * 2 + box.y * 0.04) * 0.22);
    ctx.fillStyle = "rgba(0,0,0,0.2)";
    ctx.beginPath(); ctx.ellipse(3, 20 - bob, 17, 6, 0, 0, 7); ctx.fill();
    var g = ctx.createLinearGradient(-17, -17, 17, 17);
    g.addColorStop(0, "#7ee8fa"); g.addColorStop(0.55, "#4db2ff"); g.addColorStop(1, "#b18cff");
    ctx.fillStyle = g;
    roundRect(-17, -17, 34, 34, 7); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.9)"; ctx.lineWidth = 2.5;
    roundRect(-17, -17, 34, 34, 7); ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 24px system-ui, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("?", 0, 1);
    ctx.restore();
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawBanana(b) {
    var p = worldToScreen(b.x, b.y);
    ctx.save();
    ctx.translate(p[0], p[1]);
    ctx.fillStyle = "rgba(0,0,0,0.2)";
    ctx.beginPath(); ctx.ellipse(2, 5, 13, 5, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = "#ffd93f"; ctx.lineWidth = 7; ctx.lineCap = "round";
    ctx.beginPath(); ctx.arc(0, -4, 11, 0.25 * Math.PI, 0.95 * Math.PI); ctx.stroke();
    ctx.strokeStyle = "#e0a800"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, -4, 11, 0.35 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    ctx.restore();
  }

  function drawKart(kart, t) {
    var p = worldToScreen(kart.x, kart.y);
    if (p[0] < -90 || p[0] > W + 90 || p[1] < -90 || p[1] > H + 90) return;
    ctx.save();
    ctx.translate(p[0], p[1]);
    // Shadow
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath(); ctx.ellipse(4, 7, 27, 17, kart.angle, 0, 7); ctx.fill();
    ctx.rotate(kart.angle);
    // Boost flames
    if (kart.boostT > 0) {
      var fl = 26 + Math.sin(t * 40 + kart.id) * 9;
      var fg = ctx.createLinearGradient(-24, 0, -24 - fl, 0);
      fg.addColorStop(0, "#fff3b0"); fg.addColorStop(0.4, "#ffb340"); fg.addColorStop(1, "rgba(255,80,40,0)");
      ctx.fillStyle = fg;
      [-9, 9].forEach(function (oy) {
        ctx.beginPath();
        ctx.moveTo(-23, oy - 6); ctx.lineTo(-23 - fl, oy); ctx.lineTo(-23, oy + 6);
        ctx.closePath(); ctx.fill();
      });
    }
    // Wheels
    ctx.fillStyle = "#191b1f";
    [[14, -17], [14, 17], [-15, -18], [-15, 18]].forEach(function (w) {
      roundRect(w[0] - 8, w[1] - 5, 16, 10, 4); ctx.fill();
      ctx.fillStyle = "#cfd6dd";
      ctx.beginPath(); ctx.arc(w[0], w[1], 3.2, 0, 7); ctx.fill();
      ctx.fillStyle = "#191b1f";
    });
    // Body
    var bg = ctx.createLinearGradient(0, -16, 0, 16);
    bg.addColorStop(0, kart.color); bg.addColorStop(1, kart.dark);
    ctx.fillStyle = bg;
    roundRect(-24, -15, 48, 30, 12); ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.35)"; ctx.lineWidth = 2;
    roundRect(-24, -15, 48, 30, 12); ctx.stroke();
    // Nose + stripe
    ctx.fillStyle = kart.dark;
    roundRect(12, -10, 14, 20, 7); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.fillRect(-22, -3, 34, 6);
    // Spoiler
    ctx.fillStyle = kart.dark;
    roundRect(-28, -17, 8, 34, 3); ctx.fill();
    // Seat + driver helmet
    ctx.fillStyle = "#2b2f36";
    ctx.beginPath(); ctx.ellipse(-6, 0, 12, 11, 0, 0, 7); ctx.fill();
    ctx.fillStyle = kart.color;
    ctx.beginPath(); ctx.arc(-4, 0, 9.5, 0, 7); ctx.fill();
    ctx.fillStyle = "#20304a";
    ctx.beginPath(); ctx.ellipse(1, 0, 5.5, 7.5, 0, -1.25, 1.25); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath(); ctx.arc(-7, -3.5, 3, 0, 7); ctx.fill();
    // Number roundel
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.arc(16, 0, 7.5, 0, 7); ctx.fill();
    ctx.fillStyle = "#20304a";
    ctx.font = "900 11px system-ui, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(String(kart.id + 1), 16, 0.5);
    ctx.restore();

    // Shield bubble
    if (kart.shieldT > 0) {
      ctx.save();
      ctx.translate(p[0], p[1]);
      ctx.strokeStyle = "rgba(110,220,255,0.9)";
      ctx.fillStyle = "rgba(110,220,255,0.16)";
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, 36 + Math.sin(t * 6) * 2, 0, 7); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    // Name plate (rivals) / marker (player)
    ctx.save();
    ctx.textAlign = "center";
    if (kart.isPlayer) {
      ctx.fillStyle = "#ffcf3f";
      ctx.beginPath();
      ctx.moveTo(p[0] - 9, p[1] - 46); ctx.lineTo(p[0] + 9, p[1] - 46); ctx.lineTo(p[0], p[1] - 34);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.4)"; ctx.lineWidth = 1.5; ctx.stroke();
    } else {
      ctx.font = "700 13px system-ui, sans-serif";
      var w = ctx.measureText(kart.name).width + 14;
      ctx.fillStyle = "rgba(16,24,38,0.62)";
      roundRect(p[0] - w / 2, p[1] - 52, w, 19, 9); ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.textBaseline = "middle";
      ctx.fillText(kart.name, p[0], p[1] - 42);
    }
    ctx.restore();
  }

  function drawParticles(dt) {
    particles = particles.filter(function (pt) {
      pt.life -= dt;
      pt.x += pt.vx * dt; pt.y += pt.vy * dt;
      pt.vx *= 0.94; pt.vy *= 0.94;
      if (pt.life <= 0) return false;
      var p = worldToScreen(pt.x, pt.y);
      ctx.fillStyle = pt.color.replace("A", String(Math.max(0, pt.life / pt.maxLife) * 0.55));
      ctx.beginPath(); ctx.arc(p[0], p[1], pt.r * (1.6 - pt.life / pt.maxLife), 0, 7); ctx.fill();
      return true;
    });
  }

  function spawnSmoke(kart) {
    particles.push({
      x: kart.x - Math.cos(kart.angle) * 18 + (Math.random() - 0.5) * 14,
      y: kart.y - Math.sin(kart.angle) * 18 + (Math.random() - 0.5) * 14,
      vx: -Math.cos(kart.angle) * 40 + (Math.random() - 0.5) * 30,
      vy: -Math.sin(kart.angle) * 40 + (Math.random() - 0.5) * 30,
      r: 7 + Math.random() * 7, life: 0.55, maxLife: 0.55,
      color: "rgba(240,240,240,A)"
    });
  }

  // ---- HUD --------------------------------------------------------------------
  function panel(x, y, w, h) {
    ctx.fillStyle = "rgba(13,22,38,0.72)";
    roundRect(x, y, w, h, 14); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.18)"; ctx.lineWidth = 1.5;
    roundRect(x, y, w, h, 14); ctx.stroke();
  }

  function drawHUD() {
    var player = race.karts[0];
    var order = L.standings(race);
    var place = order.indexOf(player) + 1;
    if (player.finished) place = player.place;

    // Position + lap (top left)
    panel(18, 18, 196, 104);
    ctx.fillStyle = "#ffcf3f";
    ctx.font = "900 52px system-ui, sans-serif";
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.fillText("P" + place, 34, 74);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 21px system-ui, sans-serif";
    ctx.fillText("Lap " + Math.min(player.lap, race.laps) + " / " + race.laps, 118, 58);
    ctx.font = "600 16px system-ui, sans-serif";
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.fillText(L.formatTime(race.time), 118, 84);
    ctx.fillText("Best " + (player.bestLap ? L.formatTime(player.bestLap) : "--:--.-"), 34, 106);

    // Item slot (top right)
    panel(W - 150, 18, 132, 104);
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.font = "700 14px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("ITEM  [E]", W - 84, 42);
    if (player.item) {
      ctx.font = "44px system-ui, sans-serif";
      ctx.fillText(player.item === "turbo" ? "🚀" : player.item === "shield" ? "🛡️" : "🍌", W - 84, 92);
    } else {
      ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      roundRect(W - 112, 54, 56, 52, 10); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(255,255,255,0.5)";
      ctx.font = "900 26px system-ui, sans-serif";
      ctx.fillText("?", W - 84, 92);
    }

    // Speed (bottom right)
    var kmh = Math.round(Math.abs(player.speed) * 0.42);
    panel(W - 196, H - 108, 178, 90);
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 46px system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(String(kmh), W - 78, H - 44);
    ctx.font = "700 16px system-ui, sans-serif";
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    ctx.fillText("km/h", W - 34, H - 44);
    if (player.driftCharge > 0.05) {
      ctx.fillStyle = "rgba(255,255,255,0.25)";
      roundRect(W - 178, H - 34, 142, 9, 4); ctx.fill();
      ctx.fillStyle = player.driftCharge > 0.55 ? "#ffb340" : "#7ee8fa";
      roundRect(W - 178, H - 34, 142 * Math.min(1, player.driftCharge / 1.1), 9, 4); ctx.fill();
    }

    drawMinimap(order);

    // Centre message
    if (race.messageT > 0 && race.message) {
      ctx.save();
      ctx.textAlign = "center";
      ctx.font = "900 44px system-ui, sans-serif";
      ctx.lineWidth = 8; ctx.strokeStyle = "rgba(13,22,38,0.85)";
      ctx.strokeText(race.message, W / 2, 128);
      ctx.fillStyle = "#ffcf3f";
      ctx.fillText(race.message, W / 2, 128);
      ctx.restore();
    }

    if (race.state === "countdown") {
      var c = Math.ceil(race.countdownT - 0.6);
      ctx.save();
      ctx.textAlign = "center";
      ctx.font = "900 150px system-ui, sans-serif";
      ctx.lineWidth = 14; ctx.strokeStyle = "rgba(13,22,38,0.85)";
      var label = c >= 1 ? String(c) : "GO!";
      ctx.strokeText(label, W / 2, H / 2 - 40);
      ctx.fillStyle = c >= 1 ? "#ffffff" : "#7ee081";
      ctx.fillText(label, W / 2, H / 2 - 40);
      ctx.font = "800 25px system-ui, sans-serif";
      ctx.lineWidth = 6;
      ctx.strokeText("Turbo Teapot Kart Club — 3 laps, 8 karts", W / 2, H / 2 + 26);
      ctx.fillStyle = "#ffcf3f";
      ctx.fillText("Turbo Teapot Kart Club — 3 laps, 8 karts", W / 2, H / 2 + 26);
      ctx.restore();
    }

    if (paused) {
      ctx.fillStyle = "rgba(10,16,28,0.55)";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#ffffff";
      ctx.font = "900 54px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Paused — P to resume", W / 2, H / 2);
    }

    if (race.state === "finished") drawFinish(order);
  }

  function drawMinimap(order) {
    var mw = 210, mh = 210, mx = 18, my = H - mh - 18;
    panel(mx, my, mw, mh);
    var samples = L.TRACK.samples;
    var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    samples.forEach(function (s) {
      minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x);
      minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
    });
    var scale = Math.min((mw - 28) / (maxX - minX), (mh - 28) / (maxY - minY));
    function mm(x, y) {
      return [mx + mw / 2 + (x - (minX + maxX) / 2) * scale,
              my + mh / 2 + (y - (minY + maxY) / 2) * scale];
    }
    ctx.beginPath();
    samples.forEach(function (s, i) {
      var p = mm(s.x, s.y);
      if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
    });
    ctx.closePath();
    ctx.lineWidth = 9; ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.lineJoin = "round"; ctx.stroke();
    ctx.lineWidth = 4; ctx.strokeStyle = "#4a4f57"; ctx.stroke();
    order.slice().reverse().forEach(function (kart) {
      var p = mm(kart.x, kart.y);
      ctx.fillStyle = kart.color;
      ctx.strokeStyle = kart.isPlayer ? "#ffffff" : "rgba(0,0,0,0.5)";
      ctx.lineWidth = kart.isPlayer ? 2.5 : 1.2;
      ctx.beginPath(); ctx.arc(p[0], p[1], kart.isPlayer ? 6 : 4.5, 0, 7); ctx.fill(); ctx.stroke();
    });
  }

  function drawFinish(order) {
    ctx.fillStyle = "rgba(10,16,28,0.62)";
    ctx.fillRect(0, 0, W, H);
    var bw = 520, bh = 470, bx = (W - bw) / 2, by = (H - bh) / 2;
    ctx.fillStyle = "#16233a";
    roundRect(bx, by, bw, bh, 22); ctx.fill();
    ctx.strokeStyle = "#ffcf3f"; ctx.lineWidth = 3;
    roundRect(bx, by, bw, bh, 22); ctx.stroke();
    ctx.textAlign = "center";
    ctx.font = "64px system-ui, sans-serif";
    ctx.fillText(race.karts[0].place === 1 ? "🏆" : "🏁", W / 2, by + 84);
    ctx.fillStyle = "#ffcf3f";
    ctx.font = "900 38px system-ui, sans-serif";
    ctx.fillText(race.message || "Finished!", W / 2, by + 138);
    ctx.font = "700 19px system-ui, sans-serif";
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.fillText("Your time " + L.formatTime(race.karts[0].finishTime) +
      "   ·   Best lap " + (race.karts[0].bestLap ? L.formatTime(race.karts[0].bestLap) : "--"), W / 2, by + 172);
    order.forEach(function (kart, i) {
      var y = by + 216 + i * 30;
      ctx.fillStyle = kart.isPlayer ? "rgba(255,207,63,0.18)" : "transparent";
      roundRect(bx + 60, y - 21, bw - 120, 27, 8); ctx.fill();
      ctx.fillStyle = kart.color;
      ctx.beginPath(); ctx.arc(bx + 92, y - 7, 8, 0, 7); ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = (kart.isPlayer ? "900" : "700") + " 19px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText((i + 1) + ".  " + kart.name, bx + 112, y);
      ctx.textAlign = "right";
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      ctx.fillText(kart.finished ? L.formatTime(kart.finishTime) : "Lap " + Math.min(kart.lap, race.laps), bx + bw - 76, y);
      ctx.textAlign = "center";
    });
    ctx.fillStyle = "#ffcf3f";
    ctx.font = "800 20px system-ui, sans-serif";
    ctx.fillText("Press R or Enter to race again", W / 2, by + bh - 24);
  }

  // ---- Main loop ----------------------------------------------------------------
  var last = performance.now();
  var demoT = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    var t = now / 1000;

    if (!paused) {
      // Fixed-step physics for stability.
      var steps = Math.max(1, Math.round(dt / (1 / 120)));
      var prevState = race.state;
      var prevItem = race.karts[0].item;
      var prevSpin = race.karts[0].spinT;
      for (var i = 0; i < steps; i++) L.stepRace(race, playerInput(), dt / steps);
      if (prevState === "countdown" && race.state === "racing") { beep(880, 0.35, "square", 0.1); }
      if (race.state === "countdown") {
        var c = Math.ceil(race.countdownT - 0.6);
        if (c !== lastBeep && c >= 1 && c <= 3) { beep(440, 0.18, "square", 0.09); lastBeep = c; }
      }
      if (!prevItem && race.karts[0].item) beep(1175, 0.14, "triangle", 0.1);
      if (prevSpin <= 0 && race.karts[0].spinT > 0) { beep(196, 0.4, "sawtooth", 0.1); shake = 7; }
      if (prevState !== "finished" && race.state === "finished") {
        jingle(race.karts[0].place === 1 ? [523, 659, 784, 1047] : [392, 494, 587]);
      }
      race.karts.forEach(function (kart) {
        if (kart.drifting && Math.random() < 0.75) spawnSmoke(kart);
        if (kart.offTrack && kart.speed > 150 && Math.random() < 0.4) {
          particles.push({
            x: kart.x, y: kart.y, vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 60,
            r: 5 + Math.random() * 5, life: 0.45, maxLife: 0.45, color: "rgba(120,190,90,A)"
          });
        }
      });
    }

    // Camera follows the player with look-ahead.
    var player = race.karts[0];
    var lookX = player.x + Math.cos(player.angle) * Math.min(150, player.speed * 0.32);
    var lookY = player.y + Math.sin(player.angle) * Math.min(150, player.speed * 0.32);
    camX += (lookX - camX) * Math.min(1, dt * 5);
    camY += (lookY - camY) * Math.min(1, dt * 5);
    if (shake > 0) {
      camX += (Math.random() - 0.5) * shake;
      camY += (Math.random() - 0.5) * shake;
      shake = Math.max(0, shake - dt * 22);
    }

    // Engine sound follows speed.
    if (audio && engineOsc && !muted) {
      engineOsc.frequency.value = 55 + Math.abs(player.speed) * 0.42 + (player.boostT > 0 ? 60 : 0);
      engineGain.gain.value = race.state === "racing" ? 0.028 : 0.012;
    }

    ctx.clearRect(0, 0, W, H);
    drawTrack();
    drawDecor();
    race.boxes.forEach(function (box) { if (box.active) drawItemBox(box, t); });
    race.bananas.forEach(drawBanana);
    drawParticles(paused ? 0 : dt);
    race.karts.slice().sort(function (a, b) { return a.y - b.y; })
      .forEach(function (kart) { drawKart(kart, t); });
    drawHUD();

    if (demo) {
      demoT += dt;
      window.__demoReady = demoT > 0.4;
    }
  }

  // Screenshot/demo staging: pre-roll the simulation to a lively moment.
  if (shot === "race" || shot === "drift") {
    var target = shot === "drift" ? 13.5 : 16;
    for (var s = 0; s < target * 60; s++) L.stepRace(race, null, 1 / 60);
    if (shot === "drift") race.karts[0].driftCharge = 0.9;
    race.karts[0].item = race.karts[0].item || "turbo";
    camX = race.karts[0].x; camY = race.karts[0].y;
  } else if (shot === "finish") {
    var guard = 0;
    while (race.state !== "finished" && guard++ < 60 * 180) L.stepRace(race, null, 1 / 60);
    camX = race.karts[0].x; camY = race.karts[0].y;
  } else if (shot === "grid") {
    race.countdownT = 2.55; // show "2" over the starting grid
    camX = race.karts[0].x + 60; camY = race.karts[0].y + 30;
  }

  window.__kartRace = function () { return race; }; // play-test hook
  requestAnimationFrame(frame);
})();
