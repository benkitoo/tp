/* Brinco — juego de plataformas en HTML5 Canvas.
 * Sin dependencias: corre en el navegador y dentro de Capacitor (iOS). */
(() => {
  'use strict';

  // ---------- Constantes de juego ----------
  const T = 16;                 // tamaño de tile (px lógicos)
  const ROWS = 14;              // filas de cada nivel = alto visible
  const VIEW_H = T * ROWS;      // 224 px lógicos de alto
  const STEP = 1 / 120;         // paso fijo de física

  const GRAVITY = 1500;
  const MAX_FALL = 520;
  const RUN = 135;
  const ACCEL_GROUND = 1300;
  const ACCEL_AIR = 900;
  const FRICTION = 1600;
  const JUMP_V = 440;           // ≈ 4 tiles de altura
  const SPRING_V = 680;         // ≈ 9 tiles
  const STOMP_V = 330;
  const COYOTE = 0.09;          // margen para saltar después de dejar el borde
  const JUMP_BUFFER = 0.12;     // margen para apretar saltar antes de tocar el piso
  const ENEMY_V = 34;

  const THEMES = [
    { sky: ['#5fbaf5', '#c6ecff'], far: '#9fd8c0', near: '#6cc27c', dirt: '#9a5b35', dirtDark: '#7a4223', grass: '#5ad16b', grassDark: '#3d9e4e', brick: '#c8693a', brickLine: '#8a3f1f', plank: '#c99555', deco: 'clouds' },
    { sky: ['#ff8c6a', '#ffd89a'], far: '#e7a07a', near: '#c77a5c', dirt: '#8c4f3a', dirtDark: '#6c3626', grass: '#e3b341', grassDark: '#b3862a', brick: '#b65a3c', brickLine: '#7b3320', plank: '#d7a462', deco: 'clouds' },
    { sky: ['#1e1c36', '#3a3560'], far: '#2b2850', near: '#36325e', dirt: '#5d5480', dirtDark: '#463e66', grass: '#7fd6c4', grassDark: '#55a99a', brick: '#6e63a0', brickLine: '#4a4175', plank: '#a08a6a', deco: 'cave' },
    { sky: ['#7fd0c2', '#e6f7ea'], far: '#b5e2cf', near: '#8cc9a6', dirt: '#8a6a4a', dirtDark: '#6b4f35', grass: '#6dd39a', grassDark: '#45a874', brick: '#a8775a', brickLine: '#71492f', plank: '#c29a64', deco: 'clouds' },
    { sky: ['#0d1535', '#3d4f9c'], far: '#2a356f', near: '#222a58', dirt: '#5b4a6e', dirtDark: '#433654', grass: '#b8e4ff', grassDark: '#86b8d8', brick: '#6a5a8a', brickLine: '#463a63', plank: '#9a7f60', deco: 'stars' },
  ];

  // ---------- Utilidades ----------
  const $ = (s) => document.querySelector(s);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };

  // ---------- Guardado ----------
  const SAVE_KEY = 'brinco-save-v1';
  const save = (() => {
    const def = { unlocked: 0, best: {}, sound: true };
    try { return Object.assign(def, JSON.parse(localStorage.getItem(SAVE_KEY)) || {}); } catch { return def; }
  })();
  const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* sin espacio */ } };

  // ---------- Audio (sintetizado, sin archivos) ----------
  const sound = {
    ctx: null,
    unlock() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    },
    tone(freq, dur, { type = 'square', vol = 0.1, slide = 1, delay = 0 } = {}) {
      const c = this.ctx;
      const t = c.currentTime + delay;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (slide !== 1) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(c.destination);
      o.start(t);
      o.stop(t + dur + 0.02);
    },
    play(name) {
      if (!save.sound || !this.ctx) return;
      switch (name) {
        case 'jump': this.tone(330, 0.13, { vol: 0.06, slide: 1.9 }); break;
        case 'coin': this.tone(988, 0.06, { vol: 0.07 }); this.tone(1319, 0.14, { vol: 0.07, delay: 0.06 }); break;
        case 'stomp': this.tone(240, 0.14, { vol: 0.1, slide: 0.4 }); break;
        case 'spring': this.tone(260, 0.28, { type: 'triangle', vol: 0.18, slide: 3.2 }); break;
        case 'die': this.tone(520, 0.5, { type: 'sawtooth', vol: 0.07, slide: 0.2 }); break;
        case 'check': [523, 659, 784].forEach((f, i) => this.tone(f, 0.12, { vol: 0.06, delay: i * 0.08 })); break;
        case 'win': [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone(f, 0.16, { type: 'triangle', vol: 0.12, delay: i * 0.11 })); break;
        default: break;
      }
    },
  };

  // Vibración nativa en iPhone si el plugin @capacitor/haptics está instalado.
  function haptic(style = 'LIGHT') {
    try {
      const h = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics;
      if (h) h.impact({ style });
    } catch { /* en el navegador no hace nada */ }
  }

  // ---------- Canvas ----------
  const canvas = $('#game');
  const ctx = canvas.getContext('2d');
  let scale = 1;
  let viewW = 400;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
    scale = canvas.height / VIEW_H;
    viewW = canvas.width / scale;
    ctx.imageSmoothingEnabled = false;
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 150));
  resize();

  // ---------- Entrada ----------
  const keys = { left: false, right: false, jump: false };
  const touch = { left: false, right: false, jump: false };
  const input = { left: false, right: false, jump: false, jumpPressed: false };

  const KEYMAP = {
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    ArrowUp: 'jump', KeyW: 'jump', Space: 'jump', KeyZ: 'jump',
  };
  window.addEventListener('keydown', (e) => {
    sound.unlock();
    const k = KEYMAP[e.code];
    if (k) {
      if (k === 'jump' && !keys.jump) input.jumpPressed = true;
      keys[k] = true;
      e.preventDefault();
    } else if (e.code === 'Escape' || e.code === 'KeyP') {
      if (state === 'playing') pause(); else if (state === 'paused') resume();
    } else if (e.code === 'Enter' && state === 'menu') {
      startLevel(Math.min(save.unlocked, LEVELS.length - 1));
    }
  });
  window.addEventListener('keyup', (e) => { const k = KEYMAP[e.code]; if (k) keys[k] = false; });

  // Táctil: mitad izquierda = moverse (según dónde está el dedo), mitad derecha = saltar.
  const touchEl = $('#touch');
  const pads = { left: $('#t-left'), right: $('#t-right'), jump: $('#t-jump') };
  const pointers = new Map();
  function refreshTouch() {
    const st = { left: false, right: false, jump: false };
    const l = pads.left.getBoundingClientRect();
    const r = pads.right.getBoundingClientRect();
    const mid = (l.left + l.right + r.left + r.right) / 4;
    for (const [x] of pointers.values()) {
      if (x > window.innerWidth / 2) st.jump = true;
      else if (x < mid) st.left = true;
      else st.right = true;
    }
    if (st.jump && !touch.jump) input.jumpPressed = true;
    Object.assign(touch, st);
    for (const k in pads) pads[k].classList.toggle('on', st[k]);
  }
  touchEl.addEventListener('pointerdown', (e) => {
    sound.unlock();
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    refreshTouch();
    e.preventDefault();
  });
  touchEl.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    refreshTouch();
  });
  const release = (e) => { pointers.delete(e.pointerId); refreshTouch(); };
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => touchEl.addEventListener(ev, release));
  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;

  function readInput() {
    input.left = keys.left || touch.left;
    input.right = keys.right || touch.right;
    input.jump = keys.jump || touch.jump;
  }

  // ---------- Estado del nivel ----------
  let state = 'menu';           // menu | playing | paused | won
  let levelIndex = 0;
  let theme = THEMES[0];
  let grid = [];
  let W = 0;
  let coins = [];
  let enemies = [];
  let enemyDefs = [];
  let springs = [];
  let checkpoints = [];
  let goal = null;
  let start = { x: 0, y: 0 };
  let respawnPoint = { x: 0, y: 0 };
  let particles = [];
  let levelTime = 0;
  let deaths = 0;
  let wonT = 0;
  let shake = 0;
  let clock = 0;
  const cam = { x: 0 };
  const player = { x: 0, y: 0, w: 12, h: 14, vx: 0, vy: 0, face: 1, onGround: false, coyote: 0, buffer: 0, jumping: false, dead: false, deadT: 0, sx: 1, sy: 1, blink: 2 };

  const tileAt = (tx, ty) => (ty < 0 || ty >= ROWS || tx < 0 || tx >= W ? ' ' : grid[ty][tx]);
  const isSolid = (tx, ty) => tx < 0 || tx >= W || tileAt(tx, ty) === '#' || tileAt(tx, ty) === '=';
  const isOneWay = (tx, ty) => tileAt(tx, ty) === '-';

  function loadLevel(i) {
    levelIndex = i;
    const def = LEVELS[i];
    theme = THEMES[def.theme % THEMES.length];
    W = Math.max(...def.map.map((r) => r.length));
    grid = def.map.map((r) => [...r.padEnd(W, ' ')]);
    coins = []; enemyDefs = []; springs = []; checkpoints = []; particles = []; goal = null;
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < W; x++) {
        const c = grid[y][x];
        const px = x * T;
        const py = y * T;
        let clear = true;
        if (c === 'P') start = { x: px + 2, y: py + 2 };
        else if (c === 'o') coins.push({ x: px + 3, y: py + 3, w: 10, h: 10, taken: false });
        else if (c === 'E') enemyDefs.push({ x: px + 1, y: py + 4 });
        else if (c === 'B') springs.push({ x: px + 2, y: py + 8, w: 12, h: 8, t: 0 });
        else if (c === 'C') checkpoints.push({ x: px + 4, y: py - 16, w: 8, h: 32, on: false });
        else if (c === 'F') goal = { x: px + 4, y: py - 16, w: 8, h: 32 };
        else clear = false;
        if (clear) grid[y][x] = ' ';
      }
    }
    respawnPoint = { ...start };
    levelTime = 0;
    deaths = 0;
    wonT = 0;
    resetActors();
    cam.x = clamp(player.x - viewW / 3, 0, Math.max(0, W * T - viewW));
    updateHud(true);
  }

  function resetActors() {
    Object.assign(player, { x: respawnPoint.x, y: respawnPoint.y, vx: 0, vy: 0, face: 1, onGround: false, coyote: 0, buffer: 0, jumping: false, dead: false, sx: 1, sy: 1 });
    enemies = enemyDefs.map((d) => ({ x: d.x, y: d.y, w: 14, h: 12, vx: 0, vy: 0, dir: -1, alive: true, squashT: 0, onGround: false }));
  }

  // ---------- Física ----------
  // Mueve un cuerpo contra los tiles, primero en X y después en Y. Devuelve true si chocó una pared.
  function moveBody(b, dt) {
    let hitWall = false;
    b.x += b.vx * dt;
    const top = Math.floor(b.y / T);
    const bottom = Math.floor((b.y + b.h - 0.001) / T);
    if (b.vx > 0) {
      const tx = Math.floor((b.x + b.w - 0.001) / T);
      for (let ty = top; ty <= bottom; ty++) if (isSolid(tx, ty)) { b.x = tx * T - b.w; b.vx = 0; hitWall = true; break; }
    } else if (b.vx < 0) {
      const tx = Math.floor(b.x / T);
      for (let ty = top; ty <= bottom; ty++) if (isSolid(tx, ty)) { b.x = (tx + 1) * T; b.vx = 0; hitWall = true; break; }
    }

    const prevBottom = b.y + b.h;
    b.y += b.vy * dt;
    b.onGround = false;
    b.bumped = false;
    const left = Math.floor(b.x / T);
    const right = Math.floor((b.x + b.w - 0.001) / T);
    if (b.vy > 0) {
      const ty = Math.floor((b.y + b.h - 0.001) / T);
      for (let tx = left; tx <= right; tx++) {
        if (isSolid(tx, ty) || (isOneWay(tx, ty) && prevBottom <= ty * T + 0.5)) {
          b.y = ty * T - b.h; b.vy = 0; b.onGround = true; break;
        }
      }
    } else if (b.vy < 0) {
      const ty = Math.floor(b.y / T);
      for (let tx = left; tx <= right; tx++) if (isSolid(tx, ty)) { b.y = (ty + 1) * T; b.vy = 0; b.bumped = true; break; }
    }
    return hitWall;
  }

  function touchesSpikes(b) {
    const x0 = Math.floor(b.x / T);
    const x1 = Math.floor((b.x + b.w) / T);
    const y0 = Math.floor(b.y / T);
    const y1 = Math.floor((b.y + b.h) / T);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (tileAt(tx, ty) === '^' && overlap(b, { x: tx * T + 3, y: ty * T + 8, w: 10, h: 8 })) return true;
      }
    }
    return false;
  }

  function updatePlayer(dt) {
    const p = player;
    if (p.dead) {
      p.deadT -= dt;
      p.vy = Math.min(p.vy + GRAVITY * dt, MAX_FALL);
      p.y += p.vy * dt;
      if (p.deadT <= 0) resetActors();
      return;
    }

    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (dir) {
      const accel = p.onGround ? ACCEL_GROUND : ACCEL_AIR;
      const turning = Math.sign(p.vx) === -dir ? 2 : 1;   // girar rápido se siente mejor
      p.vx = clamp(p.vx + dir * accel * turning * dt, -RUN, RUN);
      p.face = dir;
    } else if (p.onGround) {
      const f = FRICTION * dt;
      p.vx = Math.abs(p.vx) <= f ? 0 : p.vx - Math.sign(p.vx) * f;
    } else {
      p.vx *= 1 - 1.5 * dt;
    }

    p.coyote = p.onGround ? COYOTE : p.coyote - dt;
    p.buffer = input.jumpPressed ? JUMP_BUFFER : p.buffer - dt;
    if (p.buffer > 0 && p.coyote > 0) {
      p.vy = -JUMP_V;
      p.buffer = 0;
      p.coyote = 0;
      p.jumping = true;
      p.sx = 0.75; p.sy = 1.3;
      sound.play('jump');
      dust(p.x + p.w / 2, p.y + p.h, 4);
    }
    // Salto variable: soltar el botón corta la subida.
    if (p.jumping && (p.vy >= 0 || !input.jump)) {
      if (p.vy < 0) p.vy *= 0.45;
      p.jumping = false;
    }

    p.vy = Math.min(p.vy + GRAVITY * dt, MAX_FALL);
    const wasGround = p.onGround;
    const fallSpeed = p.vy;
    moveBody(p, dt);
    if (p.onGround && !wasGround && fallSpeed > 200) {
      p.sx = 1.25; p.sy = 0.75;
      dust(p.x + p.w / 2, p.y + p.h, 3);
    }
    if (p.bumped) p.jumping = false;

    // Recuperar la forma (squash & stretch)
    p.sx += (1 - p.sx) * Math.min(1, dt * 14);
    p.sy += (1 - p.sy) * Math.min(1, dt * 14);

    // Peligros
    if (p.y > ROWS * T + 24 || touchesSpikes(p)) { die(); return; }

    // Monedas
    for (const c of coins) {
      if (!c.taken && overlap(p, c)) {
        c.taken = true;
        sound.play('coin');
        burst(c.x + 5, c.y + 5, '#ffd84a', 8);
        updateHud();
      }
    }
    // Resortes
    for (const s of springs) {
      if (p.vy >= 0 && overlap(p, s) && p.y + p.h <= s.y + 8) {
        p.vy = -SPRING_V;
        p.jumping = false;
        p.y = s.y - p.h;
        p.sx = 0.7; p.sy = 1.4;
        s.t = 0.3;
        sound.play('spring');
        haptic('MEDIUM');
      }
    }
    // Puntos de control
    for (const cp of checkpoints) {
      if (!cp.on && overlap(p, cp)) {
        cp.on = true;
        respawnPoint = { x: cp.x - 2, y: cp.y + 18 };
        sound.play('check');
        burst(cp.x + 4, cp.y + 4, '#7dffa0', 12);
      }
    }
    // Meta
    if (goal && overlap(p, goal)) win();
  }

  function updateEnemies(dt) {
    for (const e of enemies) {
      if (!e.alive) { e.squashT -= dt; continue; }
      e.vx = e.dir * ENEMY_V;
      e.vy = Math.min(e.vy + GRAVITY * dt, MAX_FALL);
      const hit = moveBody(e, dt);
      if (hit) e.dir *= -1;
      else if (e.onGround) {
        // Dar la vuelta en bordes y antes de pinchos
        const fx = e.dir > 0 ? e.x + e.w + 1 : e.x - 1;
        const tx = Math.floor(fx / T);
        const below = Math.floor((e.y + e.h + 1) / T);
        const at = Math.floor((e.y + e.h - 1) / T);
        if ((!isSolid(tx, below) && !isOneWay(tx, below)) || tileAt(tx, at) === '^') e.dir *= -1;
      }
      if (e.y > ROWS * T + 40) e.alive = false;

      const p = player;
      if (!p.dead && state === 'playing' && overlap(p, e)) {
        if (p.vy > 0 && p.y + p.h - e.y < 9) {
          e.alive = false;
          e.squashT = 0.5;
          p.vy = input.jump ? -JUMP_V : -STOMP_V;
          p.jumping = input.jump;
          sound.play('stomp');
          haptic('LIGHT');
          burst(e.x + 7, e.y + 6, '#b07cff', 10);
        } else {
          die();
        }
      }
    }
  }

  function die() {
    const p = player;
    if (p.dead) return;
    p.dead = true;
    p.deadT = 1.0;
    p.vy = -300;
    p.vx = 0;
    deaths++;
    shake = 0.25;
    sound.play('die');
    haptic('HEAVY');
    burst(p.x + 6, p.y + 7, '#5ad16b', 14);
    updateHud();
  }

  function win() {
    if (state !== 'playing') return;
    state = 'won';
    wonT = 0;
    sound.play('win');
    haptic('MEDIUM');
    for (let i = 0; i < 4; i++) burst(goal.x + 4, goal.y + 4, ['#ffd84a', '#ff6b8b', '#7dffa0', '#6bc7ff'][i], 10);

    const total = coins.length;
    const got = coins.filter((c) => c.taken).length;
    const stars = 1 + (got === total ? 1 : 0) + (deaths === 0 ? 1 : 0);
    const prev = save.best[levelIndex] || { stars: 0, coins: 0, time: Infinity };
    save.best[levelIndex] = {
      stars: Math.max(prev.stars, stars),
      coins: Math.max(prev.coins, got),
      time: Math.min(prev.time == null ? Infinity : prev.time, +levelTime.toFixed(1)),
    };
    save.unlocked = Math.max(save.unlocked, Math.min(levelIndex + 1, LEVELS.length - 1));
    persist();

    const last = levelIndex === LEVELS.length - 1;
    $('#win-title').textContent = last ? '¡Llegaste a la cima!' : '¡Nivel completado!';
    $('#win-stars').innerHTML = [0, 1, 2].map((i) => `<span class="${i < stars ? '' : 'off'}">★</span>`).join('');
    $('#win-stats').textContent = `Monedas ${got}/${total} · Tiempo ${levelTime.toFixed(1)}s · Caídas ${deaths}`;
    $('#btn-next').classList.toggle('hidden', last);
    setTimeout(() => { if (state === 'won') { showScreen('win'); setGameUi(false); } }, 900);
  }

  // ---------- Partículas ----------
  function burst(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 40 + Math.random() * 110;
      particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60, life: 0.6, max: 0.6, color, size: 2 + Math.random() * 2 });
    }
  }
  function dust(x, y, n) {
    for (let i = 0; i < n; i++) {
      particles.push({ x: x + (Math.random() - 0.5) * 8, y, vx: (Math.random() - 0.5) * 60, vy: -Math.random() * 40, life: 0.35, max: 0.35, color: 'rgba(255,255,255,0.8)', size: 2 + Math.random() * 2, nograv: true });
    }
  }
  function updateParticles(dt) {
    for (const q of particles) {
      q.life -= dt;
      if (!q.nograv) q.vy += 500 * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
    }
    particles = particles.filter((q) => q.life > 0);
  }

  // ---------- Bucle ----------
  function step(dt) {
    readInput();
    if (state === 'playing') {
      levelTime += dt;
      updatePlayer(dt);
    } else if (state === 'won') {
      wonT += dt;
      player.vx *= 0.9;
      player.vy = Math.min(player.vy + GRAVITY * dt, MAX_FALL);
      moveBody(player, dt);
    }
    updateEnemies(dt);
    for (const s of springs) s.t = Math.max(0, s.t - dt);
    updateParticles(dt);
    shake = Math.max(0, shake - dt);

    // Cámara
    const maxX = Math.max(0, W * T - viewW);
    if (state === 'menu') {
      cam.x = (Math.sin(clock * 0.08 - Math.PI / 2) * 0.5 + 0.5) * maxX;
    } else {
      const target = player.x + player.w / 2 - viewW * 0.42 + player.face * 24;
      cam.x += (target - cam.x) * Math.min(1, dt * 5);
      cam.x = clamp(cam.x, 0, maxX);
    }
    if (W * T < viewW) cam.x = (W * T - viewW) / 2;
  }

  let last = performance.now();
  let acc = 0;
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    clock += dt;
    if (state === 'playing' && window.innerHeight > window.innerWidth && isTouch) pause();
    if (state !== 'paused') {
      acc += dt;
      while (acc >= STEP) {
        step(STEP);
        acc -= STEP;
        input.jumpPressed = false;
      }
    }
    if (state === 'playing') updateHud();
    draw();
    requestAnimationFrame(frame);
  }

  // ---------- Dibujo ----------
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawBackground() {
    const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    g.addColorStop(0, theme.sky[0]);
    g.addColorStop(1, theme.sky[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, viewW, VIEW_H);

    if (theme.deco === 'stars') {
      for (let i = 0; i < 70; i++) {
        const x = ((hash(i, 1) * 900 - cam.x * 0.05) % 900 + 900) % 900;
        if (x > viewW) continue;
        ctx.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(clock * 1.5 + i));
        ctx.fillStyle = '#fff';
        ctx.fillRect(x, hash(i, 2) * VIEW_H * 0.6, 1.5, 1.5);
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#fff6c9';
      ctx.beginPath(); ctx.arc(viewW * 0.8 - cam.x * 0.02, 40, 14, 0, Math.PI * 2); ctx.fill();
    } else if (theme.deco === 'clouds') {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const span = viewW + 200;
        const x = ((hash(i, 7) * span - cam.x * 0.15 - clock * 4) % span + span) % span - 100;
        const y = 20 + hash(i, 9) * 60;
        const s = 0.7 + hash(i, 3) * 0.6;
        // Un solo trazo por nube para que las partes no se superpongan con transparencia
        ctx.moveTo(x + 12 * s, y);
        ctx.arc(x, y, 12 * s, 0, Math.PI * 2);
        ctx.moveTo(x + 28 * s, y - 6 * s);
        ctx.arc(x + 14 * s, y - 6 * s, 14 * s, 0, Math.PI * 2);
        ctx.moveTo(x + 41 * s, y);
        ctx.arc(x + 30 * s, y, 11 * s, 0, Math.PI * 2);
        ctx.rect(x, y, 30 * s, 11 * s);
      }
      ctx.fill('nonzero');
    }

    const hills = (par, base, amp, color) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, VIEW_H);
      for (let x = 0; x <= viewW + 8; x += 8) {
        const wx = x + cam.x * par;
        ctx.lineTo(x, base + Math.sin(wx * 0.013) * amp + Math.sin(wx * 0.037) * amp * 0.4);
      }
      ctx.lineTo(viewW, VIEW_H);
      ctx.fill();
    };
    hills(0.2, 140, 22, theme.far);
    hills(0.45, 170, 16, theme.near);

    if (theme.deco === 'cave') {
      ctx.fillStyle = theme.far;
      for (let i = -1; i < viewW / 40 + 2; i++) {
        const wx = Math.floor(cam.x * 0.3 / 40) + i;
        const x = wx * 40 - cam.x * 0.3;
        const h = 20 + hash(wx, 4) * 50;
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 20, h); ctx.lineTo(x + 40, 0); ctx.fill();
      }
    }
  }

  function drawTiles() {
    const o = 1 / scale;  // pequeño solapamiento para evitar líneas entre tiles
    const c0 = Math.max(0, Math.floor(cam.x / T) - 1);
    const c1 = Math.min(W - 1, Math.ceil((cam.x + viewW) / T) + 1);
    for (let y = 0; y < ROWS; y++) {
      for (let x = c0; x <= c1; x++) {
        const c = grid[y][x];
        if (c === ' ') continue;
        const px = x * T;
        const py = y * T;
        if (c === '#') {
          ctx.fillStyle = theme.dirt;
          ctx.fillRect(px, py, T + o, T + o);
          ctx.fillStyle = theme.dirtDark;
          if (hash(x, y) > 0.5) ctx.fillRect(px + 3 + hash(y, x) * 8, py + 6 + hash(x + 1, y) * 6, 3, 2);
          if (hash(x, y + 9) > 0.6) ctx.fillRect(px + 9, py + 3, 2, 2);
          const above = tileAt(x, y - 1);
          if (above !== '#' && above !== '=') {
            ctx.fillStyle = theme.grassDark;
            ctx.fillRect(px, py, T + o, 6);
            ctx.fillStyle = theme.grass;
            ctx.fillRect(px, py, T + o, 4);
            ctx.fillStyle = theme.grassDark;
            for (let i = 0; i < 4; i++) ctx.fillRect(px + i * 4 + 1, py + 6, 2, hash(x * 4 + i, y) > 0.5 ? 2 : 1);
          }
          if (!isSolid(x - 1, y) && tileAt(x - 1, y) !== '#') { ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(px, py, 2, T); }
        } else if (c === '=') {
          ctx.fillStyle = theme.brick;
          ctx.fillRect(px, py, T + o, T + o);
          ctx.fillStyle = theme.brickLine;
          ctx.fillRect(px, py + 7, T + o, 2);
          ctx.fillRect(px, py + 15, T + o, 1);
          ctx.fillRect(px + 7, py, 2, 7);
          ctx.fillRect(px + ((x + y) % 2 ? 0 : 15), py + 9, 1, 6);
          ctx.fillStyle = 'rgba(255,255,255,0.18)';
          ctx.fillRect(px, py, T + o, 1);
        } else if (c === '-') {
          ctx.fillStyle = theme.plank;
          ctx.fillRect(px, py, T + o, 5);
          ctx.fillStyle = 'rgba(0,0,0,0.25)';
          ctx.fillRect(px, py + 4, T + o, 2);
          ctx.fillRect(px + 7, py + 5, 2, 3);
          ctx.fillStyle = 'rgba(255,255,255,0.25)';
          ctx.fillRect(px, py, T + o, 1);
        } else if (c === '^') {
          for (let i = 0; i < 2; i++) {
            const sx = px + i * 8;
            ctx.fillStyle = '#d9dde8';
            ctx.beginPath(); ctx.moveTo(sx, py + 16); ctx.lineTo(sx + 4, py + 6); ctx.lineTo(sx + 8, py + 16); ctx.fill();
            ctx.fillStyle = '#8f95a8';
            ctx.beginPath(); ctx.moveTo(sx + 4, py + 6); ctx.lineTo(sx + 8, py + 16); ctx.lineTo(sx + 4, py + 16); ctx.fill();
          }
        }
      }
    }
  }

  function drawEntities() {
    const visible = (x, w = 16) => x + w > cam.x - 8 && x < cam.x + viewW + 8;

    for (const cp of checkpoints) {
      if (!visible(cp.x)) continue;
      ctx.fillStyle = '#e8e8f0';
      ctx.fillRect(cp.x + 3, cp.y + 2, 2, 30);
      ctx.fillStyle = cp.on ? '#4fe07a' : '#9aa0b5';
      const wave = cp.on ? Math.sin(clock * 8) * 1.5 : 0;
      ctx.beginPath(); ctx.moveTo(cp.x + 5, cp.y + 2); ctx.lineTo(cp.x + 15, cp.y + 6 + wave); ctx.lineTo(cp.x + 5, cp.y + 10); ctx.fill();
    }

    if (goal && visible(goal.x, 24)) {
      ctx.fillStyle = '#f0f0f8';
      ctx.fillRect(goal.x + 3, goal.y - 4, 2, 36);
      ctx.fillStyle = '#ffd84a';
      ctx.beginPath(); ctx.arc(goal.x + 4, goal.y - 5, 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ff5a7a';
      ctx.beginPath();
      ctx.moveTo(goal.x + 5, goal.y - 2);
      for (let i = 0; i <= 6; i++) ctx.lineTo(goal.x + 5 + i * 3, goal.y - 2 + Math.sin(clock * 6 - i * 0.8) * 1.5);
      for (let i = 6; i >= 0; i--) ctx.lineTo(goal.x + 5 + i * 3, goal.y + 10 + Math.sin(clock * 6 - i * 0.8) * 1.5);
      ctx.fill();
    }

    for (const s of springs) {
      if (!visible(s.x)) continue;
      const comp = s.t > 0 ? Math.sin((s.t / 0.3) * Math.PI) * 4 : 0;
      ctx.fillStyle = '#555b70';
      ctx.fillRect(s.x, s.y + 6, 12, 2);
      ctx.strokeStyle = '#c8ccd8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const topY = s.y + 1 - (s.t > 0 ? 3 - comp : 0);
      for (let i = 0; i <= 4; i++) ctx.lineTo(s.x + (i % 2 ? 9 : 3), s.y + 6 - (i / 4) * (s.y + 6 - topY - 2));
      ctx.stroke();
      ctx.fillStyle = '#ff5a5a';
      ctx.fillRect(s.x - 1, topY, 14, 3);
    }

    for (const c of coins) {
      if (c.taken || !visible(c.x)) continue;
      const w = Math.abs(Math.cos(clock * 4 + c.x * 0.05)) * 4.5 + 0.8;
      const cy = c.y + 5 + Math.sin(clock * 3 + c.x) * 1;
      ctx.fillStyle = '#d99a12';
      ctx.beginPath(); ctx.ellipse(c.x + 5, cy, w, 5.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffd84a';
      ctx.beginPath(); ctx.ellipse(c.x + 5, cy, Math.max(0.5, w - 1.2), 4.5, 0, 0, Math.PI * 2); ctx.fill();
      if (w > 2.5) { ctx.fillStyle = '#fff3b0'; ctx.fillRect(c.x + 4, cy - 3, 1, 4); }
    }

    for (const e of enemies) {
      if (!visible(e.x)) continue;
      if (!e.alive) {
        if (e.squashT > 0) {
          ctx.globalAlpha = Math.min(1, e.squashT * 3);
          ctx.fillStyle = '#8a5ad6';
          roundRect(e.x - 1, e.y + 8, 16, 4, 2); ctx.fill();
          ctx.globalAlpha = 1;
        }
        continue;
      }
      const bob = Math.abs(Math.sin(clock * 10 + e.x)) * 1;
      ctx.fillStyle = '#5b3a99';
      const foot = Math.sin(clock * 12 + e.x) > 0;
      ctx.fillRect(e.x + (foot ? 2 : 3), e.y + 10, 3, 2);
      ctx.fillRect(e.x + (foot ? 10 : 9), e.y + 10, 3, 2);
      ctx.fillStyle = '#8a5ad6';
      roundRect(e.x, e.y + 1 - bob, 14, 10, 5); ctx.fill();
      ctx.fillStyle = '#a77ef0';
      ctx.fillRect(e.x + 3, e.y + 2 - bob, 5, 2);
      const ex = e.dir > 0 ? 1 : -1;
      ctx.fillStyle = '#fff';
      ctx.fillRect(e.x + 4 + ex, e.y + 4 - bob, 3, 3);
      ctx.fillRect(e.x + 8 + ex, e.y + 4 - bob, 3, 3);
      ctx.fillStyle = '#1b1030';
      ctx.fillRect(e.x + 5 + ex * 1.5, e.y + 5 - bob, 1.5, 2);
      ctx.fillRect(e.x + 9 + ex * 1.5, e.y + 5 - bob, 1.5, 2);
      ctx.fillStyle = '#5b3a99';
      ctx.fillRect(e.x + 3 + ex, e.y + 3 - bob, 4, 1);
      ctx.fillRect(e.x + 8 + ex, e.y + 3 - bob, 4, 1);
    }
  }

  function drawPlayer() {
    const p = player;
    if (state === 'menu') return;
    const cx = p.x + p.w / 2;
    const by = p.y + p.h;
    const w = 14 * p.sx;
    const h = 14 * p.sy;
    ctx.save();
    ctx.translate(cx, by - h / 2);
    if (p.dead) ctx.rotate((1 - p.deadT) * 8 * p.face);

    // sombra del cuerpo
    ctx.fillStyle = '#2f8f3f';
    roundRect(-w / 2, -h / 2 + 1, w, h, 5); ctx.fill();
    ctx.fillStyle = '#5ad16b';
    roundRect(-w / 2, -h / 2, w, h - 1.5, 5); ctx.fill();
    ctx.fillStyle = '#8af09a';
    ctx.fillRect(-w / 2 + 3, -h / 2 + 2, 3, 2);

    // ojos
    const f = p.face;
    const look = f * 1.5;
    const blinking = (clock % 3.2) < 0.12;
    if (p.dead) {
      ctx.strokeStyle = '#163a1c';
      ctx.lineWidth = 1;
      for (const ox of [-3, 3]) {
        ctx.beginPath();
        ctx.moveTo(ox + look - 1.5, -3.5); ctx.lineTo(ox + look + 1.5, -0.5);
        ctx.moveTo(ox + look + 1.5, -3.5); ctx.lineTo(ox + look - 1.5, -0.5);
        ctx.stroke();
      }
    } else {
      for (const ox of [-3, 3]) {
        ctx.fillStyle = '#fff';
        ctx.fillRect(ox + look - 1.5, -4, 3, blinking ? 1 : 4);
        if (!blinking) {
          ctx.fillStyle = '#163a1c';
          ctx.fillRect(ox + look + (f > 0 ? 0 : -1), -3 + (p.vy > 100 ? 1 : p.vy < -100 ? -1 : 0), 1.5, 2);
        }
      }
      // mejillas
      ctx.fillStyle = 'rgba(255,120,140,0.55)';
      ctx.fillRect(-6 + look, 1, 2, 1);
      ctx.fillRect(5 + look, 1, 2, 1);
    }
    ctx.restore();
  }

  function drawParticles() {
    for (const q of particles) {
      ctx.globalAlpha = Math.max(0, q.life / q.max);
      ctx.fillStyle = q.color;
      ctx.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size);
    }
    ctx.globalAlpha = 1;
  }

  function draw() {
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    drawBackground();
    const sx = shake > 0 ? (Math.random() - 0.5) * 6 * shake * 4 : 0;
    const sy = shake > 0 ? (Math.random() - 0.5) * 6 * shake * 4 : 0;
    ctx.save();
    ctx.translate(-Math.round(cam.x * scale) / scale + sx, sy);
    drawTiles();
    drawEntities();
    drawPlayer();
    drawParticles();
    ctx.restore();
  }

  // ---------- Interfaz ----------
  const screens = ['menu', 'levels', 'pause', 'win'];
  function showScreen(name) {
    for (const s of screens) $(`#screen-${s}`).classList.toggle('hidden', s !== name);
  }
  function setGameUi(on) {
    $('#hud').classList.toggle('hidden', !on);
    $('#touch').classList.toggle('hidden', !on || !isTouch);
    if (!on) { pointers.clear(); refreshTouch(); }
  }

  let hudCache = '';
  function updateHud(force) {
    const got = coins.filter((c) => c.taken).length;
    const txt = `${levelIndex}|${got}|${Math.floor(levelTime * 10)}`;
    if (!force && txt === hudCache) return;
    hudCache = txt;
    $('#hud-level').textContent = `${levelIndex + 1}. ${LEVELS[levelIndex].name}`;
    $('#hud-coins').textContent = `${got}/${coins.length}`;
    $('#hud-time').textContent = `${levelTime.toFixed(1)}s`;
  }

  function startLevel(i) {
    sound.unlock();
    loadLevel(i);
    state = 'playing';
    showScreen(null);
    setGameUi(true);
  }
  function pause() {
    if (state !== 'playing') return;
    state = 'paused';
    showScreen('pause');
    setGameUi(false);
  }
  function resume() {
    if (state !== 'paused') return;
    state = 'playing';
    last = performance.now();
    showScreen(null);
    setGameUi(true);
  }
  function goMenu() {
    state = 'menu';
    loadLevel(Math.min(save.unlocked, LEVELS.length - 1));
    showScreen('menu');
    setGameUi(false);
  }
  function openLevels() {
    const gridEl = $('#level-grid');
    gridEl.innerHTML = '';
    LEVELS.forEach((lv, i) => {
      const b = document.createElement('button');
      const best = save.best[i];
      b.className = 'level-btn' + (best ? ' done' : '');
      b.disabled = i > save.unlocked;
      const stars = best ? best.stars : 0;
      b.innerHTML = `${i + 1}<small>${b.disabled ? '🔒' : '★'.repeat(stars) + '☆'.repeat(3 - stars)}</small>`;
      b.title = lv.name;
      b.addEventListener('click', () => startLevel(i));
      gridEl.appendChild(b);
    });
    if (state === 'won' || state === 'paused') state = 'menu';
    showScreen('levels');
    setGameUi(false);
  }
  function refreshSoundBtn() { $('#btn-sound').textContent = `Sonido: ${save.sound ? 'sí' : 'no'}`; }

  $('#btn-play').addEventListener('click', () => startLevel(Math.min(save.unlocked, LEVELS.length - 1)));
  $('#btn-levels').addEventListener('click', openLevels);
  $('#btn-sound').addEventListener('click', () => { save.sound = !save.sound; persist(); refreshSoundBtn(); sound.unlock(); sound.play('coin'); });
  $('#btn-pause').addEventListener('click', pause);
  $('#btn-resume').addEventListener('click', resume);
  $('#btn-restart').addEventListener('click', () => startLevel(levelIndex));
  $('#btn-next').addEventListener('click', () => startLevel(Math.min(levelIndex + 1, LEVELS.length - 1)));
  $('#btn-again').addEventListener('click', () => startLevel(levelIndex));
  document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => (b.dataset.go === 'menu' ? goMenu() : openLevels())));
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

  refreshSoundBtn();
  goMenu();
  requestAnimationFrame(frame);

  // Acceso para pruebas automáticas
  window.__brinco = { get state() { return state; }, player, input, keys, startLevel, get levelIndex() { return levelIndex; }, get deaths() { return deaths; }, get coins() { return coins; }, save };
})();
