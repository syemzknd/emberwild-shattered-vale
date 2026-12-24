// Emberwild — The Shattered Vale.
// Game state, input, the quest line, combat, and the frame loop.
// The world grows in world.js, pictures are painted in render.js,
// and every sound is synthesized in audio.js.

import { WORLD, VILLAGE, BEACON, RUINS, LAKE, VILLAGERS, generateWorld, isBlocked } from './world.js';
import {
  paintTerrain, paintMinimapBase, drawMinimap, drawTree, drawRock, drawHouse,
  drawBeacon, drawRuins, drawCharacter, drawWisp, drawPickup, drawLamp,
  nightAmount, dayTint,
} from './render.js';
import { SoundBank } from './audio.js';
import { clamp, lerp, dist2 } from './rng.js';

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const minimapCtx = document.getElementById('minimap').getContext('2d');
const el = (id) => document.getElementById(id);
const sound = new SoundBank();
const terrain = paintTerrain();
const minimapBase = paintMinimapBase();

let viewW = 0;
let viewH = 0;
function resize() {
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  canvas.width = viewW;
  canvas.height = viewH;
}
window.addEventListener('resize', resize);
resize();

const SHARDS_NEEDED = 8;
const WISPS_NEEDED = 5;

function freshState() {
  const world = generateWorld();
  return {
    mode: 'title', // title | playing | dialogue | paused | won | lost
    time: 0,
    dayT: 0.34,
    weather: 'clear',
    weatherT: 75,
    world,
    player: {
      x: VILLAGE.x - 170, y: VILLAGE.y + 310, color: '#2e4a7d', name: null,
      hp: 100, maxHp: 100, stamina: 100, level: 1, xp: 0,
      facing: 1, aim: 0, moving: false, swingT: 0, attackCd: 0,
      dashT: 0, dashCd: 0, hurtT: 0, phase: 0, sword: true,
    },
    npcs: VILLAGERS.map((v, i) => ({
      ...v, x: VILLAGE.x + v.dx, y: VILLAGE.y + v.dy,
      homeX: VILLAGE.x + v.dx, homeY: VILLAGE.y + v.dy,
      tx: VILLAGE.x + v.dx, ty: VILLAGE.y + v.dy,
      waitT: i * 1.7, moving: false, facing: 1, phase: i * 1.3,
      marker: Boolean(v.elder),
    })),
    wisps: world.wispSpawns.map((s, i) => ({
      x: s.x, y: s.y, hp: 34, maxHp: 34, phase: i * 1.71,
      hurtT: 0, touchCd: 0, wanderA: i * 2.4, kx: 0, ky: 0,
    })),
    quest: 0, // 0 talk to elder, 1 shards + wisps, 2 relight, 3 done
    shards: 0,
    wispsDown: 0,
    herbs: 0,
    coins: 0,
    beaconLit: false,
    dialogue: null,
    toastT: 0,
    shake: 0,
    floaters: [],
    rain: Array.from({ length: 170 }, (_, i) => ({
      x: (i * 613) % 1600, y: (i * 389) % 1000, v: 620 + (i % 7) * 60,
    })),
    fireflies: Array.from({ length: 46 }, (_, i) => ({
      x: (i * 977) % WORLD.w, y: (i * 557) % WORLD.h, phase: i * 1.37,
    })),
    questTarget: { x: VILLAGE.x - 40, y: VILLAGE.y - 120 },
    cam: { x: VILLAGE.x, y: VILLAGE.y },
    birdT: 4,
  };
}

let G = freshState();
const keys = {};
const mouse = { x: 0, y: 0, down: false };

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  keys[key] = true;
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
  if (key === 'm') {
    sound.ensure();
    toast(sound.toggleMute() ? 'Sound off' : 'Sound on');
  }
  if ((key === 'escape' || key === 'p') && (G.mode === 'playing' || G.mode === 'paused')) {
    G.mode = G.mode === 'playing' ? 'paused' : 'playing';
    toast(G.mode === 'paused' ? 'Paused — Esc to resume' : 'Onward');
  }
  if (key === 'e') interact();
  if (key === ' ') attack();
  if (key === 'f') dash();
});
window.addEventListener('keyup', (event) => { keys[event.key.toLowerCase()] = false; });
canvas.addEventListener('mousemove', (event) => { mouse.x = event.clientX; mouse.y = event.clientY; });
canvas.addEventListener('mousedown', (event) => {
  mouse.x = event.clientX;
  mouse.y = event.clientY;
  sound.ensure();
  attack();
});

el('begin-button').addEventListener('click', () => {
  sound.ensure();
  el('start-screen').classList.add('hidden');
  G.mode = 'playing';
  toast('Speak with Elder Maren ✦');
});
el('again-button').addEventListener('click', () => {
  const keepMode = 'playing';
  G = freshState();
  G.mode = keepMode;
  el('end-screen').classList.add('hidden');
  el('start-screen').classList.add('hidden');
  updateHud();
});

function toast(text) {
  const node = el('toast');
  node.textContent = text;
  node.style.opacity = '1';
  G.toastT = 3.2;
}

function floater(x, y, text, color = '#ffe9b0') {
  G.floaters.push({ x, y, text, color, t: 0 });
}

function gainXp(amount) {
  const p = G.player;
  p.xp += amount;
  while (p.xp >= 100) {
    p.xp -= 100;
    p.level += 1;
    p.maxHp += 12;
    p.hp = p.maxHp;
    sound.levelUp();
    floater(p.x, p.y - 80, `Level ${p.level}!`, '#c9b8ff');
    toast(`Level ${p.level} — vitality restored`);
  }
}

function questText() {
  if (G.quest === 0) return ['The Shattered Vale', 'Speak with Elder Maren in the village (follow the ✦ marker).'];
  if (G.quest === 1) {
    return ['Gather the Ember Shards',
      `Shards ${G.shards}/${SHARDS_NEEDED} · Shadow wisps defeated ${G.wispsDown}/${WISPS_NEEDED}. ` +
      'The minimap glints where shards fell; routes lead to every landmark.'];
  }
  if (G.quest === 2) return ['Relight the Beacon', 'Climb north to the Ember Beacon and press E. The vale is holding its breath.'];
  return ['Dawn Returns', 'The beacon burns again. The vale is free to roam.'];
}

function refreshQuestTarget() {
  if (G.quest === 0) {
    const elder = G.npcs.find((n) => n.elder);
    G.questTarget = { x: elder.x, y: elder.y };
  } else if (G.quest === 1) {
    const next = G.world.pickups.find((p) => p.kind === 'shard' && !p.taken);
    G.questTarget = next ? { x: next.x, y: next.y } : { x: BEACON.x, y: BEACON.y };
  } else {
    G.questTarget = { x: BEACON.x, y: BEACON.y };
  }
}

function checkQuestProgress() {
  if (G.quest === 1 && G.shards >= SHARDS_NEEDED && G.wispsDown >= WISPS_NEEDED) {
    G.quest = 2;
    sound.quest();
    toast('The shards sing together — relight the Beacon!');
  }
  refreshQuestTarget();
  updateHud();
}

function nearestNpc(maxDist = 96) {
  let best = null;
  let bestD = maxDist * maxDist;
  for (const npc of G.npcs) {
    const d = dist2(G.player.x, G.player.y, npc.x, npc.y);
    if (d < bestD) { best = npc; bestD = d; }
  }
  return best;
}

function nearBeacon() {
  return dist2(G.player.x, G.player.y, BEACON.x, BEACON.y + 90) < 150 ** 2;
}

function interact() {
  if (G.mode === 'dialogue') { advanceDialogue(); return; }
  if (G.mode !== 'playing') return;
  sound.ensure();
  if (G.quest === 2 && nearBeacon()) { relightBeacon(); return; }
  const npc = nearestNpc();
  if (npc) {
    G.dialogue = { npc, line: 0 };
    G.mode = 'dialogue';
    el('dialogue-name').textContent = npc.name;
    el('dialogue-text').textContent = npc.lines[0];
    el('dialogue').style.display = 'block';
  }
}

function advanceDialogue() {
  const talk = G.dialogue;
  if (!talk) return;
  talk.line += 1;
  if (talk.line < talk.npc.lines.length) {
    el('dialogue-text').textContent = talk.npc.lines[talk.line];
    return;
  }
  el('dialogue').style.display = 'none';
  G.dialogue = null;
  G.mode = 'playing';
  if (talk.npc.elder && G.quest === 0) {
    G.quest = 1;
    talk.npc.marker = false;
    sound.quest();
    toast('Quest: gather 8 shards, defeat 5 wisps');
    checkQuestProgress();
  }
}

function relightBeacon() {
  G.beaconLit = true;
  G.quest = 3;
  G.mode = 'won';
  sound.beacon();
  el('end-title').textContent = 'DAWN RETURNS';
  el('end-tagline').textContent = 'THE BEACON BURNS AGAIN';
  el('end-text').textContent =
    `Eight shards, ${G.wispsDown} wisps scattered, ${G.coins} coins in your pouch — ` +
    'and light over the vale once more. The village windows answer the Beacon tonight.';
  el('end-screen').classList.remove('hidden');
  checkQuestProgress();
}

function attack() {
  if (G.mode !== 'playing') return;
  const p = G.player;
  if (p.attackCd > 0) return;
  sound.ensure();
  p.attackCd = 0.34;
  p.swingT = 0.22;
  sound.swing();
  for (const wisp of G.wisps) {
    if (wisp.hp <= 0) continue;
    const d = Math.sqrt(dist2(p.x, p.y, wisp.x, wisp.y));
    if (d > 104) continue;
    let diff = Math.atan2(wisp.y - p.y, wisp.x - p.x) - p.aim;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) > 1.25) continue;
    const damage = 12 + p.level * 2;
    wisp.hp -= damage;
    wisp.hurtT = 0.25;
    wisp.kx += Math.cos(p.aim) * 260;
    wisp.ky += Math.sin(p.aim) * 260;
    sound.hit();
    floater(wisp.x, wisp.y - 70, `-${damage}`, '#ffb0b8');
    if (wisp.hp <= 0) {
      G.wispsDown += 1;
      gainXp(26);
      floater(wisp.x, wisp.y - 96, 'Wisp scattered!', '#c9b8ff');
      if (G.quest === 1) toast(`Shadow wisps defeated ${Math.min(G.wispsDown, WISPS_NEEDED)}/${WISPS_NEEDED}`);
      checkQuestProgress();
    }
  }
}

function dash() {
  if (G.mode !== 'playing') return;
  const p = G.player;
  if (p.dashCd > 0 || p.stamina < 18) return;
  p.dashT = 0.18;
  p.dashCd = 0.7;
  p.stamina -= 18;
  p.hurtT = Math.max(p.hurtT, 0.22);
  sound.ensure();
  sound.dash();
}

function moveActor(actor, dx, dy) {
  const nx = actor.x + dx;
  const ny = actor.y + dy;
  if (!isBlocked(G.world, nx, actor.y)) actor.x = nx;
  if (!isBlocked(G.world, actor.x, ny)) actor.y = ny;
}

function updatePlayer(dt) {
  const p = G.player;
  let ix = 0;
  let iy = 0;
  if (keys['a'] || keys['arrowleft']) ix -= 1;
  if (keys['d'] || keys['arrowright']) ix += 1;
  if (keys['w'] || keys['arrowup']) iy -= 1;
  if (keys['s'] || keys['arrowdown']) iy += 1;
  const len = Math.hypot(ix, iy) || 1;
  ix /= len;
  iy /= len;
  const running = (keys['shift']) && p.stamina > 1 && (ix !== 0 || iy !== 0);
  let speed = running ? 335 : 218;
  if (p.dashT > 0) speed = 760;
  p.moving = ix !== 0 || iy !== 0;
  if (p.moving) {
    if (p.dashT <= 0) p.aim = Math.atan2(iy, ix);
    p.facing = ix < 0 ? -1 : ix > 0 ? 1 : p.facing;
    moveActor(p, ix * speed * dt, iy * speed * dt);
  } else if (p.dashT > 0) {
    moveActor(p, Math.cos(p.aim) * speed * dt, Math.sin(p.aim) * speed * dt);
  }
  if (running) p.stamina = Math.max(0, p.stamina - 26 * dt);
  else p.stamina = Math.min(100, p.stamina + 17 * dt);
  p.attackCd = Math.max(0, p.attackCd - dt);
  p.swingT = Math.max(0, p.swingT - dt);
  p.dashT = Math.max(0, p.dashT - dt);
  p.dashCd = Math.max(0, p.dashCd - dt);
  p.hurtT = Math.max(0, p.hurtT - dt);
  // Mouse aim wins while the cursor is away from the hero.
  const screenX = p.x - G.cam.x + viewW / 2;
  const screenY = p.y - G.cam.y + viewH / 2;
  if (Math.hypot(mouse.x - screenX, mouse.y - screenY) > 60) {
    p.aim = Math.atan2(mouse.y - screenY, mouse.x - screenX);
  }
}

function updateNpcs(dt) {
  for (const npc of G.npcs) {
    npc.waitT -= dt;
    const d = Math.hypot(npc.tx - npc.x, npc.ty - npc.y);
    if (d < 8) {
      npc.moving = false;
      if (npc.waitT <= 0) {
        npc.waitT = 2.5 + Math.random() * 4;
        npc.tx = npc.homeX + (Math.random() - 0.5) * 260;
        npc.ty = npc.homeY + (Math.random() - 0.5) * 200;
      }
    } else {
      npc.moving = true;
      npc.facing = npc.tx < npc.x ? -1 : 1;
      npc.x += ((npc.tx - npc.x) / d) * 52 * dt;
      npc.y += ((npc.ty - npc.y) / d) * 52 * dt;
    }
  }
}

function updateWisps(dt) {
  const p = G.player;
  const night = nightAmount(G.dayT);
  for (const wisp of G.wisps) {
    if (wisp.hp <= 0) continue;
    wisp.hurtT = Math.max(0, wisp.hurtT - dt);
    wisp.touchCd = Math.max(0, wisp.touchCd - dt);
    const d = Math.sqrt(dist2(p.x, p.y, wisp.x, wisp.y));
    const sense = 330 + night * 230;
    let vx = wisp.kx;
    let vy = wisp.ky;
    wisp.kx *= Math.pow(0.0015, dt);
    wisp.ky *= Math.pow(0.0015, dt);
    if (d < sense && G.mode === 'playing' && !G.shotMode) {
      const speed = 92 + night * 46;
      vx += ((p.x - wisp.x) / Math.max(d, 1)) * speed;
      vy += ((p.y - wisp.y) / Math.max(d, 1)) * speed;
    } else {
      wisp.wanderA += dt * 0.35;
      vx += Math.cos(wisp.wanderA + wisp.phase) * 34;
      vy += Math.sin(wisp.wanderA * 1.3 + wisp.phase) * 34;
    }
    wisp.x = clamp(wisp.x + vx * dt, 60, WORLD.w - 60);
    wisp.y = clamp(wisp.y + vy * dt, 60, WORLD.h - 60);
    if (d < 52 && wisp.touchCd <= 0 && p.hurtT <= 0 && G.mode === 'playing' && !G.shotMode) {
      wisp.touchCd = 0.9;
      p.hurtT = 0.65;
      p.hp -= 9 + night * 5;
      G.shake = 7;
      sound.hurt();
      floater(p.x, p.y - 84, 'The dark bites!', '#ff9aa6');
      if (p.hp <= 0) {
        p.hp = 0;
        G.mode = 'lost';
        el('end-title').textContent = 'THE DARK PREVAILS';
        el('end-tagline').textContent = 'FOR NOW';
        el('end-text').textContent =
          'The wisps scatter your embers across the pines. But an Emberkeeper always ' +
          'gathers them again — the vale is patient, and so is the dawn.';
        el('end-screen').classList.remove('hidden');
      }
      updateHud();
    }
  }
}

function updatePickups() {
  const p = G.player;
  for (const pickup of G.world.pickups) {
    if (pickup.taken) continue;
    if (dist2(p.x, p.y, pickup.x, pickup.y) > 46 ** 2) continue;
    pickup.taken = true;
    if (pickup.kind === 'shard') {
      G.shards += 1;
      sound.shard(G.shards);
      gainXp(30);
      floater(pickup.x, pickup.y - 80, `Ember shard ${G.shards}/${SHARDS_NEEDED}`, '#ffd98a');
      toast(`Shard of ${pickup.where} recovered (${G.shards}/${SHARDS_NEEDED})`);
      checkQuestProgress();
    } else if (pickup.kind === 'herb') {
      G.herbs += 1;
      p.hp = Math.min(p.maxHp, p.hp + 26);
      sound.herb();
      floater(pickup.x, pickup.y - 60, '+26 vitality', '#9fe8a8');
      updateHud();
    } else {
      G.coins += 1;
      sound.coin();
      floater(pickup.x, pickup.y - 56, '+1 coin', '#ffe3a8');
      updateHud();
    }
  }
}

function update(dt) {
  G.time += dt;
  G.dayT = (G.dayT + dt / 360) % 1;
  G.weatherT -= dt;
  if (G.weatherT <= 0) {
    G.weatherT = 65 + Math.random() * 50;
    G.weather = G.weather === 'clear' ? (Math.random() < 0.55 ? 'rain' : 'fog') : 'clear';
    sound.setWeather(G.weather);
  }
  if (G.toastT > 0) {
    G.toastT -= dt;
    if (G.toastT <= 0) el('toast').style.opacity = '0';
  }
  G.floaters = G.floaters.filter((f) => (f.t += dt) < 1.5);
  G.shake = Math.max(0, G.shake - dt * 26);
  if (G.mode === 'playing') {
    updatePlayer(dt);
    updatePickups();
  }
  if (G.mode === 'playing' || G.mode === 'title' || G.mode === 'dialogue') {
    updateNpcs(dt);
    updateWisps(dt);
  }
  // Camera: follow the hero, drift gently behind the title screen.
  const focus = G.mode === 'title'
    ? { x: VILLAGE.x + Math.sin(G.time * 0.07) * 420, y: VILLAGE.y - 140 + Math.cos(G.time * 0.05) * 200 }
    : G.player;
  if (!G.shotMode) {
    G.cam.x = lerp(G.cam.x, focus.x, G.mode === 'title' ? 0.008 : 0.12);
    G.cam.y = lerp(G.cam.y, focus.y, G.mode === 'title' ? 0.008 : 0.12);
  }
  G.cam.x = clamp(G.cam.x, viewW / 2 - 80, WORLD.w - viewW / 2 + 80);
  G.cam.y = clamp(G.cam.y, viewH / 2 - 80, WORLD.h - viewH / 2 + 80);
  if (G.mode === 'playing' && G.weather === 'clear' && nightAmount(G.dayT) < 0.25) {
    G.birdT -= dt;
    if (G.birdT <= 0) { G.birdT = 3 + Math.random() * 6; sound.bird(); }
  }
  updatePrompt();
}

const LEVEL_TITLES = ['Vale Wanderer', 'Shard Seeker', 'Wisp Bane', 'Route Walker', 'Emberkeeper'];

function updateHud() {
  const p = G.player;
  el('level-line').textContent = `Level ${p.level} — ${LEVEL_TITLES[Math.min(p.level - 1, LEVEL_TITLES.length - 1)]}`;
  el('hp-text').textContent = `${Math.ceil(p.hp)} / ${p.maxHp}`;
  el('hp-fill').style.width = `${clamp((p.hp / p.maxHp) * 100, 0, 100)}%`;
  el('st-fill').style.width = `${clamp(p.stamina, 0, 100)}%`;
  el('xp-text').textContent = `${p.xp} / 100 XP`;
  el('xp-fill').style.width = `${p.xp}%`;
  el('inventory-line').textContent =
    `🔥 Shards ${G.shards}/${SHARDS_NEEDED} · 🌿 Herbs ${G.herbs} · 🪙 Coins ${G.coins}`;
  const [title, text] = questText();
  el('quest-title').textContent = title;
  el('quest-text').textContent = text;
  const hour = Math.floor(G.dayT * 24);
  const minute = Math.floor((G.dayT * 24 - hour) * 60);
  const phase = hour < 5 ? '🌙 Night' : hour < 8 ? '🌅 Dawn' : hour < 12 ? '☀ Morning'
    : hour < 17 ? '☀ Afternoon' : hour < 20 ? '🌇 Dusk' : '🌙 Night';
  const sky = G.weather === 'rain' ? 'Rain' : G.weather === 'fog' ? 'Fog' : 'Clear skies';
  el('clock-panel').textContent =
    `${phase} · ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} · ${sky}`;
}

function updatePrompt() {
  const node = el('prompt');
  if (G.mode !== 'playing') { node.style.display = 'none'; return; }
  if (G.quest === 2 && nearBeacon()) {
    node.textContent = 'E — Relight the Ember Beacon';
    node.style.display = 'block';
    return;
  }
  const npc = nearestNpc();
  if (npc) {
    node.textContent = `E — Talk to ${npc.name}`;
    node.style.display = 'block';
    return;
  }
  node.style.display = 'none';
}

function render() {
  const night = nightAmount(G.dayT);
  const shakeX = G.shake ? (Math.random() - 0.5) * G.shake : 0;
  const shakeY = G.shake ? (Math.random() - 0.5) * G.shake : 0;
  const camX = G.cam.x - viewW / 2 + shakeX;
  const camY = G.cam.y - viewH / 2 + shakeY;
  ctx.fillStyle = '#20301f';
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.save();
  ctx.translate(-camX, -camY);
  ctx.drawImage(terrain, 0, 0);

  const inView = (x, y, pad = 160) =>
    x > camX - pad && x < camX + viewW + pad && y > camY - pad && y < camY + viewH + pad;

  for (const flower of G.world.flowers) {
    if (!inView(flower.x, flower.y, 60)) continue;
    const colors = ['#f2a7c3', '#ffe3a8', '#c9b8ff', '#ffffff'];
    ctx.fillStyle = colors[Math.floor(flower.hue * colors.length) % colors.length];
    for (let i = 0; i < flower.n; i++) {
      ctx.beginPath();
      ctx.arc(flower.x + Math.cos(i * 2.4) * 13, flower.y + Math.sin(i * 2.4) * 9, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (const pickup of G.world.pickups) {
    if (inView(pickup.x, pickup.y)) drawPickup(ctx, pickup, G.time);
  }
  if (inView(RUINS.x, RUINS.y, 420)) drawRuins(ctx);

  // Depth-sorted solid things, so the hero walks behind roofs and pines.
  const drawables = [];
  for (const tree of G.world.trees) if (inView(tree.x, tree.y)) drawables.push({ y: tree.y, draw: () => drawTree(ctx, tree) });
  for (const rock of G.world.rocks) if (inView(rock.x, rock.y)) drawables.push({ y: rock.y, draw: () => drawRock(ctx, rock) });
  for (const house of G.world.houses) if (inView(house.x, house.y, 260)) drawables.push({ y: house.y + 50, draw: () => drawHouse(ctx, house, night) });
  for (const lamp of G.world.lamps) if (inView(lamp.x, lamp.y)) drawables.push({ y: lamp.y, draw: () => drawLamp(ctx, lamp, night) });
  if (inView(BEACON.x, BEACON.y, 340)) drawables.push({ y: BEACON.y + 66, draw: () => drawBeacon(ctx, G.beaconLit, G.time) });
  for (const npc of G.npcs) drawables.push({ y: npc.y, draw: () => drawCharacter(ctx, npc, G.time) });
  for (const wisp of G.wisps) {
    if (wisp.hp > 0 && inView(wisp.x, wisp.y)) drawables.push({ y: wisp.y, draw: () => drawWisp(ctx, wisp, G.time) });
  }
  drawables.push({
    y: G.player.y,
    draw: () => {
      if (G.player.hurtT > 0 && Math.floor(G.time * 14) % 2 === 0) ctx.globalAlpha = 0.55;
      drawCharacter(ctx, G.player, G.time);
      ctx.globalAlpha = 1;
    },
  });
  drawables.sort((a, b) => a.y - b.y);
  for (const item of drawables) item.draw();

  // Quest marker over the current goal when it is on screen.
  if (G.questTarget && inView(G.questTarget.x, G.questTarget.y, 40) && G.mode !== 'title') {
    ctx.fillStyle = '#ffd98a';
    ctx.font = '30px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('✦', G.questTarget.x, G.questTarget.y - 96 + Math.sin(G.time * 3.2) * 6);
  }
  ctx.restore();

  // Sky light: dusk gold, then night with pools of lamplight cut out.
  const tint = dayTint(G.dayT);
  if (tint) { ctx.fillStyle = tint; ctx.fillRect(0, 0, viewW, viewH); }
  if (night > 0.03) {
    const dark = document.createElement('canvas');
    dark.width = viewW;
    dark.height = viewH;
    const dctx = dark.getContext('2d');
    dctx.fillStyle = `rgba(10, 16, 38, ${night * 0.62})`;
    dctx.fillRect(0, 0, viewW, viewH);
    dctx.globalCompositeOperation = 'destination-out';
    const pool = (x, y, r, strength) => {
      const sx = x - camX;
      const sy = y - camY;
      if (sx < -r || sx > viewW + r || sy < -r || sy > viewH + r) return;
      const grad = dctx.createRadialGradient(sx, sy, 4, sx, sy, r);
      grad.addColorStop(0, `rgba(0,0,0,${strength})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      dctx.fillStyle = grad;
      dctx.beginPath();
      dctx.arc(sx, sy, r, 0, Math.PI * 2);
      dctx.fill();
    };
    pool(G.player.x, G.player.y - 20, 210, 0.85);
    for (const lamp of G.world.lamps) pool(lamp.x, lamp.y - 58, 150, 0.8);
    for (const house of G.world.houses) pool(house.x, house.y, 190, 0.55);
    if (G.beaconLit) pool(BEACON.x, BEACON.y - 140, 460, 0.95);
    for (const pickup of G.world.pickups) {
      if (pickup.kind === 'shard' && !pickup.taken) pool(pickup.x, pickup.y - 24, 120, 0.7);
    }
    ctx.drawImage(dark, 0, 0);
    // Stars and fireflies.
    ctx.fillStyle = 'rgba(255,255,240,0.8)';
    for (let i = 0; i < 70; i++) {
      const sx = (i * 733) % Math.max(viewW, 1);
      const sy = (i * 389) % Math.max(Math.floor(viewH * 0.5), 1);
      ctx.globalAlpha = night * (0.35 + 0.65 * Math.abs(Math.sin(G.time + i)));
      ctx.fillRect(sx, sy, 2.2, 2.2);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffe9a8';
    for (const fly of G.fireflies) {
      const fx = fly.x + Math.sin(G.time * 0.7 + fly.phase) * 40 - camX;
      const fy = fly.y + Math.cos(G.time * 0.9 + fly.phase) * 26 - camY;
      if (fx < 0 || fx > viewW || fy < 0 || fy > viewH) continue;
      ctx.globalAlpha = night * (0.3 + 0.7 * Math.abs(Math.sin(G.time * 2 + fly.phase)));
      ctx.beginPath();
      ctx.arc(fx, fy, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  if (G.weather === 'rain') {
    ctx.strokeStyle = 'rgba(190,220,255,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const drop of G.rain) {
      const x = ((drop.x + G.time * 130) % (viewW + 80)) - 40;
      const y = (drop.y + G.time * drop.v) % (viewH + 60) - 30;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 7, y + 24);
    }
    ctx.stroke();
    ctx.fillStyle = 'rgba(70,100,140,0.13)';
    ctx.fillRect(0, 0, viewW, viewH);
  } else if (G.weather === 'fog') {
    for (let i = 0; i < 7; i++) {
      const fx = ((i * 430 + G.time * 22) % (viewW + 700)) - 350;
      const fy = (i * 173) % Math.max(viewH, 1);
      const grad = ctx.createRadialGradient(fx, fy, 20, fx, fy, 380);
      grad.addColorStop(0, 'rgba(225,235,242,0.30)');
      grad.addColorStop(1, 'rgba(225,235,242,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(fx, fy, 380, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.font = '600 19px Georgia, serif';
  ctx.textAlign = 'center';
  for (const f of G.floaters) {
    ctx.globalAlpha = clamp(1.5 - f.t, 0, 1);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x - camX, f.y - camY - f.t * 46);
  }
  ctx.globalAlpha = 1;

  if (G.mode === 'paused') {
    ctx.fillStyle = 'rgba(8,12,20,0.45)';
    ctx.fillRect(0, 0, viewW, viewH);
    ctx.fillStyle = '#f6d98c';
    ctx.font = '44px Georgia, serif';
    ctx.fillText('PAUSED', viewW / 2, viewH / 2);
  }
  drawMinimap(minimapCtx, minimapBase, G);
}

let lastT = performance.now();
let hudT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - lastT) / 1000, 0, 0.05);
  lastT = now;
  if (G.mode !== 'paused') update(dt);
  render();
  hudT -= dt;
  if (hudT <= 0) { hudT = 0.25; updateHud(); }
}
refreshQuestTarget();
updateHud();
requestAnimationFrame(frame);

// Screenshot and self-test hooks: harmless in normal play, they let the
// maker photograph real scenes and verify the quest loop headlessly.
const params = new URLSearchParams(location.search);
if (params.has('shot')) {
  el('start-screen').classList.add('hidden');
  G.mode = 'playing';
  G.shotMode = true; // wisps pose for the camera instead of biting
  const scene = params.get('shot');
  const p = G.player;
  let camDx = 0;
  let camDy = 0;
  if (scene === 'village') {
    p.x = VILLAGE.x - 170; p.y = VILLAGE.y + 300; G.dayT = 0.37; G.weather = 'clear';
    camDy = -90;
  } else if (scene === 'beacon') {
    p.x = BEACON.x - 140; p.y = BEACON.y + 330; G.dayT = 0.73; G.weather = 'clear';
    G.beaconLit = true; G.quest = 3; G.shards = 8; G.wispsDown = 6;
    G.wisps[0].x = p.x + 330; G.wisps[0].y = p.y - 90;
    G.wisps[1].x = p.x - 300; G.wisps[1].y = p.y - 190;
    camDy = -170;
  } else if (scene === 'lake') {
    p.x = LAKE.x - LAKE.rx - 280; p.y = LAKE.y + 270; G.dayT = 0.42; G.weather = 'rain';
    G.quest = 1; G.shards = 3; G.wispsDown = 2;
    G.wisps[0].x = p.x + 360; G.wisps[0].y = p.y - 170;
    camDx = 130;
    camDy = -60;
  } else if (scene === 'ruins') {
    p.x = RUINS.x + 90; p.y = RUINS.y + 230; G.dayT = 0.84; G.weather = 'fog';
    G.quest = 1; G.shards = 5; G.wispsDown = 4;
    G.wisps[0].x = p.x + 330; G.wisps[0].y = p.y - 190;
    camDy = -190;
  }
  G.cam.x = p.x + camDx;
  G.cam.y = p.y + camDy;
  for (let i = 0; i < 80; i++) update(1 / 30);
  p.hp = p.maxHp;
  p.hurtT = 0;
  G.shake = 0;
  G.floaters.length = 0;
  G.cam.x = p.x + camDx;
  G.cam.y = p.y + camDy;
  refreshQuestTarget();
  updateHud();
  render();
}
if (params.has('test')) {
  const results = {};
  el('start-screen').classList.add('hidden');
  G.mode = 'playing';
  const p = G.player;
  const x0 = p.x;
  keys['d'] = true;
  for (let i = 0; i < 60; i++) update(1 / 60);
  keys['d'] = false;
  results.movedRight = Math.round(p.x - x0);
  keys['shift'] = true;
  keys['w'] = true;
  const y0 = p.y;
  for (let i = 0; i < 60; i++) update(1 / 60);
  keys['w'] = false;
  keys['shift'] = false;
  results.ranUp = Math.round(y0 - p.y);
  results.staminaDrained = p.stamina < 100;
  G.quest = 1;
  const shard = G.world.pickups.find((item) => item.kind === 'shard');
  p.x = shard.x;
  p.y = shard.y;
  update(1 / 60);
  results.shardCollected = G.shards === 1;
  const wisp = G.wisps[0];
  wisp.x = p.x + 62;
  wisp.y = p.y;
  p.aim = 0;
  mouse.x = viewW / 2 + 300;
  mouse.y = viewH / 2;
  G.cam.x = p.x;
  G.cam.y = p.y;
  const hp0 = wisp.hp;
  attack();
  results.attackDamaged = wisp.hp < hp0;
  wisp.hp = 1;
  p.attackCd = 0;
  attack();
  results.wispCounted = G.wispsDown === 1;
  const elder = G.npcs.find((n) => n.elder);
  p.x = elder.x + 40;
  p.y = elder.y;
  G.quest = 0;
  interact();
  results.dialogueOpened = G.mode === 'dialogue';
  advanceDialogue();
  advanceDialogue();
  advanceDialogue();
  results.questAdvanced = G.quest === 1;
  G.quest = 2;
  p.x = BEACON.x;
  p.y = BEACON.y + 130;
  interact();
  results.beaconLit = G.beaconLit === true && G.mode === 'won';
  results.noExternalAssets = !document.querySelector('img, link[href^="http"], script[src^="http"]');
  results.worldSize = `${WORLD.w}x${WORLD.h}`;
  document.body.dataset.test = JSON.stringify(results);
  document.title = `TEST:${JSON.stringify(results)}`;
}
window.__emberwild = { get state() { return G; }, attack, interact };
