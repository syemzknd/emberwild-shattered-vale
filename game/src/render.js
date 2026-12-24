// Rendering: the terrain is painted once to an offscreen canvas, then
// each frame draws the visible slice, depth-sorted entities, weather,
// and the light of day (or the dark, with pools of lamplight in it).

import { WORLD, VILLAGE, BEACON, RUINS, LAKE, ROUTES, BIOME, biomeAt, onRoute, tileShade } from './world.js';
import { clamp, lerp } from './rng.js';

const TILE_COLORS = {
  [BIOME.GRASS]: ['#5d9c4e', '#54934a', '#67a655', '#4f8c46'],
  [BIOME.FOREST]: ['#477d42', '#406f3c', '#4f8a49', '#3a6638'],
  [BIOME.SNOW]: ['#dfe9f2', '#d3e0ec', '#e9f1f8', '#c9d9e8'],
  [BIOME.DESERT]: ['#e3c288', '#dab87c', '#eccf9a', '#d2ad70'],
  [BIOME.WATER]: ['#2e6ea8', '#2a66a0', '#3578b4', '#27608f'],
  [BIOME.SAND]: ['#e8d29e', '#e0c88f', '#f0dcab', '#d9bf84'],
  [BIOME.ROCK]: ['#8b8f94', '#7e8288', '#979ba0', '#74787e'],
};

export function paintTerrain() {
  const canvas = document.createElement('canvas');
  canvas.width = WORLD.w;
  canvas.height = WORLD.h;
  const ctx = canvas.getContext('2d');
  const t = WORLD.tile;
  for (let y = 0; y < WORLD.h; y += t) {
    for (let x = 0; x < WORLD.w; x += t) {
      const biome = biomeAt(x + t / 2, y + t / 2);
      const shades = TILE_COLORS[biome];
      ctx.fillStyle = shades[Math.floor(tileShade(x, y) * shades.length) % shades.length];
      ctx.fillRect(x, y, t + 1, t + 1);
    }
  }
  // Soft biome blending: translucent washes along the snow and sand edges.
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 560, WORLD.w, 260);
  ctx.fillStyle = '#f2d492';
  ctx.beginPath();
  ctx.ellipse(LAKE.x, LAKE.y, LAKE.rx + 70, LAKE.ry + 60, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  // Water sparkle.
  ctx.fillStyle = 'rgba(255,255,255,0.20)';
  for (let i = 0; i < 260; i++) {
    const x = (i * 1733) % WORLD.w;
    const y = (i * 2917) % WORLD.h;
    if (biomeAt(x, y) === BIOME.WATER) ctx.fillRect(x, y, 26, 4);
  }
  // Dirt routes.
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [width, color] of [[64, 'rgba(146,110,66,0.55)'], [46, '#b28a58'], [30, '#c09a66']]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    for (const route of ROUTES) {
      ctx.beginPath();
      route.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
    }
  }
  // Village plaza and bridge over the river.
  ctx.fillStyle = 'rgba(196,160,108,0.82)';
  ctx.beginPath();
  ctx.ellipse(VILLAGE.x, VILLAGE.y, 252, 188, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(146,110,66,0.5)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.ellipse(VILLAGE.x, VILLAGE.y, 252, 188, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#8a6238';
  ctx.fillRect(2960, 2304, 380, 92);
  ctx.fillStyle = '#a87c48';
  for (let i = 0; i < 12; i++) ctx.fillRect(2972 + i * 31, 2304, 22, 92);
  return canvas;
}

function shadow(ctx, x, y, rx, ry) {
  ctx.fillStyle = 'rgba(20,30,20,0.28)';
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

export function drawTree(ctx, tree) {
  const s = tree.s;
  shadow(ctx, tree.x + 8 * s, tree.y + 6 * s, 34 * s, 12 * s);
  ctx.fillStyle = '#6b4a2c';
  ctx.fillRect(tree.x - 5 * s, tree.y - 26 * s, 10 * s, 30 * s);
  if (tree.pine) {
    const greens = ['#2e5d3a', '#356b42', '#2a5434'];
    for (let i = 0; i < 3; i++) {
      const w = (56 - i * 14) * s;
      const top = tree.y - (52 + i * 34) * s;
      ctx.fillStyle = greens[(i + Math.floor(tree.tone * 3)) % 3];
      ctx.beginPath();
      ctx.moveTo(tree.x - w / 2, top + 52 * s);
      ctx.lineTo(tree.x, top);
      ctx.lineTo(tree.x + w / 2, top + 52 * s);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.moveTo(tree.x - 9 * s, tree.y - 104 * s);
    ctx.lineTo(tree.x, tree.y - 120 * s);
    ctx.lineTo(tree.x + 9 * s, tree.y - 104 * s);
    ctx.closePath();
    ctx.fill();
  } else {
    const greens = ['#4d8f46', '#5da050', '#47843f', '#68ab58'];
    const blobs = [[0, -62, 40], [-30, -42, 30], [30, -44, 31], [0, -34, 34]];
    blobs.forEach(([dx, dy, r], i) => {
      ctx.fillStyle = greens[(i + Math.floor(tree.tone * 4)) % 4];
      ctx.beginPath();
      ctx.arc(tree.x + dx * s, tree.y + dy * s, r * s, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.fillStyle = 'rgba(255,255,220,0.16)';
    ctx.beginPath();
    ctx.arc(tree.x - 14 * s, tree.y - 72 * s, 20 * s, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawRock(ctx, rock) {
  const s = rock.s;
  shadow(ctx, rock.x + 6 * s, rock.y + 8 * s, 30 * s, 10 * s);
  ctx.fillStyle = rock.tone > 0.5 ? '#8d9299' : '#7c8187';
  ctx.beginPath();
  ctx.moveTo(rock.x - 34 * s, rock.y + 10 * s);
  ctx.lineTo(rock.x - 16 * s, rock.y - 26 * s);
  ctx.lineTo(rock.x + 12 * s, rock.y - 34 * s);
  ctx.lineTo(rock.x + 36 * s, rock.y + 8 * s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.moveTo(rock.x - 16 * s, rock.y - 26 * s);
  ctx.lineTo(rock.x + 12 * s, rock.y - 34 * s);
  ctx.lineTo(rock.x + 16 * s, rock.y - 8 * s);
  ctx.lineTo(rock.x - 6 * s, rock.y - 4 * s);
  ctx.closePath();
  ctx.fill();
}

export function drawHouse(ctx, house, night) {
  const { x, y, w, h } = house;
  shadow(ctx, x + 14, y + h / 2 + 12, w * 0.58, 20);
  ctx.fillStyle = '#e8dcc4';
  ctx.fillRect(x - w / 2, y - h / 2 + 26, w, h - 26);
  ctx.fillStyle = '#d9c9a8';
  ctx.fillRect(x - w / 2, y + h / 2 - 16, w, 16);
  ctx.fillStyle = house.roof;
  ctx.beginPath();
  ctx.moveTo(x - w / 2 - 18, y - h / 2 + 34);
  ctx.lineTo(x, y - h / 2 - 52);
  ctx.lineTo(x + w / 2 + 18, y - h / 2 + 34);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.moveTo(x, y - h / 2 - 52);
  ctx.lineTo(x + w / 2 + 18, y - h / 2 + 34);
  ctx.lineTo(x, y - h / 2 + 34);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#7a7f85';
  ctx.fillRect(x + w / 4, y - h / 2 - 34, 20, 44);
  ctx.fillStyle = '#6b4a2c';
  ctx.fillRect(x - 17, y + 6, 34, h / 2 - 6);
  ctx.fillStyle = '#e8c582';
  ctx.beginPath();
  ctx.arc(x + 9, y + 34, 3.5, 0, Math.PI * 2);
  ctx.fill();
  for (const dx of [-w / 3, w / 3]) {
    ctx.fillStyle = night > 0.35 ? '#ffd98a' : '#9fc4d8';
    ctx.fillRect(x + dx - 15, y - 8, 30, 34);
    ctx.strokeStyle = '#8a6a44';
    ctx.lineWidth = 4;
    ctx.strokeRect(x + dx - 15, y - 8, 30, 34);
  }
}

export function drawBeacon(ctx, lit, time) {
  const { x, y } = BEACON;
  shadow(ctx, x + 16, y + 66, 92, 22);
  ctx.fillStyle = '#9aa0a6';
  ctx.beginPath();
  ctx.moveTo(x - 74, y + 66);
  ctx.lineTo(x - 34, y - 96);
  ctx.lineTo(x + 34, y - 96);
  ctx.lineTo(x + 74, y + 66);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#7e858c';
  ctx.beginPath();
  ctx.moveTo(x, y - 96);
  ctx.lineTo(x + 34, y - 96);
  ctx.lineTo(x + 74, y + 66);
  ctx.lineTo(x, y + 66);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#6b4a2c';
  ctx.fillRect(x - 46, y - 112, 92, 18);
  const flicker = 1 + Math.sin(time * 7) * 0.06 + Math.sin(time * 13.7) * 0.04;
  if (lit) {
    const glow = ctx.createRadialGradient(x, y - 150, 8, x, y - 150, 240);
    glow.addColorStop(0, 'rgba(255,190,90,0.85)');
    glow.addColorStop(0.4, 'rgba(255,150,60,0.35)');
    glow.addColorStop(1, 'rgba(255,140,50,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y - 150, 240, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = lit ? '#ffdf9e' : '#b9c4cc';
  ctx.beginPath();
  ctx.ellipse(x, y - 148, 30 * flicker, 44 * flicker, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = lit ? '#ffb84e' : '#93a3ad';
  ctx.beginPath();
  ctx.ellipse(x, y - 136, 17 * flicker, 26 * flicker, 0, 0, Math.PI * 2);
  ctx.fill();
  if (lit) {
    ctx.fillStyle = '#ffcf7a';
    for (let i = 0; i < 9; i++) {
      const a = time * 1.4 + i * 2.4;
      const r = 46 + ((time * 30 + i * 37) % 90);
      ctx.globalAlpha = clamp(1 - r / 150, 0, 0.9);
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * r * 0.6, y - 150 - r * 0.7, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

export function drawRuins(ctx) {
  const { x, y } = RUINS;
  ctx.fillStyle = 'rgba(160,160,150,0.5)';
  ctx.beginPath();
  ctx.ellipse(x, y + 30, 300, 190, 0, 0, Math.PI * 2);
  ctx.fill();
  const pillars = [[-210, -60, 150], [-90, -120, 210], [60, -130, 120], [200, -70, 180],
    [-240, 90, 90], [240, 80, 110], [-40, 130, 70], [130, 140, 60]];
  for (const [dx, dy, h] of pillars) {
    shadow(ctx, x + dx + 10, y + dy + 14, 42, 13);
    ctx.fillStyle = '#b7b3a6';
    ctx.fillRect(x + dx - 26, y + dy - h, 52, h);
    ctx.fillStyle = '#9d998c';
    ctx.fillRect(x + dx + 6, y + dy - h, 20, h);
    ctx.fillStyle = '#c9c5b6';
    ctx.fillRect(x + dx - 34, y + dy - h - 16, 68, 18);
    ctx.fillStyle = 'rgba(90,120,70,0.55)';
    ctx.fillRect(x + dx - 26, y + dy - h + 30, 12, h - 46);
  }
  ctx.fillStyle = '#a8a496';
  ctx.save();
  ctx.translate(x + 20, y + 40);
  ctx.rotate(0.5);
  ctx.fillRect(-120, -22, 240, 44);
  ctx.restore();
}

export function drawCharacter(ctx, who, time) {
  const bob = who.moving ? Math.abs(Math.sin(time * 11 + (who.phase || 0))) * 5 : Math.sin(time * 2 + (who.phase || 0)) * 1.6;
  const x = who.x;
  const y = who.y - bob;
  shadow(ctx, who.x, who.y + 26, 24, 8);
  // Cloak body.
  ctx.fillStyle = who.color;
  ctx.beginPath();
  ctx.moveTo(x - 19, y + 26);
  ctx.quadraticCurveTo(x - 22, y - 18, x - 11, y - 30);
  ctx.lineTo(x + 11, y - 30);
  ctx.quadraticCurveTo(x + 22, y - 18, x + 19, y + 26);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(x - 19, y + 14, 38, 6);
  ctx.fillStyle = '#e8c582';
  ctx.fillRect(x - 19, y + 8, 38, 5);
  // Head and hood: a cap of cloak over a visible face.
  ctx.fillStyle = '#f0c8a0';
  ctx.beginPath();
  ctx.arc(x, y - 38, 13.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = who.color;
  ctx.beginPath();
  ctx.arc(x, y - 41, 15.5, Math.PI * 1.02, Math.PI * 1.98);
  ctx.quadraticCurveTo(x, y - 52, x - 15.5, y - 41);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(232,197,130,0.85)';
  ctx.fillRect(x - 13, y - 46, 26, 3.4);
  ctx.fillStyle = '#2c2118';
  const look = who.facing || 1;
  ctx.beginPath();
  ctx.arc(x + look * 3.5 - 4.5, y - 36, 1.9, 0, Math.PI * 2);
  ctx.arc(x + look * 3.5 + 4.5, y - 36, 1.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,70,50,0.8)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(x + look * 3.5, y - 31, 4.2, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  if (who.sword) {
    const swing = who.swingT > 0 ? (0.22 - who.swingT) / 0.22 : 0;
    const angle = who.aim + (who.swingT > 0 ? lerp(-1.15, 1.15, swing) : 0.55);
    const hx = x + Math.cos(angle) * 20;
    const hy = y - 6 + Math.sin(angle) * 14;
    const tx = x + Math.cos(angle) * 66;
    const ty = y - 6 + Math.sin(angle) * 48;
    if (who.swingT > 0) {
      ctx.strokeStyle = 'rgba(255,190,90,0.4)';
      ctx.lineWidth = 17;
      ctx.beginPath();
      ctx.arc(x, y - 6, 54, who.aim - 1.15, angle);
      ctx.stroke();
    }
    ctx.strokeStyle = '#d8e2ea';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.strokeStyle = '#ffb84e';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath();
    ctx.arc(hx, hy, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  if (who.name) {
    ctx.font = '600 15px Georgia, serif';
    ctx.textAlign = 'center';
    const w = ctx.measureText(who.name).width + 20;
    ctx.fillStyle = 'rgba(13,20,32,0.72)';
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - 92, w, 24, 12);
    ctx.fill();
    ctx.fillStyle = '#f3e9d2';
    ctx.fillText(who.name, x, y - 75);
  }
  if (who.marker) {
    const my = y - 108 + Math.sin(time * 3.2) * 5;
    ctx.fillStyle = '#ffd98a';
    ctx.font = '26px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('✦', x, my);
  }
}

export function drawWisp(ctx, wisp, time) {
  const hover = Math.sin(time * 2.6 + wisp.phase) * 7;
  const x = wisp.x;
  const y = wisp.y + hover;
  shadow(ctx, wisp.x, wisp.y + 34, 26, 9);
  const glow = ctx.createRadialGradient(x, y - 18, 4, x, y - 18, 62);
  glow.addColorStop(0, 'rgba(120,90,220,0.5)');
  glow.addColorStop(1, 'rgba(120,90,220,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y - 18, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = wisp.hurtT > 0 ? '#8a6fd0' : '#3c2f63';
  ctx.beginPath();
  ctx.moveTo(x - 26, y + 30);
  ctx.quadraticCurveTo(x - 30, y - 34, x, y - 46);
  ctx.quadraticCurveTo(x + 30, y - 34, x + 26, y + 30);
  for (let i = 0; i < 4; i++) {
    const fx = x + 26 - (i + 0.5) * 13;
    ctx.quadraticCurveTo(fx, y + 16 + Math.sin(time * 6 + i + wisp.phase) * 5, fx - 6.5, y + 30);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ff5f6e';
  ctx.beginPath();
  ctx.arc(x - 10, y - 18, 4.6, 0, Math.PI * 2);
  ctx.arc(x + 10, y - 18, 4.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,120,130,0.35)';
  ctx.beginPath();
  ctx.arc(x - 10, y - 18, 10, 0, Math.PI * 2);
  ctx.arc(x + 10, y - 18, 10, 0, Math.PI * 2);
  ctx.fill();
  if (wisp.hp < wisp.maxHp) {
    ctx.fillStyle = 'rgba(13,20,32,0.7)';
    ctx.fillRect(x - 26, y - 66, 52, 7);
    ctx.fillStyle = '#c94f6e';
    ctx.fillRect(x - 25, y - 65, 50 * clamp(wisp.hp / wisp.maxHp, 0, 1), 5);
  }
}

export function drawPickup(ctx, pickup, time) {
  if (pickup.taken) return;
  const bob = Math.sin(time * 3 + pickup.x * 0.01) * 4;
  if (pickup.kind === 'shard') {
    const glow = ctx.createRadialGradient(pickup.x, pickup.y - 22 + bob, 2, pickup.x, pickup.y - 22 + bob, 74);
    glow.addColorStop(0, 'rgba(255,180,80,0.8)');
    glow.addColorStop(1, 'rgba(255,150,50,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(pickup.x, pickup.y - 22 + bob, 74, 0, Math.PI * 2);
    ctx.fill();
    shadow(ctx, pickup.x, pickup.y + 8, 20, 7);
    ctx.fillStyle = '#ffb84e';
    ctx.beginPath();
    ctx.moveTo(pickup.x, pickup.y - 58 + bob);
    ctx.lineTo(pickup.x + 17, pickup.y - 18 + bob);
    ctx.lineTo(pickup.x, pickup.y + 2 + bob);
    ctx.lineTo(pickup.x - 17, pickup.y - 18 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffe3a8';
    ctx.beginPath();
    ctx.moveTo(pickup.x, pickup.y - 58 + bob);
    ctx.lineTo(pickup.x + 8, pickup.y - 20 + bob);
    ctx.lineTo(pickup.x, pickup.y + 2 + bob);
    ctx.lineTo(pickup.x - 8, pickup.y - 20 + bob);
    ctx.closePath();
    ctx.fill();
  } else if (pickup.kind === 'herb') {
    ctx.strokeStyle = '#3f8a4a';
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    for (const lean of [-9, 0, 9]) {
      ctx.beginPath();
      ctx.moveTo(pickup.x, pickup.y + 6);
      ctx.quadraticCurveTo(pickup.x + lean, pickup.y - 10, pickup.x + lean * 1.7, pickup.y - 22 + bob * 0.4);
      ctx.stroke();
    }
    ctx.fillStyle = '#7fd08a';
    ctx.beginPath();
    ctx.arc(pickup.x, pickup.y - 16 + bob * 0.4, 6, 0, Math.PI * 2);
    ctx.fill();
  } else {
    shadow(ctx, pickup.x, pickup.y + 7, 13, 5);
    ctx.fillStyle = '#f2c14e';
    ctx.beginPath();
    ctx.ellipse(pickup.x, pickup.y - 4 + bob * 0.6, 11, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#c9932e';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#ffe3a8';
    ctx.beginPath();
    ctx.arc(pickup.x - 3, pickup.y - 8 + bob * 0.6, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawLamp(ctx, lamp, night) {
  ctx.fillStyle = '#4a3826';
  ctx.fillRect(lamp.x - 3, lamp.y - 52, 6, 54);
  ctx.fillStyle = '#2c2118';
  ctx.fillRect(lamp.x - 11, lamp.y - 70, 22, 22);
  ctx.fillStyle = night > 0.2 ? '#ffd98a' : '#c9d4da';
  ctx.fillRect(lamp.x - 7, lamp.y - 66, 14, 14);
}

// How dark it is, 0 at noon to 1 in deep night. dayT is 0..1 over a day,
// with 0.32 in the morning and 0.78 at dusk.
export function nightAmount(dayT) {
  const sun = Math.sin((dayT - 0.25) * Math.PI * 2);
  return clamp(0.62 - sun * 0.85, 0, 1);
}

export function dayTint(dayT) {
  const sun = Math.sin((dayT - 0.25) * Math.PI * 2);
  if (sun > 0.45) return null;
  if (sun > 0.05) return 'rgba(255,150,70,0.14)'; // dawn / dusk gold
  return null;
}

const MINIMAP_COLORS = {
  [BIOME.GRASS]: '#5d9c4e', [BIOME.FOREST]: '#3f7040', [BIOME.SNOW]: '#e6eef6',
  [BIOME.DESERT]: '#e3c288', [BIOME.WATER]: '#2e6ea8', [BIOME.SAND]: '#e8d29e',
  [BIOME.ROCK]: '#8b8f94',
};

export function paintMinimapBase() {
  const canvas = document.createElement('canvas');
  canvas.width = 464;
  canvas.height = 348;
  const ctx = canvas.getContext('2d');
  const cell = 8;
  for (let y = 0; y < canvas.height; y += cell) {
    for (let x = 0; x < canvas.width; x += cell) {
      const wx = (x / canvas.width) * WORLD.w;
      const wy = (y / canvas.height) * WORLD.h;
      ctx.fillStyle = onRoute(wx, wy, 60) ? '#c09a66' : MINIMAP_COLORS[biomeAt(wx, wy)];
      ctx.fillRect(x, y, cell + 1, cell + 1);
    }
  }
  return canvas;
}

export function drawMinimap(ctx, base, state) {
  ctx.drawImage(base, 0, 0);
  const sx = 464 / WORLD.w;
  const sy = 348 / WORLD.h;
  ctx.fillStyle = '#6b4a2c';
  for (const house of state.world.houses) ctx.fillRect(house.x * sx - 3, house.y * sy - 3, 6, 6);
  ctx.fillStyle = '#ffb84e';
  ctx.beginPath();
  ctx.arc(BEACON.x * sx, BEACON.y * sy, 6, 0, Math.PI * 2);
  ctx.fill();
  for (const pickup of state.world.pickups) {
    if (pickup.kind !== 'shard' || pickup.taken) continue;
    ctx.fillStyle = '#ffe3a8';
    ctx.beginPath();
    ctx.arc(pickup.x * sx, pickup.y * sy, 4.4, 0, Math.PI * 2);
    ctx.fill();
  }
  const target = state.questTarget;
  if (target) {
    ctx.strokeStyle = '#ffd98a';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(target.x * sx, target.y * sy, 10 + Math.sin(state.time * 4) * 2.5, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#2c4a7d';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(state.player.x * sx, state.player.y * sy, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}
