(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const $ = (id) => document.getElementById(id);

  const COLORS = ["#ef9b79", "#78c9bd", "#b29be4", "#e6c77e", "#8bb4df"];

  const LEVELS = [
    {
      name: "The Quiet Rose",
      eyebrow: "GUIDED CALIBRATION",
      intro: "A calm rose window with three kiln zones. Match each shard's bright edge to its kiln marker.",
      zones: [
        { x: 330, y: 235, angle: 0, heat: 34, color: COLORS[0] },
        { x: 500, y: 160, angle: 90, heat: 42, color: COLORS[1] },
        { x: 670, y: 235, angle: 180, heat: 29, color: COLORS[2] }
      ],
      shards: [
        { x: 330, y: 390, angle: 180, target: 0, color: COLORS[0] },
        { x: 500, y: 390, angle: 270, target: 1, color: COLORS[1] },
        { x: 670, y: 390, angle: 0, target: 2, color: COLORS[2] }
      ],
      maxHeat: 100,
      rise: 0.18,
      axisShift: false,
      sentries: false,
      time: 0
    },
    {
      name: "The Watchful Axis",
      eyebrow: "ADVANCED MULTI-NODE",
      intro: "Four kiln zones share a shifting symmetry axis. Sentries patrol the central walkway.",
      zones: [
        { x: 300, y: 205, angle: 45, heat: 49, color: COLORS[0] },
        { x: 500, y: 145, angle: 135, heat: 56, color: COLORS[1] },
        { x: 700, y: 205, angle: 225, heat: 46, color: COLORS[2] },
        { x: 500, y: 300, angle: 315, heat: 52, color: COLORS[3] }
      ],
      shards: [
        { x: 300, y: 410, angle: 225, target: 0, color: COLORS[0] },
        { x: 435, y: 430, angle: 315, target: 1, color: COLORS[1] },
        { x: 565, y: 430, angle: 45, target: 2, color: COLORS[2] },
        { x: 700, y: 410, angle: 135, target: 3, color: COLORS[3] }
      ],
      maxHeat: 100,
      rise: 0.12,
      axisShift: true,
      sentries: true,
      time: 0
    }
  ];

  const state = {
    level: 0,
    active: false,
    selected: -1,
    zones: [],
    shards: [],
    heat: 24,
    elapsed: 0,
    patrol: 0,
    sentryAwake: false,
    message: "",
    won: false,
    lost: false,
    last: 0,
    animation: 0,
    soundEnabled: true,
    animationEnabled: true,
    paused: false
  };

  // AUDIO SYSTEM
  let audioContext = null;

  function playGameSound(frequency = 520, duration = 0.12, type = "sine") {
    if (!state.soundEnabled) return;

    try {
      const AudioContextClass =
        window.AudioContext || window.webkitAudioContext;

      if (!AudioContextClass) return;

      if (!audioContext) {
        audioContext = new AudioContextClass();
      }

      if (audioContext.state === "suspended") {
        audioContext.resume();
      }

      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();

      oscillator.type = type;
      oscillator.frequency.setValueAtTime(
        frequency,
        audioContext.currentTime
      );

      gain.gain.setValueAtTime(0.08, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        audioContext.currentTime + duration
      );

      oscillator.connect(gain);
      gain.connect(audioContext.destination);

      oscillator.start();
      oscillator.stop(audioContext.currentTime + duration);
    } catch (error) {
      console.warn("Audio playback unavailable:", error);
    }
  }

  function playSuccessSound() {
    playGameSound(523, 0.16);
    setTimeout(() => playGameSound(659, 0.16), 150);
    setTimeout(() => playGameSound(784, 0.25), 300);
  }

  function toggleSound() {
    state.soundEnabled = !state.soundEnabled;

    if (state.soundEnabled) {
      playGameSound(650, 0.12);
    }

    $("canvasHint").textContent = state.soundEnabled
      ? "Sound enabled."
      : "Sound muted.";

    draw();
  }

  function cloneLevel(index) {
    const data = LEVELS[index];

    state.zones = data.zones.map(z => ({ ...z, stable: false }));
    state.shards = data.shards.map(s => ({ ...s, stable: false }));

    state.heat = index === 0 ? 24 : 38;
    state.elapsed = 0;
    state.patrol = 0;
    state.sentryAwake = false;
    state.selected = -1;
    state.won = false;
    state.lost = false;

    $("levelTag").textContent = `LEVEL 0${index + 1}`;
    $("stageTitle").textContent = data.name;
    $("stageEyebrow").textContent = data.eyebrow;

    $("instructionText").innerHTML = index === 0
      ? 'Select a colored shard. Press <b>A</b> or <b>D</b> (or use the rotate buttons) to turn it. Match its bright edge with the kiln marker.'
      : 'Select a shard and rotate it to its kiln marker. In Level 2, the axis shifts and the sentry patrol crosses the walkway.';

    $("overlay").classList.add("hidden");

    $("canvasHint").textContent = index === 0
      ? "Select a shard, then rotate it to match its kiln."
      : "Watch the patrol. Adjust carefully.";
    
    $("canvasHint").title = "A / ← : Rotate Left | D / → : Rotate Right | R : Restart | M : Sound";  
    $("heatValue").textContent = Math.round(state.heat) + "%";
    updateHud();
  }

  function startLevel(index) {
    if (index === 1 && !isLevelTwoUnlocked()) return;
    showScreen("gameScreen");
    state.level = index;
    state.paused = false;
    cloneLevel(index);
    state.active = true;
    $("overlay").classList.add("hidden");
    updateLevelSelection();
    playGameSound(520, 0.18, "triangle");
    setTimeout(() => playGameSound(680, 0.12, "sine"), 140);
  }

  function showOverlay(title, text, button, action, eyebrow = "SIMULATION UPDATE", icon = "✧") {
    $("overlayTitle").textContent = title;
    $("overlayText").textContent = text;
    $("overlayButton").textContent = button;
    $("overlayEyebrow").textContent = eyebrow;
    $("overlayIcon").textContent = icon;
    $("overlay").classList.remove("hidden");
    $("overlayButton").onclick = action;
  }

  function begin() {
    setupNavigation();
    showScreen("homeScreen");
    $("overlay").classList.add("hidden");
    updateLevelSelection();
  }

  function showScreen(screenId) {
    ["homeScreen", "levelScreen", "settingsScreen", "helpScreen", "victoryScreen", "gameScreen"].forEach((id) => {
      const screen = $(id);
      if (screen) screen.hidden = id !== screenId;
    });
  }

  function isLevelTwoUnlocked() {
    try {
      return localStorage.getItem("kaleidoLevel2Unlocked") === "true";
    } catch (_) {
      return false;
    }
  }

  function unlockLevelTwo() {
    try {
      localStorage.setItem("kaleidoLevel2Unlocked", "true");
    } catch (_) {}
    updateLevelSelection();
  }

  function updateLevelSelection() {
    const unlocked = isLevelTwoUnlocked();
    const button = $("level2Button");
    const card = $("level2Card");
    const status = $("level2Status");
    if (button) button.disabled = !unlocked;
    if (card) card.classList.toggle("locked", !unlocked);
    if (status) status.textContent = unlocked ? "UNLOCKED" : "LOCKED · COMPLETE LEVEL 01";
  }

  function setupNavigation() {
    $("playButton").addEventListener("click", () => {
      updateLevelSelection();
      showScreen("levelScreen");
    });
    $("homeSettingsButton").addEventListener("click", () => showScreen("settingsScreen"));
    $("howToPlayButton").addEventListener("click", () => showScreen("helpScreen"));
    $("levelHomeButton").addEventListener("click", () => showScreen("homeScreen"));
    $("settingsBackButton").addEventListener("click", () => showScreen("homeScreen"));
    $("helpBackButton").addEventListener("click", () => showScreen("homeScreen"));
    $("level1Button").addEventListener("click", () => startLevel(0));
    $("level2Button").addEventListener("click", () => startLevel(1));
    $("gameHomeButton").addEventListener("click", () => {
      state.active = false;
      state.paused = false;
      $("overlay").classList.add("hidden");
      showScreen("homeScreen");
    });
    $("pauseButton").addEventListener("click", pauseGame);
    $("victoryHomeButton").addEventListener("click", () => showScreen("homeScreen"));
    $("victoryNextButton").addEventListener("click", () => {
      if (state.level === 0) startLevel(1);
      else showScreen("homeScreen");
    });

    $("soundSetting").checked = state.soundEnabled;
    $("soundSetting").addEventListener("change", (e) => {
      state.soundEnabled = e.target.checked;
      if (state.soundEnabled) playGameSound(650, 0.12);
    });
    $("animationSetting").checked = state.animationEnabled;
    $("animationSetting").addEventListener("change", (e) => {
      state.animationEnabled = e.target.checked;
    });
  }

  function pauseGame() {
    if (!state.active) return;
    state.active = false;
    state.paused = true;
    showOverlay(
      "Simulation paused",
      "Your calibration is on hold. Resume when you are ready.",
      "RESUME SIMULATION",
      () => {
        state.paused = false;
        state.active = true;
        $("overlay").classList.add("hidden");
      },
      "PAUSE MENU",
      "Ⅱ"
    );
  }

  function restart() {
  const confirmed = window.confirm(
    "Are you sure you want to restart this level?"
  );

  if (confirmed) {
    startLevel(state.level);
  }
}

  function normalizeAngle(a) {
    return ((a % 360) + 360) % 360;
  }

  function angleDiff(a, b) {
    let d = Math.abs(normalizeAngle(a) - normalizeAngle(b));
    return Math.min(d, 360 - d);
  }

  function isPatrolSafe() {
    if (!LEVELS[state.level].sentries) return true;

    const x = 350 + (Math.sin(state.patrol * 0.85) * 0.5 + 0.5) * 300;
    return Math.abs(x - 500) > 112;
  }

  function rotateSelected(dir) {
    if (!state.active || state.selected < 0 || state.won || state.lost) return;

    const shard = state.shards[state.selected];

    if (!isPatrolSafe()) {
      state.sentryAwake = true;
      $("canvasHint").textContent =
        "Sentry is near the crossing — you can still adjust, but take care.";
    } else {
      state.sentryAwake = false;
    }

    shard.angle = normalizeAngle(shard.angle + dir * 45);

    state.heat += state.level === 0 ? 0.35 : 0.45;

    playGameSound(dir === 1 ? 560 : 420, 0.09, "triangle");

    checkMatches();
    updateHud();
  }

  function checkMatches() {
    let count = 0;

    state.shards.forEach((s) => {
      const z = state.zones[s.target];

      s.stable = angleDiff(s.angle, z.angle) <= 2;
      z.stable = s.stable;

      if (s.stable) count++;
    });

    if (count === state.zones.length) win();
  }

  function win() {
    state.active = false;
    state.won = true;
    const completionTime = Math.floor(state.elapsed);
    const minutes = Math.floor(completionTime / 60);
    const seconds = completionTime % 60;
    $("canvasHint").textContent = `Completed in ${minutes}m ${seconds}s!`;
    playSuccessSound();

    if (state.level === 0) {
      unlockLevelTwo();
      $("victoryEyebrow").textContent = "LEVEL 01 / CALIBRATION COMPLETE";
      $("victoryTitle").innerHTML = 'The rose is <span>balanced.</span>';
      $("victoryText").textContent = `All three kiln zones are stable. Level 02 is now unlocked. Completion time: ${minutes}m ${seconds}s.`;
      $("victoryMission").textContent = "LEVEL 01";
      $("victoryStatus").textContent = "LEVEL 02 UNLOCKED";
      $("victoryNextButton").innerHTML = 'ENTER LEVEL 02 <span>→</span>';
    } else {
      $("victoryEyebrow").textContent = "ALL STAGES / MISSION COMPLETE";
      $("victoryTitle").innerHTML = 'Thermal balance <span>restored.</span>';
      $("victoryText").textContent = `Every kiln zone is regulated and the rose window is stable. Both stages are complete. Completion time: ${minutes}m ${seconds}s.`;
      $("victoryMission").textContent = "BOTH LEVELS";
      $("victoryStatus").textContent = "ALL STABLE";
      $("victoryNextButton").innerHTML = 'PLAY AGAIN <span>↻</span>';
    }
    showScreen("victoryScreen");
  }

  function lose(reason) {
    state.active = false;
    state.lost = true;

    playGameSound(180, 0.35, "sawtooth");

    showOverlay(
      "Core limit exceeded",
      reason + " Restart the stage and try a different adjustment rhythm.",
      "RETRY LEVEL  ↻",
      restart,
      "CALIBRATION FAILED",
      "!"
    );
  }

  function updateHud() {
    const pct = Math.max(0, Math.min(100, state.heat));

    $("heatFill").style.width = pct + "%";
    $("heatFill").style.transition = "width 0.35s ease, background 0.35s ease";
    $("heatFill").style.background =
      pct > 78 ? "#ff525f" : pct > 58 ? "#f0b45f" : "#76d7c4";

    $("heatValue").textContent = Math.round(pct) + "%";

    const count = state.zones.filter(z => z.stable).length;

    $("zoneValue").textContent = `${count} / ${state.zones.length} STABLE`;
    $("canvasHint").dataset.progress =
    `${Math.round((count / state.zones.length) * 100)}% COMPLETE`;

    $("zoneDots").innerHTML = state.zones
      .map(z => `<i class="${z.stable ? "active" : ""}"></i>`)
      .join("");

    $("axisValue").textContent =
      state.level === 1 && Math.floor(state.elapsed / 7) % 2 === 1
        ? "SHIFTING"
        : "ALIGNED";

    $("sentryValue").textContent =
      state.level === 1
        ? (state.sentryAwake ? "SENTRIES: ALERT" : "SENTRIES: PATROLLING")
        : "SENTRIES: DORMANT";

    $("heatValue").textContent =
      pct >= 80 ? Math.round(pct) + "% CRITICAL" :
      pct >= 60 ? Math.round(pct) + "% WARNING" :
      Math.round(pct) + "% NORMAL";
  }

  function drawBackground() {
    const g = ctx.createLinearGradient(0, 0, 0, 610);

    g.addColorStop(0, "#172432");
    g.addColorStop(1, "#0c141e");

    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1000, 610);

    for (let i = 0; i < 45; i++) {
      const x = (i * 173) % 1000;
      const y = (i * 97) % 610;

      ctx.fillStyle = `rgba(203,218,228,${0.08 + (i % 4) * 0.025})`;
      ctx.fillRect(x, y, 2, 2);
    }

    ctx.save();
    ctx.translate(500, 250);

    for (let r = 0; r < 5; r++) {
      ctx.beginPath();
      ctx.arc(0, 0, 90 + r * 35, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(183,198,207,${0.18 - r * 0.02})`;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8;

      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 55, Math.sin(a) * 55);
      ctx.lineTo(Math.cos(a) * 270, Math.sin(a) * 270);
      ctx.strokeStyle = "rgba(173,190,203,.12)";
      ctx.stroke();
    }

    ctx.restore();

    ctx.fillStyle = "#1b2934";
    ctx.fillRect(100, 480, 800, 45);

    ctx.strokeStyle = "#536371";
    ctx.setLineDash([7, 9]);
    ctx.beginPath();
    ctx.moveTo(110, 502);
    ctx.lineTo(890, 502);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "#93a5b2";
    ctx.font = "10px DM Mono";
    ctx.fillText("CENTRAL WALKWAY", 435, 548);
  }

  function drawSentry() {
    if (state.level !== 1) return;

    const x = 350 + (Math.sin(state.patrol * 0.85) * 0.5 + 0.5) * 300;

    ctx.save();
    ctx.translate(x, 502);

    ctx.fillStyle = state.sentryAwake ? "#ee777c" : "#d7bd86";
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#f5e7c4";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#17212b";
    ctx.fillRect(-4, -2, 8, 4);

    ctx.restore();

    ctx.fillStyle = "#9baab6";
    ctx.font = "10px DM Mono";
    ctx.fillText("SENTRY PATROL", x - 42, 470);
  }

  function drawZone(z, i) {
    ctx.save();
    ctx.translate(z.x, z.y);

    const glow = ctx.createRadialGradient(0, 0, 10, 0, 0, 62);

    glow.addColorStop(0, z.stable ? "#76d7c488" : "#e7c98c22");
    glow.addColorStop(1, "transparent");

    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 62, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(0, 0, 40, 0, Math.PI * 2);
    ctx.fillStyle = "#1c2935";
    ctx.fill();

    ctx.strokeStyle = z.stable ? "#76d7c4" : "#8b9ba8";
    ctx.lineWidth = 3;
    ctx.stroke();

    for (let k = 0; k < 6; k++) {
      const a = k * Math.PI / 3;

      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 16, Math.sin(a) * 16);
      ctx.lineTo(Math.cos(a) * 36, Math.sin(a) * 36);
      ctx.strokeStyle = "#526473";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.rotate(z.angle * Math.PI / 180);

    ctx.fillStyle = z.color;
    ctx.beginPath();
    ctx.moveTo(0, -29);
    ctx.lineTo(7, -12);
    ctx.lineTo(0, -5);
    ctx.lineTo(-7, -12);
    ctx.closePath();
    ctx.fill();

    ctx.restore();

    ctx.fillStyle = "#c7d0d7";
    ctx.font = "11px DM Mono";
    ctx.textAlign = "center";
    ctx.fillText("KILN 0" + (i + 1), z.x, z.y + 60);
    ctx.textAlign = "left";
  }

  function drawShard(s, i) {
    const selected = state.selected === i;

    ctx.save();
    ctx.translate(s.x, s.y);

    if (selected) {
      ctx.beginPath();
      ctx.arc(0, 0, 42, 0, Math.PI * 2);
      ctx.strokeStyle = "#fff0bd";
      ctx.shadowColor = "#f2d89e";
      ctx.shadowBlur = 14;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.rotate(s.angle * Math.PI / 180);

    ctx.beginPath();
    ctx.moveTo(0, -27);
    ctx.lineTo(24, 0);
    ctx.lineTo(0, 27);
    ctx.lineTo(-24, 0);
    ctx.closePath();

    ctx.fillStyle = s.color;
    ctx.globalAlpha = 0.78;
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.strokeStyle = s.stable ? "#d7fff1" : "#f0e5d2";
    ctx.lineWidth = selected ? 3.5 : s.stable ? 3 : 1.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.lineTo(0, -8);
    ctx.strokeStyle = "#fff8e9";
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.restore();

    ctx.fillStyle = selected ? "#fff0bd" : "#aebbc6";
    ctx.shadowColor = selected ? "#f2d89e" : "transparent";
    ctx.shadowBlur = selected ? 8 : 0;
    ctx.font = "10px DM Mono";
    ctx.textAlign = "center";
    ctx.fillText(s.stable ? "LOCKED" : "SHARD 0" + (i + 1), s.x, s.y + 48);
    ctx.textAlign = "left";
  }

  function drawAxis() {
    if (state.level !== 1) return;

    const shifting = Math.floor(state.elapsed / 7) % 2 === 1;
    const a = (shifting ? 25 : -25) * Math.PI / 180;

    ctx.save();
    ctx.translate(500, 245);
    ctx.rotate(a);

    ctx.strokeStyle = shifting
      ? "rgba(238,119,124,.55)"
      : "rgba(231,201,140,.35)";

    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(0, -250);
    ctx.lineTo(0, 250);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.restore();
  }

  // SOUND BUTTON
  function drawSoundButton() {
    const x = 850;
    const y = 65;

    ctx.save();

    ctx.fillStyle = "#263847";
    ctx.strokeStyle = state.soundEnabled ? "#78c9bd" : "#ee777c";
    ctx.lineWidth = 1.5;

    ctx.beginPath();
    ctx.roundRect(x, y, 115, 34, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#e7edf0";
    ctx.font = "12px DM Mono";
    ctx.textAlign = "center";

    ctx.fillText(
      state.soundEnabled ? "SOUND: ON" : "SOUND: OFF",
      x + 57,
      y + 22
    );

    ctx.restore();
  }

  function draw() {
    drawBackground();
    drawAxis();

    state.zones.forEach(drawZone);
    state.shards.forEach(drawShard);

    drawSentry();

    ctx.fillStyle = "#d1dce2";
    ctx.font = "11px DM Mono";
    ctx.fillText("SYMMETRY-SHARD ARRAY", 28, 34);

    ctx.fillStyle = "#8294a3";
    ctx.font = "9px DM Mono";
    ctx.fillText("THERMAL REGULATION // ROSE WINDOW", 28, 51);

    ctx.textAlign = "right";
    ctx.fillStyle = "#d5c59f";
    ctx.fillText(
      `STAGE 0${state.level + 1}  •  ${state.zones.filter(z => z.stable).length}/${state.zones.length} NODES`,
      970,
      34
    );
    ctx.textAlign = "left";

    drawSoundButton();
    ctx.fillStyle = "#8294a3";
    ctx.font = "9px DM Mono";
    ctx.textAlign = "right";
    ctx.fillText("KALEIDO PYROMETER • V1.0", 970, 590);
    ctx.textAlign = "left";
  }

  function tick(ts) {
    const dt = Math.min((ts - state.last) / 1000 || 0, 0.05);
    state.last = ts;

    if (state.active) {
      state.elapsed += dt;
      if (state.animationEnabled) state.animation += dt;

      const data = LEVELS[state.level];

      state.heat += data.rise * dt;

      if (state.level === 1) {
        if (state.animationEnabled) state.patrol += dt;

        if (isPatrolSafe()) {
          state.sentryAwake = false;
        }

        if (
          data.axisShift &&
          Math.floor(state.elapsed / 9) !== Math.floor((state.elapsed - dt) / 9)
        ) {
          $("canvasHint").textContent =
            "Symmetry axis shifted — use the bright kiln markers as your alignment guide.";
        }
      }

      if (state.heat >= 100) {
        lose("The fragile cores overheated before the kiln network was stabilized.");
      }

      updateHud();
    }

    draw();
    requestAnimationFrame(tick);
  }

  function pointerDown(e) {
    if (!state.active) return;

    const rect = canvas.getBoundingClientRect();

    const x = (e.clientX - rect.left) * canvas.width / rect.width;
    const y = (e.clientY - rect.top) * canvas.height / rect.height;

    // Sound button click area
    if (x >= 850 && x <= 965 && y >= 65 && y <= 99) {
      toggleSound();
      return;
    }

    let best = -1;
    let dist = 1e9;

    state.shards.forEach((s, i) => {
      const d = Math.hypot(x - s.x, y - s.y);

      if (d < 39 && d < dist) {
        best = i;
        dist = d;
      }
    });

    if (best >= 0) {
      state.selected = best;

      $("canvasHint").textContent =
        `Shard 0${best + 1} selected. Press A / ← to rotate left or D / → to rotate right.`;

      playGameSound(360, 0.07);
      updateHud();
    }
  }
  canvas.addEventListener("pointermove", (e) => {
  const rect = canvas.getBoundingClientRect();

  const x = (e.clientX - rect.left) * canvas.width / rect.width;
  const y = (e.clientY - rect.top) * canvas.height / rect.height;

  const hovering = state.shards.some(
    s => Math.hypot(x - s.x, y - s.y) < 39
  );

  canvas.style.cursor = hovering ? "pointer" : "default";
  });

  canvas.addEventListener("pointerdown", pointerDown);
  canvas.addEventListener("dblclick", (e) => {
  pointerDown(e);
  });

  $("rotateLeft").addEventListener("click", () => rotateSelected(-1));
  $("rotateRight").addEventListener("click", () => rotateSelected(1));
  $("restartBtn").addEventListener("click", restart);

  window.addEventListener("keydown", e => {
    if (["ArrowLeft", "ArrowRight", " "].includes(e.key)) {
      e.preventDefault();
    }

    if (e.key.toLowerCase() === "a" || e.key === "ArrowLeft") {
      rotateSelected(-1);
    }

    if (e.key.toLowerCase() === "d" || e.key === "ArrowRight") {
      rotateSelected(1);
    }

    if (e.key.toLowerCase() === "r") {
      restart();
    }

    if (e.key.toLowerCase() === "m") {
      toggleSound();
    }

    if (e.key === "Escape" && state.active) {
      pauseGame();
    }
  });

  begin();
  requestAnimationFrame(tick);
})();

