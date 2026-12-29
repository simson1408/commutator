(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const LOGICAL_WIDTH = 1280;
  const LOGICAL_HEIGHT = 720;

  // Polarity types
  const POLARITY = {
    COBALT: "cobalt",
    AMBER: "amber",
  };

  const COLORS = {
    cobalt: "#38a3ff",
    cobaltGlow: "rgba(56, 163, 255, 0.45)",
    amber: "#ffad3b",
    amberGlow: "rgba(255, 173, 59, 0.45)",
    hazard: "#ff4d5a",
    hazardGlow: "rgba(255, 77, 90, 0.45)",
    text: "#e8f3ff",
    muted: "#8ea8c7",
  };

  // Game states
  const STATE = {
    TITLE: "title",
    PLAYING: "playing",
    PAUSED: "paused",
    GAMEOVER: "gameover",
  };

  let gameState = STATE.TITLE;
  let lastTime = 0;
  let elapsedTime = 0;
  let shakeTimer = 0;
  let shakeMagnitude = 0;

  // Input state (keyboard + mouse)
  const keys = new Set();
  const mouse = {
    x: LOGICAL_WIDTH * 0.65,
    y: LOGICAL_HEIGHT * 0.5,
    down: false,
    inside: false,
    fireCooldown: 0,
  };

  // Player (Cobalt Commutator craft)
  const player = {
    x: LOGICAL_WIDTH * 0.5,
    y: LOGICAL_HEIGHT * 0.55,
    vx: 0,
    vy: 0,
    radius: 22,
    angle: 0,
    polarity: POLARITY.COBALT,
    hp: 5,
    maxHp: 5,
    invuln: 0,
    pulseRing: 0,
  };

  // Progression & score
  let score = 0;
  let bestScore = Number(localStorage.getItem("cobaltCommutatorBest") || 0);
  let combo = 1;
  let comboTimer = 0;
  let wave = 1;
  let oreSpawnTimer = 0;
  let hazardSpawnTimer = 0;

  // Entities
  let bolts = [];
  let ores = [];
  let hazards = [];
  let particles = [];
  let floaters = [];

  // Background ambient elements
  const dustMotes = [];
  const ceilingCrystals = [];
  const wallBeams = [];
  const lanterns = [];

  function initMineBackground() {
    dustMotes.length = 0;
    for (let i = 0; i < 65; i++) {
      dustMotes.push({
        x: Math.random() * LOGICAL_WIDTH,
        y: Math.random() * LOGICAL_HEIGHT,
        r: 0.8 + Math.random() * 2.1,
        vx: -8 + Math.random() * 16,
        vy: -14 - Math.random() * 18,
        alpha: 0.15 + Math.random() * 0.45,
        hue: Math.random() > 0.25 ? POLARITY.COBALT : POLARITY.AMBER,
      });
    }

    ceilingCrystals.length = 0;
    const count = 18;
    for (let i = 0; i < count; i++) {
      const baseX = (i / (count - 1)) * LOGICAL_WIDTH + (Math.random() - 0.5) * 40;
      const cluster = [];
      const shards = 2 + Math.floor(Math.random() * 3);
      for (let s = 0; s < shards; s++) {
        cluster.push({
          ox: (s - (shards - 1) / 2) * 14 + (Math.random() - 0.5) * 6,
          len: 22 + Math.random() * 48,
          w: 8 + Math.random() * 10,
          tilt: (Math.random() - 0.5) * 0.5,
          bright: 0.45 + Math.random() * 0.55,
        });
      }
      ceilingCrystals.push({
        x: baseX,
        y: 12 + Math.random() * 22,
        shards: cluster,
      });
    }

    wallBeams.length = 0;
    for (let x = 140; x < LOGICAL_WIDTH; x += 250) {
      wallBeams.push({
        x,
        width: 26,
      });
      lanterns.push({
        x: x + 13,
        y: 118 + Math.random() * 26,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  function resetGame() {
    player.x = LOGICAL_WIDTH * 0.5;
    player.y = LOGICAL_HEIGHT * 0.55;
    player.vx = 0;
    player.vy = 0;
    player.polarity = POLARITY.COBALT;
    player.hp = player.maxHp;
    player.invuln = 0;
    player.pulseRing = 0;

    score = 0;
    combo = 1;
    comboTimer = 0;
    wave = 1;
    oreSpawnTimer = 0.6;
    hazardSpawnTimer = 1.8;

    bolts = [];
    ores = [];
    hazards = [];
    particles = [];
    floaters = [];

    // Seed a few initial ore crystals
    for (let i = 0; i < 4; i++) {
      spawnOre();
    }
  }

  function togglePolarity() {
    player.polarity =
      player.polarity === POLARITY.COBALT ? POLARITY.AMBER : POLARITY.COBALT;
    player.pulseRing = 1.0;
    const color = player.polarity === POLARITY.COBALT ? COLORS.cobalt : COLORS.amber;
    spawnBurst(player.x, player.y, color, 10, 120);
  }

  function firePulse() {
    if (mouse.fireCooldown > 0) return;
    mouse.fireCooldown = 0.19;

    const dx = mouse.x - player.x;
    const dy = mouse.y - player.y;
    const len = Math.hypot(dx, dy) || 1;
    const speed = 760;

    bolts.push({
      x: player.x + (dx / len) * (player.radius + 6),
      y: player.y + (dy / len) * (player.radius + 6),
      vx: (dx / len) * speed,
      vy: (dy / len) * speed,
      polarity: player.polarity,
      radius: 6,
      life: 1.25,
    });

    const color = player.polarity === POLARITY.COBALT ? COLORS.cobalt : COLORS.amber;
    spawnBurst(
      player.x + (dx / len) * (player.radius + 4),
      player.y + (dy / len) * (player.radius + 4),
      color,
      4,
      90
    );
  }

  function spawnOre() {
    const edge = Math.floor(Math.random() * 4);
    let x = 0;
    let y = 0;
    if (edge === 0) {
      x = 80 + Math.random() * (LOGICAL_WIDTH - 160);
      y = 90;
    } else if (edge === 1) {
      x = LOGICAL_WIDTH - 40;
      y = 110 + Math.random() * (LOGICAL_HEIGHT - 220);
    } else if (edge === 2) {
      x = 80 + Math.random() * (LOGICAL_WIDTH - 160);
      y = LOGICAL_HEIGHT - 95;
    } else {
      x = 40;
      y = 110 + Math.random() * (LOGICAL_HEIGHT - 220);
    }

    const angle = Math.atan2(
      LOGICAL_HEIGHT * 0.5 - y + (Math.random() - 0.5) * 260,
      LOGICAL_WIDTH * 0.5 - x + (Math.random() - 0.5) * 320
    );
    const speed = 42 + Math.random() * 52 + wave * 3;
    ores.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: 14,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 2.2,
      polarity: Math.random() < 0.55 ? POLARITY.COBALT : POLARITY.AMBER,
      life: 16,
    });
  }

  function spawnHazard() {
    const side = Math.floor(Math.random() * 3);
    let x = 0;
    let y = 0;
    if (side === 0) {
      x = 70 + Math.random() * (LOGICAL_WIDTH - 140);
      y = 65;
    } else if (side === 1) {
      x = 24;
      y = 120 + Math.random() * (LOGICAL_HEIGHT - 240);
    } else {
      x = LOGICAL_WIDTH - 24;
      y = 120 + Math.random() * (LOGICAL_HEIGHT - 240);
    }

    const targetX = player.x + (Math.random() - 0.5) * 140;
    const targetY = player.y + (Math.random() - 0.5) * 140;
    const angle = Math.atan2(targetY - y, targetX - x);
    const speed = 85 + Math.random() * 55 + wave * 10;

    hazards.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: 17 + Math.random() * 7,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 3.0,
      hp: 1 + (wave >= 4 && Math.random() < 0.3 ? 1 : 0),
    });
  }

  function spawnBurst(x, y, color, count, speed) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.85);
      particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        r: 2 + Math.random() * 3.2,
        life: 0.32 + Math.random() * 0.42,
        maxLife: 0.74,
        color,
      });
    }
  }

  function addFloater(x, y, text, color) {
    floaters.push({
      x,
      y,
      vy: -42,
      text,
      color,
      life: 0.9,
      maxLife: 0.9,
    });
  }

  function triggerShake(duration, magnitude) {
    shakeTimer = Math.max(shakeTimer, duration);
    shakeMagnitude = Math.max(shakeMagnitude, magnitude);
  }

  function toCanvasCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * LOGICAL_WIDTH,
      y: ((clientY - rect.top) / rect.height) * LOGICAL_HEIGHT,
    };
  }

  // Input listeners
  window.addEventListener("keydown", (e) => {
    const code = e.code;
    if (
      code === "ArrowUp" ||
      code === "ArrowDown" ||
      code === "ArrowLeft" ||
      code === "ArrowRight" ||
      code === "Space"
    ) {
      e.preventDefault();
    }

    keys.add(code);

    if (gameState === STATE.TITLE && (code === "Enter" || code === "Space")) {
      resetGame();
      gameState = STATE.PLAYING;
      return;
    }

    if (gameState === STATE.GAMEOVER && (code === "Enter" || code === "Space" || code === "KeyR")) {
      resetGame();
      gameState = STATE.PLAYING;
      return;
    }

    if (code === "KeyP" || code === "Escape") {
      if (gameState === STATE.PLAYING) {
        gameState = STATE.PAUSED;
      } else if (gameState === STATE.PAUSED) {
        gameState = STATE.PLAYING;
      }
      return;
    }

    if (gameState === STATE.PLAYING && (code === "Space" || code === "KeyE" || code === "ShiftLeft" || code === "ShiftRight")) {
      togglePolarity();
    }
  });

  window.addEventListener("keyup", (e) => {
    keys.delete(e.code);
  });

  canvas.addEventListener("mousemove", (e) => {
    const pos = toCanvasCoords(e.clientX, e.clientY);
    mouse.x = pos.x;
    mouse.y = pos.y;
    mouse.inside = true;
  });

  canvas.addEventListener("mouseleave", () => {
    mouse.inside = false;
    mouse.down = false;
  });

  canvas.addEventListener("mousedown", (e) => {
    const pos = toCanvasCoords(e.clientX, e.clientY);
    mouse.x = pos.x;
    mouse.y = pos.y;

    if (gameState === STATE.TITLE || gameState === STATE.GAMEOVER) {
      resetGame();
      gameState = STATE.PLAYING;
      return;
    }

    if (gameState === STATE.PAUSED) {
      gameState = STATE.PLAYING;
      return;
    }

    if (e.button === 2) {
      togglePolarity();
      return;
    }

    if (e.button === 0) {
      mouse.down = true;
      firePulse();
    }
  });

  window.addEventListener("mouseup", (e) => {
    if (e.button === 0) {
      mouse.down = false;
    }
  });

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  // Update loop
  function update(dt) {
    elapsedTime += dt;

    // Ambient dust always floats
    for (const d of dustMotes) {
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.y < -10) {
        d.y = LOGICAL_HEIGHT + 10;
        d.x = Math.random() * LOGICAL_WIDTH;
      }
      if (d.x < -10) d.x = LOGICAL_WIDTH + 10;
      if (d.x > LOGICAL_WIDTH + 10) d.x = -10;
    }

    if (shakeTimer > 0) {
      shakeTimer = Math.max(0, shakeTimer - dt);
    }

    if (gameState !== STATE.PLAYING) {
      return;
    }

    // Wave progression
    wave = 1 + Math.floor(score / 450);

    // Keyboard movement
    let ix = 0;
    let iy = 0;
    if (keys.has("KeyW") || keys.has("ArrowUp")) iy -= 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) iy += 1;
    if (keys.has("KeyA") || keys.has("ArrowLeft")) ix -= 1;
    if (keys.has("KeyD") || keys.has("ArrowRight")) ix += 1;

    if (ix !== 0 || iy !== 0) {
      const len = Math.hypot(ix, iy);
      ix /= len;
      iy /= len;
    }

    const accel = 1650;
    const damping = 0.88;
    player.vx += ix * accel * dt;
    player.vy += iy * accel * dt;
    player.vx *= Math.pow(damping, dt * 60);
    player.vy *= Math.pow(damping, dt * 60);

    player.x += player.vx * dt;
    player.y += player.vy * dt;

    // Keep inside cavern bounds
    const padX = 48;
    const padTop = 78;
    const padBottom = 86;
    if (player.x < padX) {
      player.x = padX;
      player.vx = 0;
    } else if (player.x > LOGICAL_WIDTH - padX) {
      player.x = LOGICAL_WIDTH - padX;
      player.vx = 0;
    }
    if (player.y < padTop) {
      player.y = padTop;
      player.vy = 0;
    } else if (player.y > LOGICAL_HEIGHT - padBottom) {
      player.y = LOGICAL_HEIGHT - padBottom;
      player.vy = 0;
    }

    // Aim toward mouse
    player.angle = Math.atan2(mouse.y - player.y, mouse.x - player.x);

    // Auto-fire while holding left mouse button
    if (mouse.fireCooldown > 0) {
      mouse.fireCooldown = Math.max(0, mouse.fireCooldown - dt);
    }
    if (mouse.down) {
      firePulse();
    }

    if (player.invuln > 0) player.invuln = Math.max(0, player.invuln - dt);
    if (player.pulseRing > 0) player.pulseRing = Math.max(0, player.pulseRing - dt * 2.8);

    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) {
        combo = 1;
      }
    }

    // Spawners
    oreSpawnTimer -= dt;
    if (oreSpawnTimer <= 0 && ores.length < 10) {
      spawnOre();
      oreSpawnTimer = Math.max(0.75, 1.8 - wave * 0.08);
    }

    hazardSpawnTimer -= dt;
    if (hazardSpawnTimer <= 0 && hazards.length < 4 + wave) {
      spawnHazard();
      hazardSpawnTimer = Math.max(0.65, 2.0 - wave * 0.14);
    }

    // Update bolts
    for (let i = bolts.length - 1; i >= 0; i--) {
      const b = bolts[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (
        b.life <= 0 ||
        b.x < -30 ||
        b.x > LOGICAL_WIDTH + 30 ||
        b.y < -30 ||
        b.y > LOGICAL_HEIGHT + 30
      ) {
        bolts.splice(i, 1);
      }
    }

    // Update ores + magnetic pull
    for (let i = ores.length - 1; i >= 0; i--) {
      const o = ores[i];
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.rot += o.vrot * dt;
      o.life -= dt;

      // Bounce softly inside mine walls
      if (o.x < 40 || o.x > LOGICAL_WIDTH - 40) o.vx *= -1;
      if (o.y < 76 || o.y > LOGICAL_HEIGHT - 84) o.vy *= -1;

      const dx = player.x - o.x;
      const dy = player.y - o.y;
      const dist = Math.hypot(dx, dy) || 1;

      // Matching polarity gently pulls ore toward player
      if (o.polarity === player.polarity && dist < 210) {
        const pull = (1 - dist / 210) * 520;
        o.vx += (dx / dist) * pull * dt;
        o.vy += (dy / dist) * pull * dt;
      }

      if (dist < player.radius + o.radius + 4) {
        const matched = o.polarity === player.polarity;
        const pts = (matched ? 30 : 15) * combo;
        score += pts;
        if (score > bestScore) {
          bestScore = score;
          localStorage.setItem("cobaltCommutatorBest", String(bestScore));
        }

        if (matched) {
          combo = Math.min(8, combo + 1);
          comboTimer = 4.0;
          addFloater(o.x, o.y - 10, `+${pts}`, o.polarity === POLARITY.COBALT ? COLORS.cobalt : COLORS.amber);
        } else {
          comboTimer = Math.max(comboTimer, 1.5);
          addFloater(o.x, o.y - 10, `+${pts}`, "#d4e6ff");
        }

        spawnBurst(
          o.x,
          o.y,
          o.polarity === POLARITY.COBALT ? COLORS.cobalt : COLORS.amber,
          12,
          160
        );
        ores.splice(i, 1);
        continue;
      }

      if (o.life <= 0) {
        ores.splice(i, 1);
      }
    }

    // Update hazards & collisions
    for (let i = hazards.length - 1; i >= 0; i--) {
      const h = hazards[i];
      h.x += h.vx * dt;
      h.y += h.vy * dt;
      h.rot += h.vrot * dt;

      // Check bolt hits
      let destroyed = false;
      for (let j = bolts.length - 1; j >= 0; j--) {
        const b = bolts[j];
        if (Math.hypot(b.x - h.x, b.y - h.y) < b.radius + h.radius) {
          bolts.splice(j, 1);
          h.hp -= 1;
          spawnBurst(b.x, b.y, COLORS.hazard, 6, 130);
          if (h.hp <= 0) {
            score += 20;
            if (score > bestScore) {
              bestScore = score;
              localStorage.setItem("cobaltCommutatorBest", String(bestScore));
            }
            addFloater(h.x, h.y - 12, "+20", "#ff9ea5");
            spawnBurst(h.x, h.y, COLORS.hazard, 16, 210);
            triggerShake(0.12, 5);
            hazards.splice(i, 1);
            destroyed = true;
            break;
          }
        }
      }
      if (destroyed) continue;

      // Check player collision
      if (
        player.invuln <= 0 &&
        Math.hypot(player.x - h.x, player.y - h.y) < player.radius + h.radius - 4
      ) {
        player.hp -= 1;
        player.invuln = 1.25;
        combo = 1;
        comboTimer = 0;
        triggerShake(0.28, 10);
        spawnBurst(player.x, player.y, COLORS.hazard, 22, 240);
        hazards.splice(i, 1);

        if (player.hp <= 0) {
          gameState = STATE.GAMEOVER;
        }
        continue;
      }

      if (
        h.x < -60 ||
        h.x > LOGICAL_WIDTH + 60 ||
        h.y < -60 ||
        h.y > LOGICAL_HEIGHT + 60
      ) {
        hazards.splice(i, 1);
      }
    }

    // Update particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    // Update floaters
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i];
      f.y += f.vy * dt;
      f.life -= dt;
      if (f.life <= 0) floaters.splice(i, 1);
    }
  }

  // Rendering helpers
  function drawMineBackground() {
    // Deep cavern gradient
    const bg = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
    bg.addColorStop(0, "#050b16");
    bg.addColorStop(0.5, "#091529");
    bg.addColorStop(1, "#060c17");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Distant glowing cobalt seam haze
    const haze = ctx.createRadialGradient(
      LOGICAL_WIDTH * 0.5,
      LOGICAL_HEIGHT * 0.42,
      40,
      LOGICAL_WIDTH * 0.5,
      LOGICAL_HEIGHT * 0.42,
      580
    );
    haze.addColorStop(0, "rgba(38, 128, 255, 0.14)");
    haze.addColorStop(0.55, "rgba(18, 72, 160, 0.06)");
    haze.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Distant rock ridge silhouettes
    ctx.fillStyle = "#081222";
    ctx.beginPath();
    ctx.moveTo(0, LOGICAL_HEIGHT);
    ctx.lineTo(0, 520);
    ctx.lineTo(140, 470);
    ctx.lineTo(290, 535);
    ctx.lineTo(480, 455);
    ctx.lineTo(680, 515);
    ctx.lineTo(890, 445);
    ctx.lineTo(1100, 510);
    ctx.lineTo(LOGICAL_WIDTH, 470);
    ctx.lineTo(LOGICAL_WIDTH, LOGICAL_HEIGHT);
    ctx.closePath();
    ctx.fill();

    // Industrial mine support beams
    for (const beam of wallBeams) {
      ctx.fillStyle = "#101b2c";
      ctx.fillRect(beam.x, 0, beam.width, LOGICAL_HEIGHT);
      ctx.fillStyle = "#18283f";
      ctx.fillRect(beam.x, 0, 4, LOGICAL_HEIGHT);
      ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
      ctx.fillRect(beam.x + beam.width - 5, 0, 5, LOGICAL_HEIGHT);
    }

    // Horizontal upper mine girder
    ctx.fillStyle = "#0f1a2a";
    ctx.fillRect(0, 42, LOGICAL_WIDTH, 18);
    ctx.fillStyle = "#1c2e47";
    ctx.fillRect(0, 42, LOGICAL_WIDTH, 3);

    // Hanging mine lanterns with warm flicker
    for (const l of lanterns) {
      const flicker = 0.85 + Math.sin(elapsedTime * 3.8 + l.phase) * 0.12;
      ctx.strokeStyle = "#2b3f5e";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(l.x, 60);
      ctx.lineTo(l.x, l.y - 10);
      ctx.stroke();

      const glow = ctx.createRadialGradient(l.x, l.y, 4, l.x, l.y, 95 * flicker);
      glow.addColorStop(0, "rgba(255, 190, 95, 0.28)");
      glow.addColorStop(0.5, "rgba(255, 150, 55, 0.08)");
      glow.addColorStop(1, "rgba(255, 140, 40, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(l.x, l.y, 95 * flicker, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#223146";
      ctx.fillRect(l.x - 6, l.y - 10, 12, 5);
      ctx.fillStyle = "#ffd180";
      ctx.beginPath();
      ctx.arc(l.x, l.y, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ceiling rock overhang + embedded cobalt crystal clusters
    ctx.fillStyle = "#070f1d";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(LOGICAL_WIDTH, 0);
    ctx.lineTo(LOGICAL_WIDTH, 48);
    ctx.lineTo(1080, 34);
    ctx.lineTo(860, 56);
    ctx.lineTo(640, 32);
    ctx.lineTo(410, 54);
    ctx.lineTo(180, 36);
    ctx.lineTo(0, 50);
    ctx.closePath();
    ctx.fill();

    for (const c of ceilingCrystals) {
      for (const s of c.shards) {
        ctx.save();
        ctx.translate(c.x + s.ox, c.y);
        ctx.rotate(s.tilt);
        ctx.fillStyle = `rgba(48, 158, 255, ${0.42 * s.bright})`;
        ctx.beginPath();
        ctx.moveTo(-s.w * 0.5, 0);
        ctx.lineTo(0, s.len);
        ctx.lineTo(s.w * 0.5, 0);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = `rgba(170, 224, 255, ${0.35 * s.bright})`;
        ctx.beginPath();
        ctx.moveTo(-s.w * 0.15, 0);
        ctx.lineTo(0, s.len * 0.85);
        ctx.lineTo(s.w * 0.2, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // Mine floor & subtle rail tracks
    const floorY = LOGICAL_HEIGHT - 64;
    ctx.fillStyle = "#08101d";
    ctx.fillRect(0, floorY, LOGICAL_WIDTH, 64);

    // Rail ties
    ctx.fillStyle = "#172438";
    for (let x = 20; x < LOGICAL_WIDTH; x += 48) {
      ctx.fillRect(x, floorY + 18, 22, 8);
    }
    // Rail lines
    ctx.fillStyle = "#2b4263";
    ctx.fillRect(0, floorY + 14, LOGICAL_WIDTH, 4);
    ctx.fillStyle = "#3f6291";
    ctx.fillRect(0, floorY + 26, LOGICAL_WIDTH, 3);

    // Ambient floating dust motes
    for (const d of dustMotes) {
      ctx.fillStyle =
        d.hue === POLARITY.COBALT
          ? `rgba(88, 182, 255, ${d.alpha})`
          : `rgba(255, 190, 95, ${d.alpha * 0.85})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Side vignette
    const vig = ctx.createRadialGradient(
      LOGICAL_WIDTH * 0.5,
      LOGICAL_HEIGHT * 0.5,
      360,
      LOGICAL_WIDTH * 0.5,
      LOGICAL_HEIGHT * 0.5,
      780
    );
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, "rgba(2,6,14,0.58)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  }

  function drawOre(o) {
    const color = o.polarity === POLARITY.COBALT ? COLORS.cobalt : COLORS.amber;
    const glow = o.polarity === POLARITY.COBALT ? COLORS.cobaltGlow : COLORS.amberGlow;

    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(o.rot);

    ctx.shadowColor = glow;
    ctx.shadowBlur = 16;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -o.radius);
    ctx.lineTo(o.radius * 0.78, 0);
    ctx.lineTo(0, o.radius);
    ctx.lineTo(-o.radius * 0.78, 0);
    ctx.closePath();
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(255,255,255,0.65)";
    ctx.beginPath();
    ctx.moveTo(0, -o.radius * 0.58);
    ctx.lineTo(o.radius * 0.28, 0);
    ctx.lineTo(0, o.radius * 0.22);
    ctx.lineTo(-o.radius * 0.28, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawHazard(h) {
    ctx.save();
    ctx.translate(h.x, h.y);
    ctx.rotate(h.rot);

    ctx.shadowColor = COLORS.hazardGlow;
    ctx.shadowBlur = 14;
    ctx.fillStyle = "#5c1b22";
    ctx.strokeStyle = COLORS.hazard;
    ctx.lineWidth = 2.2;

    const spikes = 7;
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const a = (i / (spikes * 2)) * Math.PI * 2;
      const r = i % 2 === 0 ? h.radius : h.radius * 0.58;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = "#ff858e";
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawPlayer() {
    const color = player.polarity === POLARITY.COBALT ? COLORS.cobalt : COLORS.amber;
    const glow = player.polarity === POLARITY.COBALT ? COLORS.cobaltGlow : COLORS.amberGlow;

    if (player.invuln > 0 && Math.floor(elapsedTime * 16) % 2 === 0) {
      return;
    }

    // Polarity switch shockwave ring
    if (player.pulseRing > 0) {
      const r = player.radius + (1 - player.pulseRing) * 75;
      ctx.strokeStyle = color;
      ctx.globalAlpha = player.pulseRing * 0.7;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(player.x, player.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Subtle magnetic field ring
    ctx.strokeStyle =
      player.polarity === POLARITY.COBALT
        ? "rgba(56, 163, 255, 0.25)"
        : "rgba(255, 173, 59, 0.25)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(player.x, player.y, player.radius + 14, 0, Math.PI * 2);
    ctx.stroke();

    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.angle);

    // Commutator chassis
    ctx.shadowColor = glow;
    ctx.shadowBlur = 20;
    ctx.fillStyle = "#16243a";
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.8;

    ctx.beginPath();
    ctx.moveTo(26, 0);
    ctx.lineTo(-14, -18);
    ctx.lineTo(-6, 0);
    ctx.lineTo(-14, 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing core
    ctx.shadowBlur = 0;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(2, 0, 6.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(3, 0, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawAimReticle() {
    if (gameState !== STATE.PLAYING || !mouse.inside) return;
    const color = player.polarity === POLARITY.COBALT ? COLORS.cobalt : COLORS.amber;
    ctx.save();
    ctx.translate(mouse.x, mouse.y);
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-16, 0);
    ctx.lineTo(-7, 0);
    ctx.moveTo(7, 0);
    ctx.lineTo(16, 0);
    ctx.moveTo(0, -16);
    ctx.lineTo(0, -7);
    ctx.moveTo(0, 7);
    ctx.lineTo(0, 16);
    ctx.stroke();
    ctx.restore();
  }

  function drawHUD() {
    // Top bar stats
    ctx.save();
    ctx.font = "600 18px 'Segoe UI', system-ui, sans-serif";
    ctx.textBaseline = "middle";

    // Hull pips
    ctx.fillStyle = COLORS.muted;
    ctx.fillText("HULL", 28, 30);
    for (let i = 0; i < player.maxHp; i++) {
      ctx.fillStyle = i < player.hp ? "#4de2a8" : "rgba(255,255,255,0.14)";
      ctx.fillRect(88 + i * 24, 21, 18, 18);
    }

    // Score & Combo
    ctx.textAlign = "center";
    ctx.fillStyle = COLORS.text;
    ctx.font = "700 22px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText(`SCORE ${score}`, LOGICAL_WIDTH * 0.5, 30);

    if (combo > 1) {
      ctx.font = "700 15px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = player.polarity === POLARITY.COBALT ? COLORS.cobalt : COLORS.amber;
      ctx.fillText(`COMBO x${combo}`, LOGICAL_WIDTH * 0.5, 52);
    }

    // Polarity & Wave
    ctx.textAlign = "right";
    ctx.font = "600 16px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = player.polarity === POLARITY.COBALT ? COLORS.cobalt : COLORS.amber;
    ctx.fillText(
      `POLARITY: ${player.polarity.toUpperCase()}`,
      LOGICAL_WIDTH - 140,
      30
    );

    ctx.fillStyle = COLORS.muted;
    ctx.fillText(`WAVE ${wave}`, LOGICAL_WIDTH - 28, 30);
    ctx.restore();
  }

  function drawOverlay(title, subtitle, hint) {
    ctx.save();
    ctx.fillStyle = "rgba(4, 9, 18, 0.72)";
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.fillStyle = COLORS.cobalt;
    ctx.shadowColor = COLORS.cobaltGlow;
    ctx.shadowBlur = 24;
    ctx.font = "800 58px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText(title, LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT * 0.38);

    ctx.shadowBlur = 0;
    ctx.fillStyle = COLORS.text;
    ctx.font = "500 22px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText(subtitle, LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT * 0.49);

    ctx.fillStyle = COLORS.amber;
    ctx.font = "700 20px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText(hint, LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT * 0.61);

    ctx.fillStyle = COLORS.muted;
    ctx.font = "500 15px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText(
      "WASD / Arrows: Move  •  Mouse Aim + Left Click: Pulse  •  Space / Right Click: Switch Polarity  •  P: Pause",
      LOGICAL_WIDTH * 0.5,
      LOGICAL_HEIGHT * 0.72
    );
    ctx.restore();
  }

  function render() {
    ctx.save();
    if (shakeTimer > 0) {
      const dx = (Math.random() - 0.5) * shakeMagnitude * 2;
      const dy = (Math.random() - 0.5) * shakeMagnitude * 2;
      ctx.translate(dx, dy);
    }

    drawMineBackground();

    for (const o of ores) drawOre(o);
    for (const h of hazards) drawHazard(h);

    for (const b of bolts) {
      const color = b.polarity === POLARITY.COBALT ? COLORS.cobalt : COLORS.amber;
      ctx.save();
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawPlayer();

    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = "center";
    ctx.font = "700 18px 'Segoe UI', system-ui, sans-serif";
    for (const f of floaters) {
      ctx.globalAlpha = Math.max(0, f.life / f.maxLife);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;

    drawAimReticle();

    if (gameState === STATE.PLAYING || gameState === STATE.PAUSED) {
      drawHUD();
    }

    if (gameState === STATE.TITLE) {
      drawOverlay(
        "COBALT COMMUTATOR",
        "Match polarity to harvest deep-mine ore and blast unstable slag.",
        "CLICK OR PRESS ENTER TO START"
      );
    } else if (gameState === STATE.PAUSED) {
      drawOverlay("PAUSED", "Take a breather in the cavern.", "CLICK OR PRESS P / ESC TO RESUME");
    } else if (gameState === STATE.GAMEOVER) {
      drawOverlay(
        "HULL BREACHED",
        `Score: ${score}   •   Best: ${bestScore}   •   Wave: ${wave}`,
        "CLICK OR PRESS ENTER TO PLAY AGAIN"
      );
    }

    ctx.restore();
  }

  function gameLoop(timestamp) {
    if (!lastTime) lastTime = timestamp;
    const dt = Math.min(0.05, (timestamp - lastTime) / 1000);
    lastTime = timestamp;

    update(dt);
    render();
    requestAnimationFrame(gameLoop);
  }

  initMineBackground();
  resetGame();
  requestAnimationFrame(gameLoop);
})();
