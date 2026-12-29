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
    WIN: "win",
    GAMEOVER: "gameover",
  };

  // Level progression: Lvl 1 = 300s, Lvl 2 = 45s, Lvl 3 = 60s, Lvl 4 = 75s, Lvl 5 = 120s (Ultimate Reactor)
  let currentLevel = 1;
  let dcGoalSeconds = 300;
  let dcTime = 0;

  function configureLevel(level) {
    currentLevel = level;
    if (level === 5) {
      dcGoalSeconds = 120;
      commutator.sourceVoltage = 48.0;
      commutator.empInterval = 6.5;
      commutator.empCountdown = 6.5;
      commutator.syncWindowHalf = 0.22; // ultimate precision window
      commutator.rotorInertia = 1.25;   // ultra-fast rotating components
      commutator.rotorDrag = 0.45;
    } else if (level === 4) {
      dcGoalSeconds = 75;
      commutator.sourceVoltage = 42.0;
      commutator.empInterval = 7.5;
      commutator.empCountdown = 7.5;
      commutator.syncWindowHalf = 0.25; // tightest overdrive window
      commutator.rotorInertia = 1.35;   // blazing fast rotor
      commutator.rotorDrag = 0.48;
    } else if (level === 3) {
      dcGoalSeconds = 60;
      commutator.sourceVoltage = 36.0;
      commutator.empInterval = 9.0;
      commutator.empCountdown = 9.0;
      commutator.syncWindowHalf = 0.28; // tightest timing window
      commutator.rotorInertia = 1.6;    // very lively rotor
      commutator.rotorDrag = 0.55;
    } else if (level === 2) {
      dcGoalSeconds = 45;
      commutator.sourceVoltage = 32.0;
      commutator.empInterval = 10.0;
      commutator.empCountdown = 10.0;
      commutator.syncWindowHalf = 0.30; // tighter timing window
      commutator.rotorInertia = 1.9;    // snappier, faster rotor response
      commutator.rotorDrag = 0.65;
    } else {
      dcGoalSeconds = 300;
      commutator.sourceVoltage = 24.0;
      commutator.empInterval = 15.0;
      commutator.empCountdown = 15.0;
      commutator.syncWindowHalf = 0.42;
      commutator.rotorInertia = 2.6;
      commutator.rotorDrag = 0.9;
    }
    commutator.empLockTimer = 0;
    commutator.lockedSwitchId = null;
    commutator.empFlash = 0;
    commutator.empStrength = "LOW";
    commutator.empConsecutiveLeft = 0;
    commutator.empRecoveryTimer = 0;
    commutator.comboHazardTimer = 0;
    commutator.magPulseTimer = 0;
    commutator.magNextPulse = level === 3 ? 6.5 : 9.0;
    commutator.stress = 0;
    commutator.heat = 25;
    commutator.overload = false;
    commutator.shutdown = false;
    commutator.syncHits = 0;
    commutator.syncAttempts = 0;
    commutator.opTime = 0;
    commutator.stabilitySum = 0;
    commutator.stabilitySamples = 0;
    commutator.effSum = 0;
    commutator.effSamples = 0;
    commutator.empSurvived = 0;
    commutator.tremorSurvived = 0;
    commutator.rotorSpeed = 0;
    commutator.motorSpeed = 0;
    commutator.leftSwitch.on = true;
    commutator.rightSwitch.on = false;
    commutator.lastUsedSwitchId = "A";
  }

  // Two-node cobalt alloy commutator with two brush contact switches
  const commutator = {
    cx: LOGICAL_WIDTH * 0.5,
    cy: 596,
    radius: 44,
    rotorAngle: 0,
    rotorSpeed: 0,
    rotorInertia: 2.6,      // rotational inertia (kg·m² equivalent)
    rotorDrag: 0.9,         // viscous deceleration coefficient
    rotorAccelRate: 0,      // current angular acceleration (rad/s²)
    motorAngle: 0,
    motorSpeed: 0,
    sourceVoltage: 24.0,
    voltage: 24.0,
    current: 0.0,
    power: 0.0,             // electrical power P = V * I (watts)
    circuitClosed: false,
    // Switch timing & synchronization challenge
    syncHits: 0,
    syncAttempts: 0,
    syncFeedback: "",
    syncFeedbackColor: "#7dffbb",
    syncFeedbackTimer: 0,
    syncBonusTimer: 0,      // brief boost after a timed sync flip
    syncWindowHalf: 0.42,   // radians around 0°/180° considered in-sync
    // Periodic EMP interference rules (variable strength, consecutive bursts & recovery)
    lastUsedSwitchId: "A",
    empInterval: 15.0,
    empCountdown: 15.0,
    empLockTimer: 0,
    lockedSwitchId: null,
    empFlash: 0,
    empStrength: "LOW",     // "LOW" | "HIGH" | "CRITICAL"
    empConsecutiveLeft: 0,  // remaining follow-up pulses in current burst
    empRecoveryTimer: 0,    // grace recovery period after EMP burst
    // Overload, instability, stress, overheating & auto-shutdown
    stress: 0,              // 0..100 %
    heat: 25,               // 25..100 °C equivalent (%)
    overload: false,
    voltageJitter: 0,
    shutdown: false,
    // Magnetic field interference on brushes, wires, current & rotor
    magInterference: 0,     // 0..1 intensity
    magPulseTimer: 0,
    magNextPulse: 9.0,
    magCurrentJitter: 0,
    // Combined EMP + magnetic tremor overlapping hazard state
    comboHazardTimer: 0,
    // Generator thermal, load, cooling & efficiency telemetry
    coolingActive: false,
    electricalLoad: 0,      // 0..100 %
    efficiency: 96,         // 40..98 %
    powerOutput: 0,         // effective output watts
    // Performance scoring metrics
    opTime: 0,
    stabilitySum: 0,
    stabilitySamples: 0,
    effSum: 0,
    effSamples: 0,
    empSurvived: 0,
    tremorSurvived: 0,
    leftSwitch: {
      id: "A",
      keyLabel: "A",
      x: LOGICAL_WIDTH * 0.5 - 150,
      y: 596,
      w: 112,
      h: 58,
      on: true,
      armProgress: 1, // 1 = engaged/ON, 0 = disengaged/OFF
    },
    rightSwitch: {
      id: "B",
      keyLabel: "D",
      x: LOGICAL_WIDTH * 0.5 + 150,
      y: 596,
      w: 112,
      h: 58,
      on: false,
      armProgress: 0,
    },
  };

  function flipSwitch(sw) {
    // Prevent engaging switches during automatic thermal/overload shutdown
    if (commutator.shutdown) {
      addFloater(sw.x, sw.y - 36, "SHUTDOWN — COOLING", "#ff707a");
      spawnBurst(sw.x, sw.y, "#ff4d5a", 6, 80);
      return;
    }

    // Ignore flips on the EMP-locked switch; allow using the other switch
    if (commutator.lockedSwitchId === sw.id && commutator.empLockTimer > 0) {
      addFloater(sw.x, sw.y - 36, "EMP LOCKED!", "#b892ff");
      spawnBurst(sw.x, sw.y, "#9d6bff", 6, 80);
      return;
    }

    sw.on = !sw.on;
    commutator.lastUsedSwitchId = sw.id;
    const sparkX = sw.id === "A" ? commutator.cx - commutator.radius : commutator.cx + commutator.radius;
    const sparkColor = sw.on ? COLORS.cobalt : "#ff6b6b";
    spawnBurst(sparkX, commutator.cy, sparkColor, 10, 110);

    // Evaluate switch timing accuracy against rotor position (aligned at 0 or PI)
    const norm = ((commutator.rotorAngle % Math.PI) + Math.PI) % Math.PI;
    const distFromSync = Math.min(norm, Math.PI - norm);
    const inSync = distFromSync <= commutator.syncWindowHalf;

    commutator.syncAttempts += 1;
    if (commutator.rotorSpeed < 0.25) {
      // Starting/stopped rotor counts as a clean manual start
      commutator.syncHits += 1;
      commutator.syncFeedback = "START OK";
      commutator.syncFeedbackColor = "#7dffbb";
      commutator.syncFeedbackTimer = 1.0;
    } else if (inSync) {
      commutator.syncHits += 1;
      commutator.syncBonusTimer = 2.0;
      const isPerfect = distFromSync <= commutator.syncWindowHalf * 0.45;
      commutator.syncFeedback = isPerfect ? "SYNC PERFECT! +25" : "GOOD SYNC +10";
      commutator.syncFeedbackColor = isPerfect ? "#4dff9e" : "#7dc8ff";
      commutator.syncFeedbackTimer = 1.25;
      // Recovery through successful timed switching
      commutator.stress = Math.max(0, commutator.stress - (isPerfect ? 14 : 7));
      commutator.heat = Math.max(25, commutator.heat - (isPerfect ? 8 : 4));
      score += isPerfect ? 25 : 10;
      addFloater(sparkX, commutator.cy - 28, isPerfect ? "SYNC!" : "OK", commutator.syncFeedbackColor);
      spawnBurst(commutator.cx, commutator.cy, commutator.syncFeedbackColor, 14, 150);
    } else {
      commutator.syncFeedback = "MIS-TIMED!";
      commutator.syncFeedbackColor = "#ff6b78";
      commutator.syncFeedbackTimer = 1.25;
      commutator.rotorSpeed *= 0.72; // slight desync drag
      commutator.stress = Math.min(100, commutator.stress + 12);
      commutator.heat = Math.min(100, commutator.heat + 7);
      triggerShake(0.14, 5);
      addFloater(sparkX, commutator.cy - 28, "DESYNC", "#ff6b78");
      spawnBurst(commutator.cx, commutator.cy, "#ff4d5a", 12, 160);
    }

    // Sync player polarity when only one switch is active
    if (commutator.leftSwitch.on && !commutator.rightSwitch.on) {
      player.polarity = POLARITY.COBALT;
    } else if (!commutator.leftSwitch.on && commutator.rightSwitch.on) {
      player.polarity = POLARITY.AMBER;
    }
  }

  function hitTestSwitch(sw, px, py) {
    return (
      px >= sw.x - sw.w * 0.5 &&
      px <= sw.x + sw.w * 0.5 &&
      py >= sw.y - sw.h * 0.5 &&
      py <= sw.y + sw.h * 0.5
    );
  }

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
  const sideCrystals = [];
  const wallBeams = [];
  const lanterns = [];
  const cables = [];
  const warningLights = [];
  const steamPuffs = [];
  const magneticDeposits = [];

  function initMineBackground() {
    dustMotes.length = 0;
    for (let i = 0; i < 72; i++) {
      dustMotes.push({
        x: Math.random() * LOGICAL_WIDTH,
        y: Math.random() * LOGICAL_HEIGHT,
        r: 0.8 + Math.random() * 2.2,
        vx: -8 + Math.random() * 16,
        vy: -14 - Math.random() * 18,
        alpha: 0.15 + Math.random() * 0.45,
        hue: Math.random() > 0.22 ? POLARITY.COBALT : POLARITY.AMBER,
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
          phase: Math.random() * Math.PI * 2,
        });
      }
      ceilingCrystals.push({
        x: baseX,
        y: 12 + Math.random() * 22,
        shards: cluster,
      });
    }

    // Side-wall & lower-edge glowing cobalt ore veins
    sideCrystals.length = 0;
    const wallSpots = [
      { x: 26, y: 240, dir: 1 },
      { x: 22, y: 390, dir: 1 },
      { x: 1254, y: 210, dir: -1 },
      { x: 1256, y: 375, dir: -1 },
      { x: 1252, y: 505, dir: -1 },
      { x: 430, y: 632, dir: 0 },
      { x: 870, y: 632, dir: 0 },
    ];
    for (const spot of wallSpots) {
      const shards = [];
      const n = 3 + Math.floor(Math.random() * 2);
      for (let s = 0; s < n; s++) {
        shards.push({
          ox: (s - (n - 1) / 2) * 11,
          oy: (s - (n - 1) / 2) * 6 * (spot.dir !== 0 ? 1 : 0),
          len: 22 + Math.random() * 26,
          w: 9 + Math.random() * 6,
          angle:
            spot.dir === 1
              ? -0.25 + Math.random() * 0.5
              : spot.dir === -1
                ? Math.PI - 0.25 + Math.random() * 0.5
                : -Math.PI * 0.5 + (Math.random() - 0.5) * 0.65,
          phase: Math.random() * Math.PI * 2,
        });
      }
      sideCrystals.push({ x: spot.x, y: spot.y, shards });
    }

    wallBeams.length = 0;
    lanterns.length = 0;
    for (let x = 140; x < LOGICAL_WIDTH; x += 250) {
      wallBeams.push({
        x,
        width: 26,
      });
      lanterns.push({
        x: x + 13,
        y: 118 + Math.random() * 22,
        phase: Math.random() * Math.PI * 2,
      });
    }

    // Sagging electrical cables connecting beams & generator
    cables.length = 0;
    cables.push(
      { x1: 153, y1: 92, x2: 403, y2: 108, sag: 58, phase: 0.2, speed: 0.55 },
      { x1: 403, y1: 86, x2: 653, y2: 98, sag: 74, phase: 1.7, speed: 0.42 },
      { x1: 653, y1: 92, x2: 903, y2: 88, sag: 62, phase: 3.1, speed: 0.6 },
      { x1: 903, y1: 98, x2: 1153, y2: 110, sag: 68, phase: 4.5, speed: 0.48 },
      { x1: 162, y1: 545, x2: 403, y2: 175, sag: 40, phase: 2.2, speed: 0.75 },
      { x1: 1080, y1: 552, x2: 1153, y2: 190, sag: 34, phase: 0.9, speed: 0.68 }
    );

    // Blinking industrial warning lights on support beams & generator
    warningLights.length = 0;
    warningLights.push(
      { x: 153, y: 186, color: "#ff5a36", phase: 0.0 },
      { x: 653, y: 146, color: "#ffaa2b", phase: 1.6 },
      { x: 1153, y: 186, color: "#ff5a36", phase: 3.1 },
      { x: 176, y: 500, color: "#ffaa2b", phase: 0.8 },
      { x: 1104, y: 520, color: "#ff5a36", phase: 2.4 }
    );

    steamPuffs.length = 0;
    for (let i = 0; i < 16; i++) {
      steamPuffs.push({
        x: 112 + Math.random() * 14,
        y: 492 - Math.random() * 90,
        r: 7 + Math.random() * 14,
        vy: -22 - Math.random() * 18,
        vx: 8 + Math.random() * 10,
        alpha: Math.random() * 0.25,
      });
    }

    // Multiple glowing magnetic ore deposits with overlapping fields & orbiting flux particles
    magneticDeposits.length = 0;
    const depositSpecs = [
      { x: 230, y: 250, vx: 58, vy: 32, radius: 22, fieldRadius: 132, polarity: POLARITY.COBALT },
      { x: 1030, y: 280, vx: -54, vy: 36, radius: 24, fieldRadius: 140, polarity: POLARITY.AMBER },
      { x: 640, y: 205, vx: 44, vy: -30, radius: 20, fieldRadius: 122, polarity: POLARITY.COBALT },
      { x: 420, y: 380, vx: 48, vy: -34, radius: 19, fieldRadius: 118, polarity: POLARITY.AMBER },
      { x: 860, y: 390, vx: -46, vy: -28, radius: 21, fieldRadius: 126, polarity: POLARITY.COBALT },
    ];
    for (const spec of depositSpecs) {
      const orbiters = [];
      for (let i = 0; i < 10; i++) {
        orbiters.push({
          angle: (i / 10) * Math.PI * 2,
          dist: 36 + Math.random() * (spec.fieldRadius - 44),
          speed: (0.7 + Math.random() * 0.9) * (spec.polarity === POLARITY.COBALT ? 1 : -1),
          size: 1.6 + Math.random() * 1.8,
        });
      }
      magneticDeposits.push({
        ...spec,
        phase: Math.random() * Math.PI * 2,
        warning: false,
        tremorRing: 0,
        orbiters,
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
    dcTime = 0;
    oreSpawnTimer = 0.6;
    hazardSpawnTimer = 1.8;
    configureLevel(currentLevel);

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
      currentLevel = 1;
      resetGame();
      gameState = STATE.PLAYING;
      return;
    }

    if ((gameState === STATE.TITLE || gameState === STATE.GAMEOVER || gameState === STATE.WIN) && code === "Digit5") {
      currentLevel = 5;
      resetGame();
      gameState = STATE.PLAYING;
      return;
    }

    if ((gameState === STATE.TITLE || gameState === STATE.GAMEOVER || gameState === STATE.WIN) && code === "Digit4") {
      currentLevel = 4;
      resetGame();
      gameState = STATE.PLAYING;
      return;
    }

    if ((gameState === STATE.TITLE || gameState === STATE.GAMEOVER || gameState === STATE.WIN) && code === "Digit3") {
      currentLevel = 3;
      resetGame();
      gameState = STATE.PLAYING;
      return;
    }

    if ((gameState === STATE.TITLE || gameState === STATE.GAMEOVER || gameState === STATE.WIN) && code === "Digit2") {
      currentLevel = 2;
      resetGame();
      gameState = STATE.PLAYING;
      return;
    }

    if ((gameState === STATE.TITLE || gameState === STATE.GAMEOVER || gameState === STATE.WIN) && code === "Digit1") {
      currentLevel = 1;
      resetGame();
      gameState = STATE.PLAYING;
      return;
    }

    if (gameState === STATE.GAMEOVER && (code === "Enter" || code === "Space" || code === "KeyR")) {
      resetGame();
      gameState = STATE.PLAYING;
      return;
    }

    if (gameState === STATE.WIN && (code === "Enter" || code === "Space" || code === "KeyR")) {
      if (code !== "KeyR" && currentLevel < 5) {
        currentLevel += 1;
      }
      resetGame();
      gameState = STATE.PLAYING;
      return;
    }

    if (code === "KeyR" && (gameState === STATE.PLAYING || gameState === STATE.PAUSED)) {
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
      return;
    }

    if (code === "KeyA" && !e.repeat) {
      flipSwitch(commutator.leftSwitch);
    } else if (code === "KeyD" && !e.repeat) {
      flipSwitch(commutator.rightSwitch);
    } else if (code === "KeyC" && !e.repeat) {
      commutator.coolingActive = !commutator.coolingActive;
      addFloater(
        130,
        510,
        commutator.coolingActive ? "COOLING ON [C]" : "COOLING OFF [C]",
        commutator.coolingActive ? "#68e0ff" : "#9aa8bd"
      );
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

    // Allow clicking brush contact switches directly
    if (e.button === 0) {
      if (hitTestSwitch(commutator.leftSwitch, pos.x, pos.y)) {
        flipSwitch(commutator.leftSwitch);
        return;
      }
      if (hitTestSwitch(commutator.rightSwitch, pos.x, pos.y)) {
        flipSwitch(commutator.rightSwitch);
        return;
      }
    }

    if (gameState === STATE.TITLE || gameState === STATE.GAMEOVER || gameState === STATE.WIN) {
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

    // Rising steam from generator exhaust stack
    for (const s of steamPuffs) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.r += 9 * dt;
      s.alpha -= 0.08 * dt;
      if (s.alpha <= 0 || s.y < 330) {
        s.x = 112 + (Math.random() - 0.5) * 8;
        s.y = 496;
        s.r = 6 + Math.random() * 6;
        s.vx = 6 + Math.random() * 14;
        s.vy = -24 - Math.random() * 18;
        s.alpha = 0.22 + Math.random() * 0.12;
      }
    }

    // Smooth movement (faster with level & progression), wall bounce, tremors & orbiting flux particles
    const oreSpeedMult =
      (currentLevel === 3 ? 1.45 : currentLevel === 2 ? 1.22 : 1.0) +
      (dcGoalSeconds > 0 ? (dcTime / dcGoalSeconds) * 0.35 : 0);
    for (let i = 0; i < magneticDeposits.length; i++) {
      const dep = magneticDeposits[i];
      dep.x += dep.vx * oreSpeedMult * dt;
      dep.y += dep.vy * oreSpeedMult * dt;

      // Keep deposits smoothly drifting within cavern area above the commutator deck
      const minX = 96;
      const maxX = LOGICAL_WIDTH - 96;
      const minY = 128;
      const maxY = 470;
      if (dep.x < minX) {
        dep.x = minX;
        dep.vx = Math.abs(dep.vx);
      } else if (dep.x > maxX) {
        dep.x = maxX;
        dep.vx = -Math.abs(dep.vx);
      }
      if (dep.y < minY) {
        dep.y = minY;
        dep.vy = Math.abs(dep.vy);
      } else if (dep.y > maxY) {
        dep.y = maxY;
        dep.vy = -Math.abs(dep.vy);
      }

      // Occasional subtle direction change so deposits weave dynamically
      if (Math.random() < dt * 0.22) {
        const ang = Math.atan2(dep.vy, dep.vx) + (Math.random() - 0.5) * 0.9;
        const spd = Math.hypot(dep.vx, dep.vy);
        dep.vx = Math.cos(ang) * spd;
        dep.vy = Math.sin(ang) * spd;
      }

      if (dep.tremorRing > 0) dep.tremorRing = Math.max(0, dep.tremorRing - dt * 1.5);
      dep.warning =
        Math.hypot(dep.x - player.x, dep.y - player.y) < dep.fieldRadius + 24;

      for (const p of dep.orbiters) {
        p.angle += p.speed * dt;
      }

      // Deposit-to-deposit collision detection + magnetic tremor
      for (let j = i + 1; j < magneticDeposits.length; j++) {
        const other = magneticDeposits[j];
        const dx = other.x - dep.x;
        const dy = other.y - dep.y;
        const dist = Math.hypot(dx, dy) || 1;
        const minDist = dep.radius + other.radius + 14;
        if (dist < minDist) {
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = (minDist - dist) * 0.5;
          dep.x -= nx * overlap;
          dep.y -= ny * overlap;
          other.x += nx * overlap;
          other.y += ny * overlap;

          // Swap velocity along collision normal
          const tx = dep.vx;
          const ty = dep.vy;
          dep.vx = other.vx;
          dep.vy = other.vy;
          other.vx = tx;
          other.vy = ty;

          dep.tremorRing = 1.0;
          other.tremorRing = 1.0;
          triggerShake(0.24, 7.2); // stronger magnetic tremor
          spawnBurst((dep.x + other.x) * 0.5, (dep.y + other.y) * 0.5, "#7dc8ff", 14, 150);

          // Combine moving magnetic tremor with EMP / interference rules (fair pacing)
          if (gameState === STATE.PLAYING && !commutator.shutdown) {
            commutator.tremorSurvived += 1;
          }
          commutator.magPulseTimer = Math.max(commutator.magPulseTimer, 2.2);
          if (commutator.empLockTimer > 0) {
            commutator.comboHazardTimer = 3.0;
            commutator.stress = Math.min(92, commutator.stress + 6); // capped below instant shutdown
          } else if (commutator.empCountdown > 3.5) {
            commutator.empCountdown = Math.max(3.5, commutator.empCountdown - 2.0);
          }
        }
      }
    }

    if (shakeTimer > 0) {
      shakeTimer = Math.max(0, shakeTimer - dt);
    }

    // Animate commutator brush arms, circuit state, and rotor/motor speed
    const ls = commutator.leftSwitch;
    const rs = commutator.rightSwitch;
    ls.armProgress += ((ls.on ? 1 : 0) - ls.armProgress) * Math.min(1, dt * 14);
    rs.armProgress += ((rs.on ? 1 : 0) - rs.armProgress) * Math.min(1, dt * 14);

    if (commutator.syncFeedbackTimer > 0) {
      commutator.syncFeedbackTimer = Math.max(0, commutator.syncFeedbackTimer - dt);
    }
    if (commutator.syncBonusTimer > 0) {
      commutator.syncBonusTimer = Math.max(0, commutator.syncBonusTimer - dt);
    }

    // Periodic EMP pulse: variable strength, longer locks, consecutive events & recovery
    // Always locks the most recently used switch
    if (commutator.empFlash > 0) {
      commutator.empFlash = Math.max(0, commutator.empFlash - dt * 2.2);
    }
    if (gameState === STATE.PLAYING) {
      if (commutator.empRecoveryTimer > 0) {
        commutator.empRecoveryTimer = Math.max(0, commutator.empRecoveryTimer - dt);
        // Slightly faster stress relief during EMP recovery period
        commutator.stress = Math.max(0, commutator.stress - 2.5 * dt);
      } else if (commutator.empLockTimer > 0) {
        commutator.empLockTimer = Math.max(0, commutator.empLockTimer - dt);
        if (commutator.empLockTimer <= 0) {
          commutator.lockedSwitchId = null;
          if (!commutator.shutdown) commutator.empSurvived += 1;

          if (commutator.empConsecutiveLeft > 0) {
            // Trigger short consecutive follow-up EMP pulse
            commutator.empConsecutiveLeft -= 1;
            commutator.empCountdown = 1.8;
          } else {
            // Enter recovery period before next variable EMP interval
            commutator.empRecoveryTimer = 3.5;
            const prog = dcGoalSeconds > 0 ? Math.min(1, dcTime / dcGoalSeconds) : 0;
            const minEmp = currentLevel === 3 ? 6.0 : currentLevel === 2 ? 7.5 : 10.5;
            const jitter = (Math.random() - 0.5) * 2.2;
            commutator.empCountdown = Math.max(minEmp, commutator.empInterval - prog * 3.2 + jitter);
          }
        }
      } else {
        commutator.empCountdown -= dt;
        if (commutator.empCountdown <= 0) {
          // Pick EMP strength based on level & randomness
          const roll = Math.random();
          if (currentLevel === 3 && roll > 0.55) {
            commutator.empStrength = "CRITICAL";
            commutator.empLockTimer = 7.2;
            commutator.empFlash = 1.0;
            triggerShake(0.3, 8.5);
            commutator.stress = Math.min(92, commutator.stress + 8);
          } else if (roll > 0.42 || currentLevel >= 2) {
            commutator.empStrength = "HIGH";
            commutator.empLockTimer = 5.8;
            commutator.empFlash = 0.85;
            triggerShake(0.24, 6.5);
            commutator.stress = Math.min(92, commutator.stress + 4);
          } else {
            commutator.empStrength = "LOW";
            commutator.empLockTimer = 4.2;
            commutator.empFlash = 0.65;
            triggerShake(0.18, 4.5);
          }

          // Chance of consecutive EMP burst (never exceeds 1 extra follow-up)
          if (commutator.empConsecutiveLeft === 0 && currentLevel >= 2 && Math.random() < 0.35) {
            commutator.empConsecutiveLeft = 1;
          }

          // Lock the most recently used switch
          commutator.lockedSwitchId = commutator.lastUsedSwitchId || "A";
          const lockedSw = commutator.lockedSwitchId === "A" ? ls : rs;
          spawnBurst(lockedSw.x, lockedSw.y, "#a478ff", 18, 180);
          addFloater(
            lockedSw.x,
            lockedSw.y - 38,
            `${commutator.empStrength} EMP: BRUSH ${lockedSw.id}`,
            "#c5a3ff"
          );
        }
      }
    }

    // Closed circuit requires BOTH brush contact switches ON (and not in shutdown)
    commutator.circuitClosed = ls.on && rs.on && !commutator.shutdown;

    if (gameState === STATE.PLAYING) {
      if (commutator.circuitClosed) {
        // Sustained closed-circuit load builds stress & heat (ramps up in Levels 3 & 4)
        const lvlRamp = currentLevel >= 3 ? 1 + (dcTime / dcGoalSeconds) * 0.6 : 1;
        const baseStress = currentLevel === 4 ? 6.6 : currentLevel === 3 ? 5.8 : currentLevel === 2 ? 5.2 : 2.8;
        const baseHeat = currentLevel === 4 ? 5.1 : currentLevel === 3 ? 4.5 : currentLevel === 2 ? 4.0 : 2.1;
        const stressRate = baseStress * lvlRamp;
        const heatRate = baseHeat * lvlRamp;
        commutator.stress = Math.min(100, commutator.stress + stressRate * dt);
        const coolingDrop = commutator.coolingActive ? 6.2 : 0;
        commutator.heat = Math.max(25, Math.min(100, commutator.heat + (heatRate - coolingDrop) * dt));
        commutator.overload = commutator.stress >= 72 || commutator.heat >= 78;

        // Occasional electrical sparks when stressed or overheating
        if (commutator.overload && Math.random() < dt * 8) {
          spawnBurst(
            commutator.cx + (Math.random() - 0.5) * 90,
            commutator.cy + (Math.random() - 0.5) * 30,
            "#ffae42",
            4,
            130
          );
        }
        if (commutator.heat >= 75 && Math.random() < dt * 6) {
          spawnBurst(130 + (Math.random() - 0.5) * 40, 550, "#ff6b4a", 3, 100);
        }

        // Automatic safety shutdown on critical stress or overheat
        if (commutator.stress >= 100 || commutator.heat >= 100) {
          commutator.shutdown = true;
          ls.on = false;
          rs.on = false;
          commutator.circuitClosed = false;
          commutator.overload = false;
          triggerShake(0.32, 9);
          spawnBurst(commutator.cx, commutator.cy, "#ff4d5a", 24, 220);
          spawnBurst(130, 570, "#ff7847", 18, 180);
          addFloater(commutator.cx, commutator.cy - 44, "AUTO SHUTDOWN!", "#ff6b78");
        }
      } else {
        // Recovery / cooling when circuit is open
        const coolRate = (commutator.shutdown ? 14 : 9.5) + (commutator.coolingActive ? 6.5 : 0);
        commutator.stress = Math.max(0, commutator.stress - coolRate * dt);
        commutator.heat = Math.max(25, commutator.heat - (coolRate * 0.85) * dt);
        commutator.overload = false;
        if (commutator.shutdown && commutator.stress <= 30 && commutator.heat <= 48) {
          commutator.shutdown = false;
          addFloater(commutator.cx, commutator.cy - 44, "SYSTEM RECOVERED", "#4dff9e");
        }
      }
    }

    // Voltage instability increases with circuit stress
    const instabilityAmp = commutator.circuitClosed
      ? (commutator.stress / 100) * 3.8 + (commutator.overload ? 2.4 : 0)
      : 0;
    commutator.voltageJitter =
      instabilityAmp > 0 ? Math.sin(elapsedTime * 27) * instabilityAmp : 0;

    // Magnetic field interference (from periodic surge OR player entering a deposit field)
    let nearDeposit = 0;
    for (const dep of magneticDeposits) {
      const dist = Math.hypot(dep.x - player.x, dep.y - player.y);
      if (dist < dep.fieldRadius) {
        nearDeposit = Math.max(nearDeposit, 1 - dist / dep.fieldRadius);
      }
    }
    if (gameState === STATE.PLAYING) {
      if (commutator.magPulseTimer > 0) {
        commutator.magPulseTimer = Math.max(0, commutator.magPulseTimer - dt);
        if (commutator.magPulseTimer <= 0) {
          commutator.magNextPulse = currentLevel === 2 ? 9.5 : 13.5;
          addFloater(commutator.cx, commutator.cy - 44, "MAG FIELD CLEARED", "#7dc8ff");
        }
      } else {
        commutator.magNextPulse -= dt;
        if (commutator.magNextPulse <= 0) {
          commutator.magPulseTimer = 4.0;
          addFloater(commutator.cx, commutator.cy - 44, "MAGNETIC INTERFERENCE!", "#66d9ff");
        }
      }
    }
    const targetMag = Math.max(nearDeposit * 0.85, commutator.magPulseTimer > 0 ? 1.0 : 0);
    commutator.magInterference += (targetMag - commutator.magInterference) * Math.min(1, dt * 4.0);
    if (commutator.magInterference < 0.02) commutator.magInterference = 0;

    // Temporary current instability while magnetic interference is active
    commutator.magCurrentJitter =
      commutator.circuitClosed && commutator.magInterference > 0
        ? Math.sin(elapsedTime * 22) * 1.45 * commutator.magInterference
        : 0;

    const syncBoost = commutator.syncBonusTimer > 0 ? 1.15 : 1.0;
    const overloadSurge = commutator.overload ? 1.22 : 1.0;
    const targetVoltage = commutator.circuitClosed
      ? Math.max(0, commutator.sourceVoltage * syncBoost + commutator.voltageJitter)
      : 0.0;
    const targetCurrent = commutator.circuitClosed
      ? Math.max(0.5, 4.8 * syncBoost * overloadSurge + commutator.magCurrentJitter)
      : 0.0;
    commutator.voltage += (targetVoltage - commutator.voltage) * Math.min(1, dt * 10);
    commutator.current += (targetCurrent - commutator.current) * Math.min(1, dt * 10);
    if (!commutator.circuitClosed && commutator.current < 0.05) commutator.current = 0;
    if (!commutator.circuitClosed && commutator.voltage < 0.05) commutator.voltage = 0;

    // Generator load, efficiency & effective power output affecting rotor performance
    const baseLoad = commutator.circuitClosed
      ? 62 + commutator.stress * 0.3 + (commutator.coolingActive ? 12 : 0)
      : commutator.coolingActive ? 14 : 0;
    commutator.electricalLoad = Math.min(100, baseLoad);
    const heatPenalty = Math.max(0, (commutator.heat - 45) * 0.58);
    const magPenalty = commutator.magInterference * 14;
    commutator.efficiency = Math.max(40, Math.min(98, 98 - heatPenalty - magPenalty));

    // Spin rotor & motor using effective power output (P * efficiency), acceleration, deceleration & inertia
    commutator.power = commutator.voltage * commutator.current;
    commutator.powerOutput = commutator.power * (commutator.efficiency / 100);
    const magDrag = commutator.magInterference * 1.45; // temporary magnetic braking/ripple
    const driveTorque = commutator.powerOutput * 0.095; // torque scaled by generator efficiency
    const dragTorque =
      commutator.rotorSpeed * (commutator.rotorDrag + magDrag * 0.35) +
      (commutator.rotorSpeed > 0 ? 0.35 : 0); // viscous + static bearing friction
    commutator.rotorAccelRate = (driveTorque - dragTorque) / commutator.rotorInertia;
    commutator.rotorSpeed += commutator.rotorAccelRate * dt;
    if (commutator.rotorSpeed < 0.01 && !commutator.circuitClosed) {
      commutator.rotorSpeed = 0;
      commutator.rotorAccelRate = 0;
    }

    // Motor rotor follows commutator speed with slight inertia lag
    const motorTarget = commutator.rotorSpeed * 1.25;
    commutator.motorSpeed += (motorTarget - commutator.motorSpeed) * Math.min(1, dt * 2.2);
    if (!commutator.circuitClosed && commutator.motorSpeed < 0.01) {
      commutator.motorSpeed = 0;
    }

    commutator.rotorAngle += commutator.rotorSpeed * dt;
    commutator.motorAngle += commutator.motorSpeed * dt;

    // Level win progress: accumulate DC time & performance metrics while playing
    if (gameState === STATE.PLAYING) {
      commutator.opTime += dt;
      if (commutator.circuitClosed) {
        dcTime += dt;
        const instantStability = Math.max(
          0,
          100 - Math.abs(commutator.magCurrentJitter) * 18 - Math.abs(commutator.voltageJitter) * 6
        );
        commutator.stabilitySum += instantStability;
        commutator.stabilitySamples += 1;
        commutator.effSum += commutator.efficiency;
        commutator.effSamples += 1;

        if (dcTime >= dcGoalSeconds) {
          dcTime = dcGoalSeconds;
          gameState = STATE.WIN;
        }
      }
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

    // Subtle magnetic influence from ore deposits on player craft
    for (const dep of magneticDeposits) {
      const dx = dep.x - player.x;
      const dy = dep.y - player.y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist < dep.fieldRadius && dist > dep.radius + 8) {
        const strength = (1 - dist / dep.fieldRadius) * 210;
        const dir = dep.polarity === player.polarity ? 1 : -1; // attract same, gently repel opposite
        player.vx += (dx / dist) * strength * dir * dt;
        player.vy += (dy / dist) * strength * dir * dt;
      } else if (dist <= dep.radius + player.radius) {
        // Player-deposit collision bounce + magnetic tremor
        const nx = dx / dist;
        const ny = dy / dist;
        player.vx -= nx * 240;
        player.vy -= ny * 240;
        dep.tremorRing = 1.0;
        triggerShake(0.18, 5.5);
        spawnBurst(
          (dep.x + player.x) * 0.5,
          (dep.y + player.y) * 0.5,
          dep.polarity === POLARITY.COBALT ? COLORS.cobalt : COLORS.amber,
          10,
          130
        );
      }
    }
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
    if (hazardSpawnTimer <= 0 && hazards.length < 4 + wave + currentLevel) {
      spawnHazard();
      // Advanced hazard pattern: paired flanking spawn at higher difficulty / progression
      const prog = dcGoalSeconds > 0 ? dcTime / dcGoalSeconds : 0;
      if (currentLevel >= 2 && prog > 0.35 && Math.random() < 0.45) {
        spawnHazard();
      }
      hazardSpawnTimer = Math.max(0.55, 2.0 - wave * 0.14 - currentLevel * 0.12 - prog * 0.25);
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

    // Distant glowing cobalt seam haze (pulsing)
    const seamPulse = 0.88 + Math.sin(elapsedTime * 1.4) * 0.12;
    const haze = ctx.createRadialGradient(
      LOGICAL_WIDTH * 0.5,
      LOGICAL_HEIGHT * 0.42,
      40,
      LOGICAL_WIDTH * 0.5,
      LOGICAL_HEIGHT * 0.42,
      580
    );
    haze.addColorStop(0, `rgba(38, 128, 255, ${0.16 * seamPulse})`);
    haze.addColorStop(0.55, `rgba(18, 72, 160, ${0.07 * seamPulse})`);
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
      // Cross-brace bolts
      ctx.fillStyle = "#263d5c";
      for (let by = 90; by < LOGICAL_HEIGHT - 80; by += 80) {
        ctx.fillRect(beam.x + 6, by, 4, 4);
        ctx.fillRect(beam.x + beam.width - 10, by, 4, 4);
      }
    }

    // Horizontal upper mine girder
    ctx.fillStyle = "#0f1a2a";
    ctx.fillRect(0, 42, LOGICAL_WIDTH, 18);
    ctx.fillStyle = "#1c2e47";
    ctx.fillRect(0, 42, LOGICAL_WIDTH, 3);

    // Electrical cables (sagging catenary curves + animated power pulses)
    for (const c of cables) {
      const mx = (c.x1 + c.x2) * 0.5;
      const my = Math.max(c.y1, c.y2) + c.sag;

      // Cable shadow/sheath
      ctx.strokeStyle = "#060b12";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(c.x1, c.y1 + 2);
      ctx.quadraticCurveTo(mx, my + 2, c.x2, c.y2 + 2);
      ctx.stroke();

      ctx.strokeStyle = "#24364f";
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(c.x1, c.y1);
      ctx.quadraticCurveTo(mx, my, c.x2, c.y2);
      ctx.stroke();

      // Traveling electric pulse along cable
      const t = (elapsedTime * c.speed + c.phase) % 1;
      const inv = 1 - t;
      const px = inv * inv * c.x1 + 2 * inv * t * mx + t * t * c.x2;
      const py = inv * inv * c.y1 + 2 * inv * t * my + t * t * c.y2;

      const pulseGlow = ctx.createRadialGradient(px, py, 1, px, py, 18);
      pulseGlow.addColorStop(0, "rgba(120, 212, 255, 0.85)");
      pulseGlow.addColorStop(0.45, "rgba(56, 163, 255, 0.25)");
      pulseGlow.addColorStop(1, "rgba(56, 163, 255, 0)");
      ctx.fillStyle = pulseGlow;
      ctx.beginPath();
      ctx.arc(px, py, 18, 0, Math.PI * 2);
      ctx.fill();
    }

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

    // Blinking warning beacon lights
    for (const w of warningLights) {
      const blink = 0.5 + 0.5 * Math.sin(elapsedTime * 4.5 + w.phase);
      const radius = 16 + blink * 34;
      const wg = ctx.createRadialGradient(w.x, w.y, 2, w.x, w.y, radius);
      const rgb = w.color === "#ff5a36" ? "255, 90, 54" : "255, 170, 43";
      wg.addColorStop(0, `rgba(${rgb}, ${0.72 * blink})`);
      wg.addColorStop(0.5, `rgba(${rgb}, ${0.18 * blink})`);
      wg.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.arc(w.x, w.y, radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#1f2e42";
      ctx.fillRect(w.x - 6, w.y - 5, 12, 10);
      ctx.fillStyle = blink > 0.45 ? w.color : "#3b2323";
      ctx.beginPath();
      ctx.arc(w.x, w.y, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Generator machinery (left lower deck) + exhaust steam
    for (const s of steamPuffs) {
      ctx.fillStyle = `rgba(175, 205, 235, ${Math.max(0, s.alpha)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    drawGeneratorMachinery();

    // Ceiling rock overhang + embedded glowing cobalt crystal clusters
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
        const pulse = 0.8 + Math.sin(elapsedTime * 2.2 + s.phase) * 0.2;
        ctx.save();
        ctx.translate(c.x + s.ox, c.y);
        ctx.rotate(s.tilt);
        ctx.fillStyle = `rgba(48, 158, 255, ${0.46 * s.bright * pulse})`;
        ctx.beginPath();
        ctx.moveTo(-s.w * 0.5, 0);
        ctx.lineTo(0, s.len);
        ctx.lineTo(s.w * 0.5, 0);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = `rgba(175, 228, 255, ${0.4 * s.bright * pulse})`;
        ctx.beginPath();
        ctx.moveTo(-s.w * 0.15, 0);
        ctx.lineTo(0, s.len * 0.85);
        ctx.lineTo(s.w * 0.2, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // Side & floor glowing cobalt ore veins
    for (const vein of sideCrystals) {
      for (const s of vein.shards) {
        const pulse = 0.78 + Math.sin(elapsedTime * 2.5 + s.phase) * 0.22;
        ctx.save();
        ctx.translate(vein.x + s.ox, vein.y + s.oy);
        ctx.rotate(s.angle);
        ctx.shadowColor = "rgba(56, 163, 255, 0.55)";
        ctx.shadowBlur = 12 * pulse;
        ctx.fillStyle = `rgba(46, 162, 255, ${0.65 * pulse})`;
        ctx.beginPath();
        ctx.moveTo(0, -s.w * 0.45);
        ctx.lineTo(s.len, 0);
        ctx.lineTo(0, s.w * 0.45);
        ctx.closePath();
        ctx.fill();

        ctx.shadowBlur = 0;
        ctx.fillStyle = `rgba(205, 238, 255, ${0.55 * pulse})`;
        ctx.beginPath();
        ctx.moveTo(0, -s.w * 0.16);
        ctx.lineTo(s.len * 0.75, 0);
        ctx.lineTo(0, s.w * 0.16);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // Metal grated platform floor with hazard striping & rail tracks
    drawMetalPlatform();

    // Interactive two-node cobalt alloy commutator & brush switches
    drawCommutatorAssembly();

    // Final cobalt reactor chamber centerpiece (rear focal dome)
    drawReactorChamber();

    // Glowing magnetic ore deposits with influence areas & field indicators
    drawMagneticDeposits();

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

  function drawGeneratorMachinery() {
    ctx.save();
    // Left generator turbine unit
    const gx = 72;
    const gy = 540;

    // Exhaust pipe
    ctx.fillStyle = "#1a283b";
    ctx.fillRect(gx + 34, gy - 44, 18, 48);
    ctx.fillStyle = "#2b405c";
    ctx.fillRect(gx + 30, gy - 48, 26, 6);

    // Main housing
    ctx.fillStyle = "#142032";
    ctx.strokeStyle = "#2a415e";
    ctx.lineWidth = 2;
    ctx.fillRect(gx, gy, 118, 116);
    ctx.strokeRect(gx, gy, 118, 116);

    // Top bevel
    ctx.fillStyle = "#22344d";
    ctx.fillRect(gx, gy, 118, 10);

    // Glowing cobalt reactor window (shifts amber/red when generator overheats)
    const corePulse = 0.78 + Math.sin(elapsedTime * 3.2) * 0.22;
    const overheat = commutator.heat >= 75;
    ctx.fillStyle = overheat
      ? `rgba(255, 84, 56, ${0.42 * corePulse})`
      : `rgba(56, 163, 255, ${0.32 * corePulse})`;
    ctx.fillRect(gx + 18, gy + 24, 42, 46);
    ctx.fillStyle = overheat
      ? `rgba(255, 164, 92, ${0.78 * corePulse})`
      : `rgba(120, 212, 255, ${0.65 * corePulse})`;
    ctx.fillRect(gx + 26, gy + 32, 26, 30);

    // Compact generator heat bar above housing
    const hRatio = Math.min(1, (commutator.heat - 25) / 75);
    ctx.fillStyle = "#0a121f";
    ctx.fillRect(gx, gy - 12, 118, 7);
    ctx.fillStyle = overheat ? "#ff5252" : commutator.heat >= 55 ? "#ffaa2b" : "#38a3ff";
    ctx.fillRect(gx + 1, gy - 11, 116 * Math.max(0.03, hRatio), 5);

    // Generator telemetry readout (Temp, Out, Load, Cooling [C], Efficiency)
    ctx.textAlign = "left";
    ctx.font = "700 10px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = overheat ? "#ff858e" : "#9ec8f0";
    ctx.fillText(`TEMP: ${Math.round(commutator.heat)}°C   EFF: ${Math.round(commutator.efficiency)}%`, gx, gy - 22);
    ctx.fillStyle = "#79a3cc";
    ctx.fillText(
      `OUT: ${Math.round(commutator.powerOutput)}W  LOAD: ${Math.round(commutator.electricalLoad)}%`,
      gx,
      gy - 34
    );
    ctx.fillStyle = commutator.coolingActive ? "#68e0ff" : "#6b809c";
    ctx.fillText(
      `COOLING [C]: ${commutator.coolingActive ? "ON" : "OFF"}`,
      gx,
      gy - 46
    );

    // Spinning flywheel/coil on right side of generator
    const fx = gx + 88;
    const fy = gy + 48;
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(elapsedTime * 2.4);
    ctx.strokeStyle = "#3f5f8a";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 18, Math.sin(a) * 18);
      ctx.stroke();
    }
    ctx.restore();

    // Right secondary transformer box
    const tx = 1076;
    const ty = 556;
    ctx.fillStyle = "#121e2f";
    ctx.strokeStyle = "#2a415e";
    ctx.fillRect(tx, ty, 84, 100);
    ctx.strokeRect(tx, ty, 84, 100);
    ctx.fillStyle = "#23354f";
    ctx.fillRect(tx, ty, 84, 9);
    // Indicator bars
    for (let i = 0; i < 3; i++) {
      const on = Math.sin(elapsedTime * 3.5 + i * 1.1) > -0.2;
      ctx.fillStyle = on ? "#38a3ff" : "#1c2d42";
      ctx.fillRect(tx + 14 + i * 20, ty + 24, 12, 26);
    }
    // Cooling vents
    ctx.fillStyle = "#0a111c";
    for (let vy = ty + 62; vy < ty + 90; vy += 7) {
      ctx.fillRect(tx + 12, vy, 60, 4);
    }
    ctx.restore();
  }

  function drawMetalPlatform() {
    const floorY = LOGICAL_HEIGHT - 64;

    // Under-platform support deck
    ctx.fillStyle = "#070e1a";
    ctx.fillRect(0, floorY, LOGICAL_WIDTH, 64);

    // Metallic girder top strip
    ctx.fillStyle = "#18263b";
    ctx.fillRect(0, floorY, LOGICAL_WIDTH, 14);
    ctx.fillStyle = "#2e4666";
    ctx.fillRect(0, floorY, LOGICAL_WIDTH, 2);

    // Diagonal hazard striping on left & right platform edges
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, floorY + 2, 230, 8);
    ctx.rect(LOGICAL_WIDTH - 230, floorY + 2, 230, 8);
    ctx.clip();
    ctx.fillStyle = "#c98b1e";
    for (let x = -20; x < LOGICAL_WIDTH + 20; x += 22) {
      ctx.beginPath();
      ctx.moveTo(x, floorY + 10);
      ctx.lineTo(x + 10, floorY + 2);
      ctx.lineTo(x + 18, floorY + 2);
      ctx.lineTo(x + 8, floorY + 10);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Rivets along platform edge
    ctx.fillStyle = "#415e82";
    for (let x = 246; x < LOGICAL_WIDTH - 240; x += 36) {
      ctx.beginPath();
      ctx.arc(x, floorY + 7, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Rail ties
    ctx.fillStyle = "#172438";
    for (let x = 20; x < LOGICAL_WIDTH; x += 48) {
      ctx.fillRect(x, floorY + 22, 22, 8);
    }
    // Rail lines
    ctx.fillStyle = "#2b4263";
    ctx.fillRect(0, floorY + 18, LOGICAL_WIDTH, 4);
    ctx.fillStyle = "#3f6291";
    ctx.fillRect(0, floorY + 30, LOGICAL_WIDTH, 3);
  }

  function drawCommutatorAssembly() {
    const { cx, cy, radius, leftSwitch: ls, rightSwitch: rs } = commutator;

    ctx.save();

    // Pedestal base connecting commutator to metal platform
    ctx.fillStyle = "#101b2c";
    ctx.strokeStyle = "#2b4263";
    ctx.lineWidth = 2;
    ctx.fillRect(cx - 216, cy - 36, 432, 74);
    ctx.strokeRect(cx - 216, cy - 36, 432, 74);

    // Subtle brushed top highlight
    ctx.fillStyle = "#1c2d45";
    ctx.fillRect(cx - 215, cy - 35, 430, 5);

    // Connecting conductor rails from switches to commutator ring
    const drawConductor = (x1, x2, active, color) => {
      ctx.strokeStyle = active ? color : "#203047";
      ctx.lineWidth = active ? 5 : 4;
      if (active) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 12;
      }
      ctx.beginPath();
      ctx.moveTo(x1, cy);
      ctx.lineTo(x2, cy);
      ctx.stroke();
      ctx.shadowBlur = 0;
    };
    drawConductor(ls.x + ls.w * 0.5, cx - radius - 10, ls.on, COLORS.cobalt);
    drawConductor(rs.x - rs.w * 0.5, cx + radius + 10, rs.on, COLORS.amber);

    // Central two-node cobalt alloy commutator ring
    ctx.save();
    ctx.translate(cx, cy);

    // Outer casing
    ctx.fillStyle = "#0b1320";
    ctx.strokeStyle = "#2e4666";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, radius + 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Rotating four-node cobalt alloy commutator segments (N1..N4)
    ctx.save();
    ctx.rotate(commutator.rotorAngle);

    const nodes = [
      { id: "N1", start: Math.PI * 0.56, end: Math.PI * 0.94, active: ls.on, color: "#4fb2ff", dim: "#324966" },
      { id: "N2", start: Math.PI * 1.06, end: Math.PI * 1.44, active: ls.on && rs.on, color: "#68e0ff", dim: "#2e4459" },
      { id: "N3", start: -Math.PI * 0.44, end: -Math.PI * 0.06, active: rs.on, color: "#ffbc59", dim: "#4b5568" },
      { id: "N4", start: Math.PI * 0.06, end: Math.PI * 0.44, active: ls.on && rs.on, color: "#4dff9e", dim: "#2c4b42" },
    ];

    for (const node of nodes) {
      // Node feeder pathway to center hub
      const midA = (node.start + node.end) * 0.5;
      const fx = Math.cos(midA) * (radius - 12);
      const fy = Math.sin(midA) * (radius - 12);
      ctx.strokeStyle = node.active ? node.color : "#223247";
      ctx.lineWidth = node.active ? 2.4 : 1.6;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(fx, fy);
      ctx.stroke();

      // Current flow indicator pulse on active feeder pathway
      if (node.active) {
        const pt = (elapsedTime * 2.2) % 1;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(fx * pt, fy * pt, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Curved alloy commutator segment (flickers cyan across multiple nodes under mag interference)
      const magHit =
        commutator.magInterference > 0.25 &&
        Math.sin(elapsedTime * 28 + node.start * 3) > 0.1;
      ctx.strokeStyle = magHit ? "#8ce8ff" : node.active ? node.color : node.dim;
      ctx.lineWidth = magHit ? 15 : 13;
      if (node.active || magHit) {
        ctx.shadowColor = magHit ? "#66dcff" : node.color;
        ctx.shadowBlur = magHit ? 18 : 14;
      } else {
        ctx.shadowBlur = 0;
      }
      ctx.beginPath();
      ctx.arc(0, 0, radius - 6, node.start, node.end);
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Disconnected node warning dot
      if (!node.active) {
        const bx = Math.cos(midA) * (radius + 2);
        const by = Math.sin(midA) * (radius + 2);
        ctx.fillStyle = Math.sin(elapsedTime * 10) > 0 ? "#ff6b78" : "#6b2b33";
        ctx.beginPath();
        ctx.arc(bx, by, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Rotor position index marker (bright white needle on aligned poles)
    const normAng = ((commutator.rotorAngle % Math.PI) + Math.PI) % Math.PI;
    const inSyncNow = Math.min(normAng, Math.PI - normAng) <= commutator.syncWindowHalf;
    ctx.fillStyle = inSyncNow ? "#4dff9e" : "#ffffff";
    ctx.beginPath();
    ctx.arc(radius - 6, 0, 4.2, 0, Math.PI * 2);
    ctx.arc(-(radius - 6), 0, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Disconnected node count indicator below commutator ring
    const disconnectedCount =
      (ls.on ? 0 : 1) + (rs.on ? 0 : 1) + (ls.on && rs.on ? 0 : 2);
    if (disconnectedCount > 0) {
      ctx.textAlign = "center";
      ctx.font = "700 10px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = "#ff858e";
      ctx.fillText(`${disconnectedCount}/4 NODES OPEN`, 0, radius + 24);
    }

    // Fixed sync alignment target markers at 0° and 180°
    ctx.strokeStyle = inSyncNow ? "#4dff9e" : "rgba(255, 214, 102, 0.7)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(radius + 12, -10);
    ctx.lineTo(radius + 12, 10);
    ctx.moveTo(-(radius + 12), -10);
    ctx.lineTo(-(radius + 12), 10);
    ctx.stroke();

    // Additional flanking satellite commutator arrays in Levels 4 & 5
    if (currentLevel >= 4) {
      const drawSat = (sx, sy, active, color) => {
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(commutator.rotorAngle * 1.45 * (sx < cx ? 1 : -1));
        ctx.strokeStyle = active ? color : "#2f435c";
        ctx.lineWidth = 6;
        ctx.setLineDash([12, 8]);
        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = active ? color : "#22344d";
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };
      drawSat(cx - 266, cy - 4, ls.on, COLORS.cobalt);
      drawSat(cx + 266, cy - 4, rs.on, COLORS.amber);
    }

    // Center axle hub
    const bothOn = ls.on && rs.on;
    ctx.fillStyle = bothOn ? "#d8f0ff" : "#22344d";
    ctx.strokeStyle = bothOn ? COLORS.cobalt : "#415e82";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();

    // Brush contact arms (jitter slightly under magnetic field interference)
    const drawBrushArm = (side, sw, color) => {
      const magJitter =
        commutator.magInterference > 0
          ? Math.sin(elapsedTime * 42 + (side === "left" ? 0 : 1.7)) * 4.5 * commutator.magInterference
          : 0;
      const tipX =
        side === "left"
          ? cx - radius - 18 + sw.armProgress * 18 - Math.abs(magJitter) * 0.4
          : cx + radius + 18 - sw.armProgress * 18 + Math.abs(magJitter) * 0.4;
      const baseX = side === "left" ? cx - radius - 34 : cx + radius + 34;

      ctx.strokeStyle = commutator.magInterference > 0.25 ? "#6ccfff" : "#5c7596";
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(baseX, cy);
      ctx.lineTo(tipX, cy + magJitter * 0.35);
      ctx.stroke();

      // Carbon brush tip
      ctx.fillStyle = sw.on ? color : "#3a4a60";
      if (sw.on) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 12;
      }
      ctx.fillRect(tipX - 5, cy - 8 + magJitter * 0.35, 10, 16);
      ctx.shadowBlur = 0;

      // Contact spark flicker when ON
      if (sw.on && Math.sin(elapsedTime * 36 + (side === "left" ? 0 : 2)) > 0.25) {
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(
          side === "left" ? tipX + 5 : tipX - 5,
          cy + (Math.random() - 0.5) * 6,
          2.6,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    };

    drawBrushArm("left", ls, COLORS.cobalt);
    drawBrushArm("right", rs, COLORS.amber);

    // Clickable Brush Contact Switch housings with clear ON / OFF state
    const drawSwitchBox = (sw, activeColor) => {
      const x = sw.x - sw.w * 0.5;
      const y = sw.y - sw.h * 0.5;
      const hovered = mouse.inside && hitTestSwitch(sw, mouse.x, mouse.y);

      ctx.fillStyle = sw.on ? "rgba(22, 46, 72, 0.96)" : "rgba(18, 22, 32, 0.96)";
      ctx.strokeStyle = sw.on ? activeColor : hovered ? "#7b93b3" : "#3a4e6b";
      ctx.lineWidth = sw.on ? 2.6 : 2;
      ctx.fillRect(x, y, sw.w, sw.h);
      ctx.strokeRect(x, y, sw.w, sw.h);

      // Status LED dot
      ctx.fillStyle = sw.on ? "#4dff9e" : "#ff4f5e";
      if (sw.on) {
        ctx.shadowColor = "#4dff9e";
        ctx.shadowBlur = 10;
      }
      ctx.beginPath();
      ctx.arc(x + 18, y + 19, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Clear ON / OFF label (or LOCKED during EMP)
      const isLocked = commutator.lockedSwitchId === sw.id && commutator.empLockTimer > 0;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.font = "800 18px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = isLocked ? "#d3b8ff" : sw.on ? "#e8fff3" : "#9aa8bd";
      ctx.fillText(isLocked ? "LOCKED" : sw.on ? "ON" : "OFF", x + 32, y + 19);

      // Brush ID & key hint (or remaining lock countdown)
      ctx.font = "600 12px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = isLocked ? "#b68cff" : sw.on ? activeColor : "#6e829e";
      ctx.fillText(
        isLocked
          ? `EMP: ${commutator.empLockTimer.toFixed(1)}s`
          : `BRUSH ${sw.id}  [${sw.keyLabel}]`,
        x + 12,
        y + 43
      );

      // Electrical interference overlay on locked switch
      if (isLocked) {
        ctx.strokeStyle = "rgba(180, 128, 255, 0.85)";
        ctx.lineWidth = 2;
        ctx.strokeRect(x - 2, y - 2, sw.w + 4, sw.h + 4);
        ctx.fillStyle = "rgba(160, 102, 255, 0.16)";
        ctx.fillRect(x, y, sw.w, sw.h);
        // Flickering static arc lines
        ctx.strokeStyle = "#e0ccff";
        ctx.lineWidth = 1.4;
        for (let i = 0; i < 2; i++) {
          const sy = y + 8 + ((elapsedTime * 90 + i * 27) % (sw.h - 14));
          ctx.beginPath();
          ctx.moveTo(x + 4, sy);
          ctx.lineTo(x + sw.w * 0.4, sy + (Math.random() - 0.5) * 8);
          ctx.lineTo(x + sw.w - 4, sy + (Math.random() - 0.5) * 4);
          ctx.stroke();
        }
      }
    };

    drawSwitchBox(ls, COLORS.cobalt);
    drawSwitchBox(rs, COLORS.amber);

    // Power source (left of pedestal) & rotating motor (right of pedestal)
    const srcX = 282;
    const srcY = cy;
    const motX = 998;
    const motY = cy;

    const drawAnimatedWire = (points, active, color, speed = 1.6) => {
      ctx.strokeStyle = active ? color : "#22344d";
      ctx.lineWidth = active ? 4 : 3;
      if (active) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 10;
      }
      ctx.beginPath();
      points.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
      ctx.stroke();
      ctx.shadowBlur = 0;

      if (active) {
        ctx.save();
        ctx.strokeStyle = commutator.magInterference > 0.3 ? "#8ce6ff" : "#e6f7ff";
        ctx.lineWidth = commutator.magInterference > 0.3 ? 2.8 : 2.2;
        ctx.setLineDash(commutator.magInterference > 0.3 ? [5, 10] : [8, 16]);
        ctx.lineDashOffset =
          -elapsedTime * 72 * speed * (1 + commutator.magInterference * 0.6);
        ctx.beginPath();
        points.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
        ctx.stroke();
        ctx.restore();
      }
    };

    const closed = commutator.circuitClosed;
    // Power Source -> Switch A (energized whenever source is connected)
    drawAnimatedWire(
      [
        [srcX + 46, srcY - 10],
        [ls.x - ls.w * 0.5, cy],
      ],
      ls.on,
      COLORS.cobalt
    );
    // Switch B -> Motor (energized only when circuit is closed)
    drawAnimatedWire(
      [
        [rs.x + rs.w * 0.5, cy],
        [motX - 46, motY - 10],
      ],
      closed,
      COLORS.amber
    );
    // Return ground wire: Motor -> Power Source (bottom rail)
    drawAnimatedWire(
      [
        [motX - 46, motY + 20],
        [motX - 46, cy + 54],
        [srcX + 46, cy + 54],
        [srcX + 46, srcY + 20],
      ],
      closed,
      "#4dff9e",
      1.3
    );

    // Power Source box
    ctx.fillStyle = "#111c2d";
    ctx.strokeStyle = COLORS.cobalt;
    ctx.lineWidth = 2.2;
    ctx.fillRect(srcX - 46, srcY - 38, 92, 76);
    ctx.strokeRect(srcX - 46, srcY - 38, 92, 76);
    ctx.fillStyle = "#1c314f";
    ctx.fillRect(srcX - 46, srcY - 38, 92, 14);
    ctx.fillStyle = "#a8d8ff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "700 10px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText("POWER SOURCE", srcX, srcY - 31);
    ctx.fillStyle = COLORS.cobalt;
    ctx.font = "800 17px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText("24.0 V", srcX, srcY + 2);
    ctx.fillStyle = "#79a3cc";
    ctx.font = "600 11px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText("DC CELL", srcX, srcY + 23);

    // Rotating Motor housing
    ctx.fillStyle = "#111c2d";
    ctx.strokeStyle = closed ? "#4dff9e" : "#3a4e6b";
    ctx.lineWidth = closed ? 2.4 : 2;
    ctx.fillRect(motX - 46, motY - 38, 92, 76);
    ctx.strokeRect(motX - 46, motY - 38, 92, 76);
    ctx.fillStyle = "#1c2d45";
    ctx.fillRect(motX - 46, motY - 38, 92, 14);
    ctx.fillStyle = closed ? "#a8ffd1" : "#8ea8c7";
    ctx.font = "700 10px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText("MOTOR", motX, motY - 31);

    // Motor spinning rotor
    ctx.save();
    ctx.translate(motX, motY + 8);
    ctx.rotate(commutator.motorAngle);
    ctx.strokeStyle = closed ? "#4dff9e" : "#4b5e78";
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 20, Math.sin(a) * 20);
      ctx.stroke();
    }
    ctx.fillStyle = closed ? "#e8fff3" : "#2e4159";
    ctx.beginPath();
    ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Live Voltage, Current, Power & Rotor Speed readout above the commutator
    const meterY = cy - 66;
    const rpm = Math.round((commutator.rotorSpeed * 60) / (Math.PI * 2));
    ctx.fillStyle = "rgba(10, 19, 32, 0.9)";
    ctx.strokeStyle = closed ? "rgba(77, 255, 158, 0.7)" : "rgba(255, 90, 95, 0.6)";
    ctx.lineWidth = 1.6;
    ctx.fillRect(cx - 210, meterY - 14, 420, 28);
    ctx.strokeRect(cx - 210, meterY - 14, 420, 28);

    ctx.textAlign = "center";
    ctx.font = "700 13px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = closed ? "#7dffbb" : "#ff8b94";
    const acc =
      commutator.syncAttempts > 0
        ? Math.round((commutator.syncHits / commutator.syncAttempts) * 100)
        : 100;
    ctx.fillText(
      `V: ${commutator.voltage.toFixed(1)}V  |  I: ${commutator.current.toFixed(1)}A  |  P: ${commutator.power.toFixed(0)}W  |  ${rpm} RPM  |  SYNC: ${acc}%`,
      cx,
      meterY
    );

    // Floating switch timing feedback banner
    if (commutator.syncFeedbackTimer > 0 && commutator.syncFeedback) {
      ctx.font = "800 14px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = commutator.syncFeedbackColor;
      ctx.globalAlpha = Math.min(1, commutator.syncFeedbackTimer * 1.4);
      ctx.fillText(commutator.syncFeedback, cx, meterY - 26);
      ctx.globalAlpha = 1;
    }

    // EMP / Overload / Shutdown / Combined Hazard status strip
    if (gameState === STATE.PLAYING) {
      if (commutator.comboHazardTimer > 0) {
        commutator.comboHazardTimer = Math.max(0, commutator.comboHazardTimer - 0.016);
      }
      ctx.font = "700 11px 'Segoe UI', system-ui, sans-serif";
      if (commutator.shutdown) {
        ctx.fillStyle = "#ff6b78";
        ctx.fillText(
          `AUTO SHUTDOWN — COOLING  |  STRESS: ${Math.round(commutator.stress)}%  |  TEMP: ${Math.round(commutator.heat)}°C`,
          cx,
          meterY + 24
        );
      } else if (commutator.comboHazardTimer > 0) {
        ctx.fillStyle = "#ff7de0";
        ctx.fillText(
          `DUAL HAZARD: EMP + MAG TREMOR!  LOCKED: ${commutator.lockedSwitchId} (${commutator.empLockTimer.toFixed(1)}s) — USE OTHER SWITCH`,
          cx,
          meterY + 24
        );
      } else if (commutator.overload) {
        ctx.fillStyle = "#ffaa44";
        ctx.fillText(
          `OVERLOAD WARNING!  STRESS: ${Math.round(commutator.stress)}%  |  TEMP: ${Math.round(commutator.heat)}°C  — SYNC OR OPEN TO COOL`,
          cx,
          meterY + 24
        );
      } else if (commutator.empRecoveryTimer > 0) {
        ctx.fillStyle = "#7dffbb";
        ctx.fillText(
          `EMP RECOVERY (${commutator.empRecoveryTimer.toFixed(1)}s)  |  STRESS: ${Math.round(commutator.stress)}%  |  TEMP: ${Math.round(commutator.heat)}°C`,
          cx,
          meterY + 24
        );
      } else if (commutator.empLockTimer > 0 && commutator.lockedSwitchId) {
        const other = commutator.lockedSwitchId === "A" ? "B [D]" : "A [A]";
        ctx.fillStyle = "#c9a6ff";
        ctx.fillText(
          `${commutator.empStrength} EMP: BRUSH ${commutator.lockedSwitchId} LOCKED (${commutator.empLockTimer.toFixed(1)}s) — USE BRUSH ${other}`,
          cx,
          meterY + 24
        );
      } else if (commutator.empCountdown <= 3.0) {
        ctx.fillStyle = "#ff9e80";
        ctx.fillText(
          `EARLY WARNING: EMP IN ${commutator.empCountdown.toFixed(1)}s  |  STRESS: ${Math.round(commutator.stress)}%`,
          cx,
          meterY + 24
        );
      } else {
        ctx.fillStyle = commutator.empCountdown < 4 ? "#ff9e80" : "#7e95b5";
        ctx.fillText(
          `STRESS: ${Math.round(commutator.stress)}%  |  TEMP: ${Math.round(commutator.heat)}°C  |  NEXT EMP: ${Math.ceil(commutator.empCountdown)}s`,
          cx,
          meterY + 24
        );
      }
    }

    // Brief screen-wide EMP interference flash
    if (commutator.empFlash > 0) {
      ctx.fillStyle = `rgba(145, 92, 255, ${commutator.empFlash * 0.22})`;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    }

    ctx.restore();
  }

  function drawReactorChamber() {
    const rx = LOGICAL_WIDTH * 0.5;
    const ry = 320;
    const r = 92;
    const active = commutator.circuitClosed;
    const tempRatio = Math.min(1, Math.max(0, (commutator.heat - 25) / 75));
    const stability = Math.max(
      0,
      Math.min(
        100,
        100 - Math.abs(commutator.magCurrentJitter) * 18 - Math.abs(commutator.voltageJitter) * 6
      )
    );
    const hot = commutator.heat >= 75;
    const coreColor = hot ? "#ff6847" : active ? "#4fd8ff" : "#2e6ca8";

    ctx.save();
    ctx.translate(rx, ry);

    // Subtle atmospheric plasma halo behind chamber
    const halo = ctx.createRadialGradient(0, 0, 20, 0, 0, r * 2.1);
    halo.addColorStop(
      0,
      hot
        ? "rgba(255, 92, 56, 0.22)"
        : active
          ? "rgba(56, 198, 255, 0.22)"
          : "rgba(38, 102, 180, 0.10)"
    );
    halo.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, r * 2.1, 0, Math.PI * 2);
    ctx.fill();

    // Outer counter-rotating turbine ring
    ctx.save();
    ctx.rotate(-elapsedTime * (active ? 0.55 : 0.12));
    ctx.strokeStyle = hot ? "rgba(255, 118, 84, 0.42)" : "rgba(79, 178, 255, 0.35)";
    ctx.lineWidth = 6;
    ctx.setLineDash([18, 12]);
    ctx.beginPath();
    ctx.arc(0, 0, r + 16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Inner rotating machinery ring with stabilizer fins
    ctx.save();
    ctx.rotate(elapsedTime * (active ? 0.9 + commutator.rotorSpeed * 0.15 : 0.18));
    ctx.strokeStyle = hot ? "#ff8261" : active ? "#5ecbff" : "#2c4666";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r - 6, 0, Math.PI * 2);
    ctx.stroke();

    // 6 orbital electrical nodes around the reactor core
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const nx = Math.cos(a) * (r - 6);
      const ny = Math.sin(a) * (r - 6);

      // Arc spoke to core
      ctx.strokeStyle = active ? "rgba(120, 224, 255, 0.48)" : "rgba(62, 92, 130, 0.35)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(nx, ny);
      ctx.stroke();

      // Node capacitor dot
      ctx.fillStyle = hot ? "#ffae66" : active ? "#a8f0ff" : "#3a5578";
      ctx.beginPath();
      ctx.arc(nx, ny, 5.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Central pulsing cobalt reactor core
    const pulse = 0.85 + Math.sin(elapsedTime * 3.6) * 0.15;
    const coreGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, 34 * pulse);
    coreGrad.addColorStop(0, "#ffffff");
    coreGrad.addColorStop(0.45, coreColor);
    coreGrad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 34 * pulse, 0, Math.PI * 2);
    ctx.fill();

    // Flanking diegetic indicators: Reactor Temp (left) & Stability (right)
    const drawGauge = (x, label, ratio, valueText, fillColor) => {
      ctx.fillStyle = "rgba(9, 17, 30, 0.72)";
      ctx.strokeStyle = "rgba(110, 152, 200, 0.42)";
      ctx.lineWidth = 1.2;
      ctx.fillRect(x, -42, 12, 84);
      ctx.strokeRect(x, -42, 12, 84);

      const h = Math.max(3, 80 * Math.min(1, Math.max(0, ratio)));
      ctx.fillStyle = fillColor;
      ctx.fillRect(x + 2, 40 - h, 8, h);

      ctx.textAlign = "center";
      ctx.font = "700 9px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = "#9db6d4";
      ctx.fillText(label, x + 6, -52);
      ctx.fillStyle = fillColor;
      ctx.fillText(valueText, x + 6, 54);
    };

    drawGauge(-r - 44, "TEMP", tempRatio, `${Math.round(commutator.heat)}°`, hot ? "#ff5a52" : "#ffaa2b");
    drawGauge(r + 32, "STAB", stability / 100, `${Math.round(stability)}%`, stability >= 75 ? "#4dff9e" : "#ffaa2b");

    ctx.restore();
  }

  function drawMagneticDeposits() {
    // Draw overlapping magnetic field flux bridges between deposits
    for (let i = 0; i < magneticDeposits.length; i++) {
      for (let j = i + 1; j < magneticDeposits.length; j++) {
        const a = magneticDeposits[i];
        const b = magneticDeposits[j];
        const dist = Math.hypot(b.x - a.x, b.y - a.y);
        if (dist < a.fieldRadius + b.fieldRadius) {
          ctx.save();
          ctx.strokeStyle = "rgba(120, 224, 255, 0.32)";
          ctx.lineWidth = 2.2;
          ctx.setLineDash([6, 8]);
          ctx.lineDashOffset = -elapsedTime * 36;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    for (const dep of magneticDeposits) {
      const isCobalt = dep.polarity === POLARITY.COBALT;
      const color = isCobalt ? COLORS.cobalt : COLORS.amber;
      const rgb = isCobalt ? "56, 163, 255" : "255, 173, 59";
      const pulse = 0.86 + Math.sin(elapsedTime * 2.4 + dep.phase) * 0.14;

      ctx.save();
      ctx.translate(dep.x, dep.y);

      // Soft magnetic influence area aura
      const aura = ctx.createRadialGradient(0, 0, dep.radius * 0.4, 0, 0, dep.fieldRadius);
      aura.addColorStop(0, `rgba(${rgb}, ${0.26 * pulse})`);
      aura.addColorStop(0.55, `rgba(${rgb}, ${0.09 * pulse})`);
      aura.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, dep.fieldRadius, 0, Math.PI * 2);
      ctx.fill();

      // Magnetic tremor shockwave ring on collision
      if (dep.tremorRing > 0) {
        const tr = dep.radius + (1 - dep.tremorRing) * dep.fieldRadius * 1.15;
        ctx.strokeStyle = `rgba(255, 224, 130, ${dep.tremorRing * 0.75})`;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, tr, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Proximity warning ring & badge when near player
      if (dep.warning) {
        const wb = 0.55 + 0.45 * Math.sin(elapsedTime * 14);
        ctx.strokeStyle = `rgba(255, 110, 90, ${0.55 * wb})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, dep.radius + 10, 0, Math.PI * 2);
        ctx.stroke();
        ctx.textAlign = "center";
        ctx.font = "800 13px 'Segoe UI', system-ui, sans-serif";
        ctx.fillStyle = `rgba(255, 175, 100, ${0.9 * wb})`;
        ctx.fillText("!", 0, -dep.radius - 14);
      }

      // Rotating dashed magnetic field indicator rings
      ctx.save();
      ctx.rotate(elapsedTime * (isCobalt ? 0.35 : -0.35));
      ctx.strokeStyle = `rgba(${rgb}, 0.38)`;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([7, 9]);
      ctx.beginPath();
      ctx.arc(0, 0, dep.fieldRadius * 0.65, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([4, 12]);
      ctx.beginPath();
      ctx.arc(0, 0, dep.fieldRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Orbiting animated flux particles
      ctx.fillStyle = isCobalt ? "#9ee0ff" : "#ffe0a3";
      for (const p of dep.orbiters) {
        ctx.beginPath();
        ctx.arc(Math.cos(p.angle) * p.dist, Math.sin(p.angle) * p.dist, p.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // Glowing crystalline ore deposit cluster
      ctx.shadowColor = color;
      ctx.shadowBlur = 18 * pulse;
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const r = i % 2 === 0 ? dep.radius : dep.radius * 0.68;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
      ctx.beginPath();
      ctx.arc(0, 0, dep.radius * 0.28, 0, Math.PI * 2);
      ctx.fill();

      // Small polarity label
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "700 10px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = color;
      ctx.fillText(isCobalt ? "MAG-N" : "MAG-S", 0, dep.radius + 14);

      ctx.restore();
    }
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

    // Level DC Progress Bar (center top, below score)
    const barW = 300;
    const barH = 12;
    const barX = LOGICAL_WIDTH * 0.5 - barW * 0.5;
    const barY = 66;
    const ratio = Math.min(1, dcTime / dcGoalSeconds);

    ctx.fillStyle = "rgba(8, 16, 28, 0.86)";
    ctx.strokeStyle = commutator.circuitClosed ? "rgba(77, 255, 158, 0.7)" : "rgba(142, 168, 199, 0.4)";
    ctx.lineWidth = 1.5;
    ctx.fillRect(barX, barY, barW, barH);
    ctx.strokeRect(barX, barY, barW, barH);

    if (ratio > 0) {
      ctx.fillStyle = commutator.circuitClosed ? "#4dff9e" : "#38a3ff";
      ctx.fillRect(barX + 1, barY + 1, (barW - 2) * ratio, barH - 2);
    }

    ctx.textAlign = "center";
    ctx.font = "600 12px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = commutator.circuitClosed ? "#a8ffd1" : "#9db6d4";
    ctx.fillText(
      `LVL ${currentLevel} DC: ${Math.floor(dcTime)} / ${dcGoalSeconds}s  (${Math.floor(ratio * 100)}%)`,
      LOGICAL_WIDTH * 0.5,
      barY + 24
    );

    // Tutorial instruction strip when circuit is open
    if (gameState === STATE.PLAYING && !commutator.circuitClosed) {
      ctx.font = "600 13px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = "#ffd180";
      ctx.fillText(
        "TIP: Flip BOTH BRUSH A [A] and BRUSH B [D] ON to maintain Direct Current • [R] Restart",
        LOGICAL_WIDTH * 0.5,
        112
      );
    }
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
        "4 Levels: Lvl 1 (300s) • Lvl 2 (45s) • Lvl 3 (60s) • Lvl 4 Overdrive (75s)",
        "ENTER: LVL 1  •  2: LVL 2  •  3: LVL 3  •  4: FINAL CHALLENGE"
      );
    } else if (gameState === STATE.PAUSED) {
      drawOverlay("PAUSED", `Level ${currentLevel} — Take a breather in the cavern.`, "CLICK OR P / ESC: RESUME  •  R: RESTART");
    } else if (gameState === STATE.WIN) {
      const avgStab =
        commutator.stabilitySamples > 0
          ? Math.round(commutator.stabilitySum / commutator.stabilitySamples)
          : 100;
      const avgEff =
        commutator.effSamples > 0
          ? Math.round(commutator.effSum / commutator.effSamples)
          : Math.round(commutator.efficiency);
      const badSwitches = Math.max(0, commutator.syncAttempts - commutator.syncHits);
      const perfScore =
        Math.round(avgStab * 0.35 + avgEff * 0.35) +
        commutator.syncHits * 4 -
        badSwitches * 3 +
        commutator.empSurvived * 5 +
        commutator.tremorSurvived * 2;
      const tier =
        perfScore >= 85 ? "GOLD" : perfScore >= 65 ? "SILVER" : "BRONZE";
      const tierColor =
        tier === "GOLD" ? "#ffd54f" : tier === "SILVER" ? "#cfd8dc" : "#cd7f32";

      drawOverlay(
        currentLevel === 5 ? "CONGRATULATIONS!" : `LEVEL ${currentLevel} COMPLETE`,
        `Op: ${Math.round(commutator.opTime)}s  •  Stability: ${avgStab}%  •  Rotor Eff: ${avgEff}%  •  OK: ${commutator.syncHits} / Bad: ${badSwitches}  •  EMP: ${commutator.empSurvived}  •  Tremors: ${commutator.tremorSurvived}`,
        currentLevel < 5
          ? `ENTER: NEXT LEVEL (LVL ${currentLevel + 1})   •   R: REPLAY`
          : "FINAL REACTOR MASTERED!   •   R / ENTER: REPLAY   •   1–5: SELECT LEVEL"
      );

      // Final victory celebration sparks when Level 5 is completed
      if (currentLevel === 5 && Math.random() < 0.25) {
        const vx = LOGICAL_WIDTH * 0.5 + (Math.random() - 0.5) * 420;
        const vy = 220 + Math.random() * 140;
        const vc = Math.random() > 0.5 ? "#ffd54f" : "#4fd8ff";
        spawnBurst(vx, vy, vc, 8, 170);
      }

      // Bronze / Silver / Gold reward badge
      ctx.save();
      ctx.textAlign = "center";
      ctx.font = "800 22px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = tierColor;
      ctx.shadowColor = tierColor;
      ctx.shadowBlur = 16;
      ctx.fillText(`REWARD: ${tier} MEDAL  (SCORE: ${score})`, LOGICAL_WIDTH * 0.5, LOGICAL_HEIGHT * 0.27);
      ctx.restore();
    } else if (gameState === STATE.GAMEOVER) {
      drawOverlay(
        "HULL BREACHED",
        `Level ${currentLevel} DC: ${Math.floor(dcTime)} / ${dcGoalSeconds}s   •   Score: ${score}   •   Best: ${bestScore}`,
        "R / ENTER: RESTART   •   1: LVL 1   •   2: LVL 2   •   3: LVL 3   •   4: LVL 4"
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
