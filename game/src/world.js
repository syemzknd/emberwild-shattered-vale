// The vale itself: a 4800x3600 open world grown from seeded noise.
// Five biomes, a village, ruins, a lake and river, dirt routes between
// the landmarks, and everything the quest asks the player to find.

import { mulberry32, fbm, hash2, clamp, dist2 } from './rng.js';

export const WORLD = { w: 4800, h: 3600, tile: 48 };
export const VILLAGE = { x: 1500, y: 2050 };
export const BEACON = { x: 2400, y: 430 };
export const RUINS = { x: 820, y: 760 };
export const LAKE = { x: 3850, y: 2350, rx: 620, ry: 470 };
export const DESERT = { x: 3950, y: 3050 };

export const BIOME = {
  GRASS: 'grass', FOREST: 'forest', SNOW: 'snow',
  DESERT: 'desert', WATER: 'water', SAND: 'sand', ROCK: 'rock',
};

const SEED = 20261224;

function riverCenterX(y) {
  return 3050 + Math.sin(y / 620) * 260 + Math.sin(y / 211) * 90;
}

export function biomeAt(x, y) {
  const lakeD = ((x - LAKE.x) / LAKE.rx) ** 2 + ((y - LAKE.y) / LAKE.ry) ** 2;
  if (lakeD < 1) return BIOME.WATER;
  if (Math.abs(x - riverCenterX(y)) < 62 && y < LAKE.y + 120) return BIOME.WATER;
  if (lakeD < 1.22) return BIOME.SAND;
  const moisture = fbm(x / 900, y / 900, SEED + 7);
  const rough = fbm(x / 520, y / 520, SEED + 13);
  if (y < 780 + (moisture - 0.5) * 320) return BIOME.SNOW;
  const desertD = dist2(x, y, DESERT.x, DESERT.y);
  if (desertD < 950 ** 2 && y > 2350) return BIOME.DESERT;
  if (rough > 0.72 && y > 900) return BIOME.ROCK;
  if (moisture > 0.56) return BIOME.FOREST;
  return BIOME.GRASS;
}

// Dirt routes the player can follow between landmarks. Each route is a
// polyline; the renderer paints them and the minimap traces them.
export const ROUTES = [
  [VILLAGE, { x: 1900, y: 1650 }, { x: 2150, y: 1150 }, { x: 2320, y: 720 }, BEACON],
  [VILLAGE, { x: 1250, y: 1600 }, { x: 980, y: 1150 }, RUINS],
  [VILLAGE, { x: 2150, y: 2150 }, { x: 2750, y: 2280 }, { x: 3250, y: 2350 }, { x: 3620, y: 2350 }],
  [{ x: 3250, y: 2350 }, { x: 3600, y: 2750 }, DESERT],
  [RUINS, { x: 1500, y: 620 }, { x: 1980, y: 520 }, BEACON],
];

function distanceToSegment(px, py, a, b) {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const t = clamp(((px - a.x) * vx + (py - a.y) * vy) / (vx * vx + vy * vy), 0, 1);
  return Math.sqrt(dist2(px, py, a.x + vx * t, a.y + vy * t));
}

export function onRoute(x, y, width = 46) {
  for (const route of ROUTES) {
    for (let i = 0; i < route.length - 1; i++) {
      if (distanceToSegment(x, y, route[i], route[i + 1]) < width) return true;
    }
  }
  return false;
}

const HOUSE_SPOTS = [
  { x: -260, y: -190, roof: '#a8503f' }, { x: 40, y: -250, roof: '#7a5fa8' },
  { x: 330, y: -150, roof: '#4f7d9b' }, { x: -330, y: 90, roof: '#5d8a6a' },
  { x: -60, y: 210, roof: '#b07a3f' }, { x: 300, y: 160, roof: '#96586e' },
  { x: 90, y: -40, roof: '#6a7f4f' },
];

export const VILLAGERS = [
  { name: 'Elder Maren', color: '#7a4fa3', dx: -40, dy: -120, elder: true,
    lines: [
      'Wren. Thank the embers you came. The Beacon shattered at dawn, and its eight shards fell across the vale.',
      'Gather every shard — snowfield, ruins, lakeshore, desert, the deep pines. And drive back the shadow wisps: five at least, or they will smother the flame.',
      'When the shards sing together in your pack, climb to the Beacon and relight it. Follow the dirt routes, child. The vale remembers the way.',
    ] },
  { name: 'Bram the Smith', color: '#8a4b32', dx: 300, dy: -90,
    lines: ['Your blade is ember-steel, Wren. Swing it with Space, or click where you want the arc to fall.',
            'Wisps hunt harder after dark. If your vitality runs low, eat a herb — they grow by the paths.'] },
  { name: 'Sella', color: '#3f7d6a', dx: -250, dy: 40,
    lines: ['I saw a shard fall by the lake, east past the river bridge. Another glints in the old ruins, north-west.',
            'Hold Shift to run, but watch your stamina. F is a dodge dash — through a wisp, if you dare.'] },
  { name: 'Pip', color: '#3f5f9e', dx: 60, dy: 120,
    lines: ['I counted eight falling stars! One landed in the snow, right under the Beacon hill!',
            'Coins hide in the grass everywhere. I found three yesterday. Well — two. One was a beetle.'] },
  { name: 'Old Fenwick', color: '#7d6a3f', dx: 210, dy: 230,
    lines: ['The desert shard bakes south-east, past the lake. Take water. And mind the fog in the ruins.',
            'When the Beacon burns again, the windows of this village will answer it. Go on, Emberkeeper.'] },
];

const SHARD_SPOTS = [
  { x: BEACON.x - 420, y: BEACON.y + 330, where: 'the snowfield' },
  { x: RUINS.x + 60, y: RUINS.y - 40, where: 'the ancient ruins' },
  { x: LAKE.x - LAKE.rx - 60, y: LAKE.y - 160, where: 'the lakeshore' },
  { x: DESERT.x + 180, y: DESERT.y - 60, where: 'the desert' },
  { x: 1750, y: 1350, where: 'the pine forest' },
  { x: 900, y: 2900, where: 'the southern meadow' },
  { x: 3300, y: 1050, where: 'the river bend' },
  { x: 4300, y: 1500, where: 'the eastern cliffs' },
];

export function generateWorld() {
  const rand = mulberry32(SEED);
  const trees = [];
  const rocks = [];
  const flowers = [];
  const lamps = [];

  for (let i = 0; i < 2600; i++) {
    const x = 60 + rand() * (WORLD.w - 120);
    const y = 60 + rand() * (WORLD.h - 120);
    const biome = biomeAt(x, y);
    if (biome === BIOME.WATER || onRoute(x, y, 58)) continue;
    if (dist2(x, y, VILLAGE.x, VILLAGE.y) < 430 ** 2) continue;
    if (dist2(x, y, RUINS.x, RUINS.y) < 350 ** 2) continue;
    if (dist2(x, y, BEACON.x, BEACON.y) < 300 ** 2) continue;
    const density = biome === BIOME.FOREST ? 0.92
      : biome === BIOME.SNOW ? 0.42
      : biome === BIOME.GRASS ? 0.3
      : biome === BIOME.DESERT ? 0.05 : 0.12;
    if (rand() < density) {
      trees.push({ x, y, s: 0.8 + rand() * 0.55, pine: biome !== BIOME.GRASS || rand() < 0.4, tone: rand() });
    } else if (rand() < 0.16) {
      rocks.push({ x, y, s: 0.6 + rand() * 0.9, tone: rand() });
    }
  }
  for (let i = 0; i < 900; i++) {
    const x = 40 + rand() * (WORLD.w - 80);
    const y = 40 + rand() * (WORLD.h - 80);
    const biome = biomeAt(x, y);
    if (biome === BIOME.GRASS || biome === BIOME.FOREST) {
      flowers.push({ x, y, hue: rand(), n: 3 + Math.floor(rand() * 5) });
    }
  }
  for (const route of ROUTES) {
    for (let i = 0; i < route.length - 1; i++) {
      const a = route[i];
      const b = route[i + 1];
      const steps = Math.floor(Math.hypot(b.x - a.x, b.y - a.y) / 430);
      for (let s = 1; s <= steps; s++) {
        const t = s / (steps + 1);
        lamps.push({ x: a.x + (b.x - a.x) * t + 52, y: a.y + (b.y - a.y) * t + 30 });
      }
    }
  }

  const houses = HOUSE_SPOTS.map((h) => ({
    x: VILLAGE.x + h.x, y: VILLAGE.y + h.y, roof: h.roof, w: 150, h: 118,
  }));

  const pickups = SHARD_SPOTS.map((s, i) => ({
    kind: 'shard', id: i, x: s.x, y: s.y, where: s.where, taken: false,
  }));
  for (let i = 0; i < 26; i++) {
    const x = 120 + rand() * (WORLD.w - 240);
    const y = 120 + rand() * (WORLD.h - 240);
    if (biomeAt(x, y) === BIOME.WATER) continue;
    pickups.push({ kind: 'herb', x, y, taken: false });
  }
  for (let i = 0; i < 46; i++) {
    const x = 120 + rand() * (WORLD.w - 240);
    const y = 120 + rand() * (WORLD.h - 240);
    if (biomeAt(x, y) === BIOME.WATER) continue;
    pickups.push({ kind: 'coin', x, y, taken: false });
  }

  const wispSpawns = [];
  for (let i = 0; i < 16; i++) {
    let x = 0;
    let y = 0;
    do {
      x = 200 + rand() * (WORLD.w - 400);
      y = 200 + rand() * (WORLD.h - 400);
    } while (biomeAt(x, y) === BIOME.WATER || dist2(x, y, VILLAGE.x, VILLAGE.y) < 560 ** 2);
    wispSpawns.push({ x, y });
  }

  return { trees, rocks, flowers, lamps, houses, pickups, wispSpawns };
}

export function tileShade(x, y) {
  return hash2(Math.floor(x / WORLD.tile), Math.floor(y / WORLD.tile), SEED + 31);
}

export function isBlocked(world, x, y) {
  if (x < 36 || y < 36 || x > WORLD.w - 36 || y > WORLD.h - 36) return true;
  if (biomeAt(x, y) === BIOME.WATER) return true;
  for (const house of world.houses) {
    if (Math.abs(x - house.x) < house.w / 2 + 8 && Math.abs(y - house.y) < house.h / 2 + 8) return true;
  }
  if (dist2(x, y, BEACON.x, BEACON.y) < 74 ** 2) return true;
  return false;
}
