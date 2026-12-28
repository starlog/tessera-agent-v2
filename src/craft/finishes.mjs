// 모델의 재질 이름. 이름 하나로 색, 무늬, 요철, 금속, 거칠기를 함께 정한다. 세계의 public/js/finishes.js(기본 도형)와 이름과 색이 같다(그쪽 시험이 견준다)
// 무늬는 여기서 흑백으로 그려 모델 파일에 담고 재질의 색을 곱한다. 그래서 color만 바꿔도 같은 재질의 다른 색이 된다
// 코팅(clearcoat)과 결(anisotropy)은 쓰지 않는다. 점마다 하는 계산이 많아 느린 기기에 부담이 된다
const { min, max, floor, abs, sin, sqrt, hypot } = Math, SIZE = 256, clamp = v => min(1, max(0, v)), wrap = (v, n) => ((v % n) + n) % n, ease = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const hash = (x, y) => { const v = sin(x * 127.1 + y * 311.7) * 43758.5453; return v - floor(v); };

// ---------- 무늬 ----------
// 모두 (u, v) 0~1 → 밝기 0~1. 왼쪽과 오른쪽, 위와 아래가 이어진다. 밝은 곳이 높다
function noise(x, y, n, m) { const X = floor(x), Y = floor(y), a = ease(0, 1, x - X), b = ease(0, 1, y - Y), g = (i, j) => hash(wrap(X + i, n), wrap(Y + j, m) + 17); return (g(0, 0) * (1 - a) + g(1, 0) * a) * (1 - b) + (g(0, 1) * (1 - a) + g(1, 1) * a) * b; }
const cloud = (u, v, n, m, deep = 3) => { let s = 0, a = .5, k = 1; for (let i = 0; i < deep; i++, k *= 2, a /= 2) s += noise(u * n * k, v * m * k, n * k, m * k) * a; return s / (1 - 2 * a + a); };
function cells(u, v, n) { // 가장 가까운 점과 그다음 점의 거리 차. 칸의 가장자리에서 0이다
  const x = u * n, y = v * n, X = floor(x), Y = floor(y); let a = 9, b = 9; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const p = wrap(X + i, n), q = wrap(Y + j, n), d = hypot(X + i + .15 + .7 * hash(p, q) - x, Y + j + .15 + .7 * hash(q + 41, p) - y); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return b - a;
}
const grain = (u, v, m = 1) => { const w = v + (cloud(u, v, 2, 3 * m, 2) - .5) * .07 / m; return .97 - .3 * ease(.45, .8, cloud(u, w, 2, 22 * m)) - .2 * cloud(u, w, 6, 80 * m, 1); };
export const PATTERNS = {
  wood: (u, v) => grain(u, v),
  planks: (u, v) => { const r = floor(v * 4), y = v * 4 - r, x = wrap(u + r * .37, 1), gap = min(y, 1 - y) * .25, end = min(x, 1 - x), edge = ease(.002, .009, min(gap, end)); return (.35 + .65 * edge) * grain(x, v) * (.82 + .18 * hash(r, 5)); },
  stone: (u, v) => { const x = u + (cloud(u, v, 9, 9, 2) - .5) * .09, y = v + (cloud(v, u, 9, 9, 2) - .5) * .09, pit = ease(.56, .8, cloud(x, y, 13, 13, 2)), crack = 1 - ease(0, .07, cells(x, y, 3)); return clamp(.6 + .44 * cloud(u, v, 4, 4) + .16 * cloud(u, v, 40, 40, 1) - .3 * pit - .22 * crack * noise(u * 5, v * 5, 5, 5)); },
  brick: (u, v) => { const r = floor(v * 8), x = wrap(u * 4 + (r % 2) / 2, 4), c = floor(x), q = min(x - c, 1 - x + c) * .25, p = min(v * 8 - r, 1 - v * 8 + r) * .125, n = cloud(u, v, 40, 40, 2), on = ease(.004, .010, min(p, q) + (n - .5) * .003); return clamp(.6 + .06 * n + on * (.16 + .16 * hash(c, r) + .1 * (n - .5))); },
  tiles: (u, v) => { const x = u * 4, y = v * 4, c = floor(x), r = floor(y), e = min(x - c, 1 - x + c, y - r, 1 - y + r) * .25; return .5 + ease(.004, .011, e) * (.42 + .08 * hash(c, r)); },
  marble: (u, v) => { const x = u + (cloud(u, v, 3, 3) - .5) * .4, y = v + (cloud(v, u, 3, 3) - .5) * .4, vein = (n, m, w) => 1 - ease(0, w, abs(cloud(x, y, n, m, 2) - .5)); return clamp(.99 - .36 * vein(2, 3, .035) - .16 * vein(5, 4, .05) - .06 * cloud(u, v, 3, 3)); },
  metal: (u, v) => .78 + .22 * (noise(u * 2, v * 128, 2, 128) * .6 + noise(u * 5, v * 256, 5, 256) * .4),
  knit: (u, v) => { const x = wrap(u * 14, 1), y = wrap(v * 16 + abs(x - .5) * 1.5, 1), t = abs(y - .5) * 2, side = abs(abs(x - .5) * 4 - 1), fuzz = noise(u * 128, v * 128, 128, 128); return clamp(.42 + .58 * sqrt(max(0, 1 - t * t)) * (1 - .35 * side ** 3) - .1 * fuzz); },
  leather: (u, v) => .62 + .3 * ease(0, .22, cells(u + (noise(u * 9, v * 9, 9, 9) - .5) * .02, v, 26)) + .08 * cloud(u, v, 6, 6, 2),
  water: (u, v) => { const x = u + (noise(u * 3, v * 3, 3, 3) - .5) * .3, y = v + (noise(v * 3, u * 3, 3, 3) - .5) * .3, l = n => 1 - ease(0, .3, abs(noise(x * n, y * n * 2, n, n * 2) - .5)); return clamp(.8 + .16 * l(3) + .1 * l(5)); },
  lava: (u, v) => { const x = u + (cloud(u, v, 4, 4) - .5) * .12, y = v + (cloud(v, u, 4, 4) - .5) * .12, crack = 1 - ease(0, .3, cells(x, y, 5)); return clamp(.1 + .12 * cloud(u, v, 10, 10) + .85 * crack ** 1.5); },
};
const drawn = new Map(); export function pattern(id) { // → { w, rgba }. 한 번 그린 것은 다시 쓴다
  if (!drawn.has(id)) { const f = PATTERNS[id], rgba = new Uint8Array(SIZE * SIZE * 4), E = [.25, .75]; for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) { let s = 0; for (const i of E) for (const j of E) s += clamp(f((x + i) / SIZE, (y + j) / SIZE)); const o = (y * SIZE + x) * 4; rgba.fill(s * 63.75, o, o + 3); rgba[o + 3] = 255; } drawn.set(id, { w: SIZE, rgba }); } return drawn.get(id);
}

// ---------- 표 ----------
const f = (color, pic, per, look) => ({ color, pic, per, look }), flow = (time, offset) => ({ ease: 'linear', keys: [{ t: 0, offset: [0, 0] }, { t: time, offset }] }); // per: 무늬 한 장이 덮는 길이(m)
export const FINISHES = {
  rough_stone: f('#a8a196', 'stone', 1.2, { relief: .8, rough: .95 }),
  wet_stone: f('#7b8085', 'stone', 1.2, { relief: .55, rough: .2 }),
  mossy_stone: f('#8d9b69', 'stone', 1, { relief: .9, rough: .95 }),
  polished_marble: f('#f4f1ec', 'marble', 1.4, { rough: .12 }),
  brick: f('#b5624a', 'brick', 1, { relief: .6, rough: .94 }),
  glazed_tile: f('#8fc4cf', 'tiles', .8, { relief: .45, rough: .12 }),
  raw_wood: f('#b98a5c', 'wood', .8, { relief: .5, rough: .94 }),
  polished_wood: f('#8a5230', 'wood', .8, { rough: .28 }),
  old_planks: f('#a89a86', 'planks', 1, { relief: .8, rough: .97 }),
  chrome: f('#eef1f4', null, 0, { metal: 1, rough: .04 }),
  brushed_steel: f('#b4bac0', 'metal', .6, { metal: 1, rough: .4 }),
  gold: f('#ffc85a', null, 0, { metal: 1, rough: .2 }),
  copper: f('#d98254', null, 0, { metal: 1, rough: .3 }),
  rusty_metal: f('#b5673a', 'stone', .7, { metal: .3, rough: .85, relief: .7 }),
  clear_glass: f('#f2fafc', null, 0, { rough: .03, transmission: 1, ior: 1.5 }),
  ice: f('#dff3fb', null, 0, { rough: .16, transmission: .85, ior: 1.31, volume: { thickness: .1, color: '#9fd4ea', distance: .25 } }),
  knitwear: f('#d8b7a4', 'knit', .25, { relief: .9, rough: 1 }),
  leather: f('#96603f', 'leather', .3, { relief: .5, rough: .55 }),
  running_water: f('#6fb7d6', 'water', 1.2, { alpha: .78, rough: .08, relief: .4, anim: flow(4, [0, -2]) }),
  lava: f('#ff5a1c', 'lava', 1.4, { rough: .9, glow: 2.2, relief: -.6, anim: flow(12, [1, 1]) }),
  neon: f('#ff4fa3', null, 0, { rough: .5, glow: 1.1 }),
};

// 나뭇결처럼 한쪽으로 흐르는 무늬. 저절로 길쭉한 쪽을 따라가는 것은 나무뿐이고, 금속의 결은 grain을 적을 때만 돌린다
const GRAIN = new Set(['wood', 'planks']), LINES = new Set([...GRAIN, 'metal']);
export const canGrain = id => LINES.has(FINISHES[id]?.pic);
// 이 재질의 결이 흐를 쪽: 'long' 모양의 긴 쪽, 'up' 세로, 'side' 가로, null 그림이 없어 어느 쪽이든 같다
export const runOf = ({ finish, grain, image }) => (image !== undefined ? 'side' : grain ?? (GRAIN.has(FINISHES[finish]?.pic) ? 'long' : FINISHES[finish]?.pic ? 'side' : null));

// 신발과 장신구의 재질: 색, 무늬, 금속, 거칠기만 남긴다. 움직이는 무늬와 진짜로 비치는 유리는 그 형식에 없다
const STILL = new Set(['running_water', 'lava']), CLEAR = { clear_glass: .3, ice: .65 };
export const WEAR = { shoes: { by: 3, ids: Object.keys(FINISHES).filter(id => !STILL.has(id) && !CLEAR[id] && id !== 'neon') }, jewelry: { by: 8, ids: Object.keys(FINISHES).filter(id => !STILL.has(id)) } }; // by: 무늬를 몇 분의 1로 줄일지
export function worn(finish, kind) { // → { color, pic, tile, metal, rough, glow, alpha }
  const { color, pic, per, look } = FINISHES[finish]; return { color, pic, ...(pic && { tile: Math.round(per / WEAR[kind].by * 1e3) / 1e3 }), metal: look.metal ?? 0, rough: look.rough, glow: look.glow ?? 0, alpha: CLEAR[finish] ?? look.alpha ?? 1 };
}

// finish가 적힌 재질 → 보통의 재질. 함께 적은 값이 먼저다. picOf(무늬 이름)는 담을 그림을 준다
export function dress({ finish, grain, ...own }, picOf) { // grain은 그림이 아니라 모양을 펼칠 때 쓴다(runOf)
  const F = FINISHES[finish], { pic, per } = F, look = structuredClone(F.look), has = k => own[k] !== undefined; if (own.unlit) for (const k in look) if (k !== 'alpha') delete look[k];
  if (has('normal_image')) delete look.relief; if (!pic) delete look.relief; if (own.double) delete look.volume; /* 속이 찬 모양에만 쓴다 */ if (has('cut') && !has('alpha')) delete look.alpha; if (own.anim === false) { delete look.anim; delete own.anim; }
  const at = pic && { image: picOf(pic), ...(!has('tile') && { repeat: [1 / per, 1 / per] }) }, glow = pic === 'lava' && !own.unlit && !has('glow_image') && { glow_image: own.image ?? at }; // tile을 적지 않으면 되풀이로 크기를 맞춘다. 그래야 재질 묶음(variants)에서 서로 바꿀 수 있다
  return { color: F.color, ...(at && { image: at }), ...look, ...glow, ...(glow && !has('glow_color') && { glow_color: own.color ?? F.color }), ...own };
}
