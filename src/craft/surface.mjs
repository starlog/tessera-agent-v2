// 모델의 재질. 비서가 적은 materials를 glTF의 재질로 바꾼다. 값의 범위는 세계의 public/js/gltfspec.js 안이어야 한다(그쪽 시험이 견준다)
// 다른 꾸러미를 쓰지 않는다. 모르는 항목과 틀린 값은 쓸 수 있는 것을 알려 주며 거절한다
import { FINISHES, canGrain, dress, pattern, runOf } from './finishes.mjs';
import { glossOf } from './gloss.mjs';

const { min, max, round, floor, abs, sqrt, hypot, PI } = Math, isObj = v => !!v && typeof v === 'object' && !Array.isArray(v), hasOwn = (o, k) => Object.hasOwn(o, k);
const lin = v => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4), rgb = s => [1, 3, 5].map(i => lin(parseInt(s.slice(i, i + 2), 16) / 255));

// 묶음마다 [확장, { 항목: [glTF의 이름, 가장 작은 값, 가장 큰 값] | [이름, 'color' | 'image' | 'normal'] }, 숫자나 색 하나만 적었을 때의 항목, 늘 적는 값]
const N = (k, lo, hi, f) => [k, lo, hi, f], I = k => [k, 'image'], C = k => [k, 'color'];
export const GROUPS = {
  clearcoat: ['clearcoat', { amount: N('clearcoatFactor', 0, 1), rough: N('clearcoatRoughnessFactor', 0, 1), image: I('clearcoatTexture'), rough_image: I('clearcoatRoughnessTexture'), normal_image: ['clearcoatNormalTexture', 'normal'] }, 'amount', { clearcoatFactor: 1 }],
  sheen: ['sheen', { color: C('sheenColorFactor'), rough: N('sheenRoughnessFactor', 0, 1), image: I('sheenColorTexture'), rough_image: I('sheenRoughnessTexture') }, 'color', { sheenColorFactor: [1, 1, 1], sheenRoughnessFactor: .5 }],
  transmission: ['transmission', { amount: N('transmissionFactor', 0, 1), image: I('transmissionTexture') }, 'amount', { transmissionFactor: 1 }],
  volume: ['volume', { thickness: N('thicknessFactor', 0, 100), image: I('thicknessTexture'), color: C('attenuationColor'), distance: N('attenuationDistance', .001, 1000) }, 'thickness', {}],
  specular: ['specular', { amount: N('specularFactor', 0, 1), color: C('specularColorFactor'), image: I('specularTexture'), color_image: I('specularColorTexture') }, 'amount', {}],
  iridescence: ['iridescence', { amount: N('iridescenceFactor', 0, 1), ior: N('iridescenceIor', 1, 3), min: N('iridescenceThicknessMinimum', 0, 2000), max: N('iridescenceThicknessMaximum', 0, 2000), image: I('iridescenceTexture'), thickness_image: I('iridescenceThicknessTexture') }, 'amount', { iridescenceFactor: 1 }],
  anisotropy: ['anisotropy', { amount: N('anisotropyStrength', 0, 1), turn: N('anisotropyRotation', -360, 360, PI / 180), image: ['anisotropyTexture', 'normal'] }, 'amount', { anisotropyStrength: 1 }],
  diffuse_transmission: ['diffuse_transmission', { amount: N('diffuseTransmissionFactor', 0, 1), color: C('diffuseTransmissionColorFactor') }, 'amount', { diffuseTransmissionFactor: 1 }],
};
const NUMS = { metal: [0, 1], rough: [0, 1], glow: [0, 20], alpha: [0, 1], cut: [0, 1], tile: [.01, 100], relief: [-1, 1], normal: [0, 2], ao: [0, 1], ior: [1, 2.5], dispersion: [0, 10] }, COLORS = ['color', 'glow_color'], PICS = ['image', 'rough_image', 'metal_image', 'ao_image', 'normal_image', 'bump_image', 'glow_image'], FLAGS = ['double', 'unlit', 'blend'];
export const FIELDS = [...COLORS, ...Object.keys(NUMS), ...FLAGS, ...PICS, ...Object.keys(GROUPS), 'anim', 'finish'];
const PLACE = ['image', 'uv', 'repeat', 'offset', 'turn', 'wrap', 'filter', 'frames'], WRAP = { repeat: 10497, mirror: 33648, clamp: 33071 }, FILTER = { smooth: [9729, 9987], pixel: [9728, 9986] };

// ---------- 요철 ----------
// 세계의 public/js/relief.js와 같은 식이다. 기본 도형의 relief와 같은 느낌이 나게 한다(그쪽 시험이 견준다)
export const RELIEF = { base: 512, slope: 2.4, gain: 6 };
export function normalsOf(px, w, h, up = 1) {
  const n = w * h, H = new Float32Array(n); let sum = 0, sq = 0; for (let i = 0; i < n; i++) { const v = (px[i * 4] * .299 + px[i * 4 + 1] * .587 + px[i * 4 + 2] * .114) / 255 * (px[i * 4 + 3] / 255); H[i] = v; sum += v; sq += v * v; }
  const dev = sqrt(max(0, sq / n - (sum / n) ** 2)), s = up * RELIEF.slope * min(RELIEF.gain, .2 / max(dev, 1e-6)) / 4 * (max(w, h) / 256), out = new Uint8ClampedArray(n * 4);
  for (let y = 0; y < h; y++) { const u = (y ? y - 1 : h - 1) * w, m = y * w, d = (y < h - 1 ? y + 1 : 0) * w; for (let x = 0; x < w; x++) { const l = x ? x - 1 : w - 1, r = x < w - 1 ? x + 1 : 0, gx = (H[u + r] + 2 * H[m + r] + H[d + r] - H[u + l] - 2 * H[m + l] - H[d + l]) * s, gy = (H[d + l] + 2 * H[d + x] + H[d + r] - H[u + l] - 2 * H[u + x] - H[u + r]) * s, q = 127.5 / hypot(gx, gy, 1), o = (m + x) * 4; out[o] = 127.5 - gx * q; out[o + 1] = 127.5 + gy * q; out[o + 2] = 127.5 + q; out[o + 3] = 255; } } return out;
}
const half = ({ w, rgba }) => { const s = w >> 1, out = new Uint8Array(s * s * 4); for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) for (let c = 0; c < 4; c++) { const a = (y * 2 * w + x * 2) * 4 + c; out[(y * s + x) * 4 + c] = (rgba[a] + rgba[a + 4] + rgba[a + w * 4] + rgba[a + w * 4 + 4] + 2) >> 2; } return { w: s, rgba: out }; };

// 미리보기에 쓰는 값. 그림의 자리(uv, repeat, offset, turn, wrap)까지 게임과 같게 읽는다
const meanOf = new WeakMap(), mean = im => { if (!meanOf.has(im)) { let s = 0; const d = im.rgba, n = d.length / 4; for (let i = 0; i < d.length; i += 4) s += d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114; meanOf.set(im, s / n / 255); } return meanOf.get(im); };
export const plainly = im => reader({ im, uv: 0, repeat: [1, 1], offset: [0, 0], turn: 0, wrap: 'repeat' }); // 자리를 바꾸지 않은 그림(옷)
function reader(p, im = p.im) { // (u, v) → 그 자리의 점이 시작하는 번호
  const c = Math.cos(p.turn * PI / 180), s = Math.sin(p.turn * PI / 180), [a, b] = p.repeat, [x, y] = p.offset, at = p.wrap === 'clamp' ? v => min(.9999, max(0, v)) : p.wrap === 'mirror' ? v => { v = abs(v) % 2; return min(.9999, v > 1 ? 2 - v : v); } : v => v - floor(v);
  return { fit: p.uv === 1, px: im.rgba, at: (u, v) => { u *= a; v *= b; return (min(im.w - 1, floor(at(-s * u + c * v + y) * im.w)) * im.w + min(im.w - 1, floor(at(c * u + s * v + x) * im.w))) * 4; } };
}

// 여러 장을 바둑판처럼 놓은 그림의 [가로 칸, 세로 칸, 1초에 몇 장]. 왼쪽 위에서 오른쪽으로, 그다음 아래 줄로 넘긴다. 한도와 가장자리를 다듬는 정도(TRIM)는 세계의 기본 도형과 같다(public/js/shared.js의 FRAMES, textures.js의 cell)
export const FRAMES = { grid: 16, rate: 30, seconds: 60 }; const TRIM = .98;
const cellAt = ([w, h], n) => [(n % w + (1 - TRIM) / 2) / w, (floor(n / w) % h + (1 - TRIM) / 2) / h];
// 넘기는 그림들의 길이를 다른 움직임의 길이(base)에 맞춘다. 빠르기를 3%까지 바꿔 맞지 않으면 전체를 되풀이해 늘린다
export function reelTime(reels, base) {
  const one = reels.map(r => r.frames[0] * r.frames[1] / r.frames[2]), b = base || max(...one); let best = b, least = Infinity;
  for (let m = 1; b * m <= max(b, FRAMES.seconds); m++) { const off = max(...one.map(t => abs(max(1, round(b * m / t)) * t / (b * m) - 1))); if (off < least - 1e-9) { best = b * m; least = off; } if (off <= .03) break; } return best;
}
export function reelKeys({ frames: f }, whole) { const n = f[0] * f[1], k = max(1, round(whole * f[2] / n)) * n; return { T: Array.from({ length: k + 1 }, (_, i) => i * whole / k), V: Array.from({ length: k + 1 }, (_, i) => cellAt(f, i % n)).flat() }; } // 끝의 자세는 첫 장이다. 마지막 장도 같은 동안 보인다

// 재질을 모으는 곳. 같은 그림은 한 번만 담는다
export function surfaces({ bad, png, images, materials }) {
  const pics = [], made = new Map(), textures = [], samplers = [], used = new Set(), notes = new Set(), seen = new Map(), reels = new WeakMap(), say = v => String(v).slice(0, 30), own = new Set(); // own: 재질 이름(finish)의 무늬
  const find = v => (typeof v === 'string' ? images.get(v) : own.has(v) && v) || bad(`그림이 없습니다: ${say(v)}. image_draw로 먼저 그리세요`), keep = im => { let i = pics.findIndex(p => p === im || p.bytes.equals(im.bytes)); if (i < 0) { i = pics.push(im) - 1; if (pics.length > 16) bad('한 모델의 그림은 16개까지입니다'); if (pics.reduce((s, p) => s + p.w * p.w, 0) > 8 * 1024 * 1024) bad('그림이 너무 큽니다. 한 모델의 그림은 1024×1024로 8장까지의 크기입니다. size를 줄이세요'); } return i; };
  const once = (key, f) => { if (!made.has(key)) { const { w, rgba } = f(); made.set(key, { w, rgba, bytes: png(w, w, rgba) }); } return made.get(key); }, ids = new Map(), idOf = im => { if (!ids.has(im)) ids.set(im, ids.size); return ids.get(im); };
  const picOf = id => { const im = once(`f${id}`, () => pattern(id)); own.add(im); return im; };
  const bumped = (im, up) => once(`n${idOf(im)}${up}`, () => { while (im.w > RELIEF.base) im = half(im); return { w: im.w, rgba: normalsOf(im.rgba, im.w, im.w, up) }; });
  const packed = l => once(`p${l.map(im => (im ? idOf(im) : '-'))}`, () => { const w = max(...l.map(im => im?.w ?? 0)), out = new Uint8Array(w * w * 4).fill(255); l.forEach((im, c) => { if (im) for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const o = (floor(y * im.w / w) * im.w + floor(x * im.w / w)) * 4, d = im.rgba; out[(y * w + x) * 4 + c] = round(d[o] * .299 + d[o + 1] * .587 + d[o + 2] * .114); } }); return { w, rgba: out }; }); // 흑백 그림 셋 → 가림(R), 거칠기(G), 금속성(B)

  function place(v, at) { // "img1" 또는 { image, uv, repeat, … }
    const o = isObj(v) ? v : { image: v }, no = Object.keys(o).find(k => !PLACE.includes(k)); if (no !== undefined) bad(`${at}에 '${say(no)}' 항목은 없습니다. 쓸 수 있는 것: ${PLACE.join(', ')}`);
    const two = (k, d) => (o[k] === undefined ? d : Array.isArray(o[k]) && o[k].length === 2 && o[k].every(x => Number.isFinite(x) && abs(x) <= 1000) ? o[k] : bad(`${at}.${k}: [가로, 세로]입니다`)), pick = (k, T, d) => (o[k] === undefined ? d : typeof o[k] === 'string' && hasOwn(T, o[k]) ? o[k] : bad(`${at}.${k}: ${Object.keys(T).join(', ')} 가운데 하나입니다`)); if (o.turn !== undefined && !(abs(o.turn) <= 3600)) bad(`${at}.turn: -3600~3600의 수입니다`);
    if (o.frames !== undefined) {
      const f = o.frames, cells = x => Number.isInteger(x) && x >= 1 && x <= FRAMES.grid; if (!Array.isArray(f) || f.length !== 3 || !cells(f[0]) || !cells(f[1]) || f[0] * f[1] < 2 || !(f[2] >= 0 && f[2] <= FRAMES.rate)) bad(`${at}.frames: [가로 칸, 세로 칸, 1초에 몇 장]입니다. 칸은 1~${FRAMES.grid}의 정수이고 모두 두 칸 이상, 장수는 0~${FRAMES.rate}입니다`); if (f[2] && f[0] * f[1] / f[2] > FRAMES.seconds) bad(`${at}.frames: 한 바퀴는 ${FRAMES.seconds}초까지입니다. 장수를 늘리세요`);
      const x = ['repeat', 'offset', 'turn', 'wrap'].find(k => o[k] !== undefined) ?? (o.uv === 'tile' ? 'uv:"tile"' : null); if (x) bad(`${at}: frames는 한 면에 한 칸씩 보이므로 ${x}와 함께 쓸 수 없습니다`); const im = find(o.image); if (im.frames && im.frames.some((n, i) => n !== f[i])) bad(`${at}.frames: 이 그림은 [${im.frames.join(', ')}]칸으로 그렸습니다. 앞의 두 수를 그렇게 적으세요`); return { im, uv: 1, repeat: [TRIM / f[0], TRIM / f[1]], offset: cellAt(f, 0), turn: 0, wrap: 'clamp', filter: pick('filter', FILTER, 'smooth'), frames: f.slice() };
    }
    return { im: find(o.image), uv: pick('uv', { tile: 0, fit: 1 }, 'tile') === 'fit' ? 1 : 0, repeat: two('repeat', [1, 1]), offset: two('offset', [0, 0]), turn: o.turn ?? 0, wrap: pick('wrap', WRAP, 'repeat'), filter: pick('filter', FILTER, 'smooth') };
  }
  const where = p => JSON.stringify([p.uv, p.repeat, p.offset, p.turn, p.wrap, p.filter, p.frames]);
  function slot(p, im, moves) { // glTF의 textureInfo
    const [magFilter, minFilter] = FILTER[p.filter], S = { magFilter, minFilter, wrapS: WRAP[p.wrap], wrapT: WRAP[p.wrap] }, put = (l, x) => { const k = JSON.stringify(x), i = l.findIndex(y => JSON.stringify(y) === k); return i < 0 ? l.push(x) - 1 : i; }, t = { index: put(textures, { source: keep(im), sampler: put(samplers, S) }) }; if (p.uv) t.texCoord = 1;
    const T = { ...((moves || p.offset.some(Boolean)) && { offset: p.offset }), ...((moves || p.turn) && { rotation: p.turn * PI / 180 }), ...((moves || p.repeat.some(v => v !== 1)) && { scale: p.repeat }) }; if (Object.keys(T).length) { t.extensions = { KHR_texture_transform: T }; used.add('KHR_texture_transform'); if (p.frames) reels.set(T, p.frames); } return t;
  }
  function build(name) {
    let m = materials(name), run = runOf(m); const at = `materials['${say(name)}']`; if (m.grain !== undefined && (!['up', 'side'].includes(m.grain) || !canGrain(m.finish) || m.image !== undefined)) bad(`${at}.grain: up(세로)이나 side(가로)이고, 결이 있는 finish(${Object.keys(FINISHES).filter(canGrain).join(', ')})와 함께 씁니다`); if (m.finish !== undefined) { if (typeof m.finish !== 'string' || !hasOwn(FINISHES, m.finish)) bad(`${at}: 없는 재질입니다: ${say(m.finish)}. finish는 ${Object.keys(FINISHES).join(', ')} 가운데 하나입니다`); m = dress(m, picOf); } const no = Object.keys(m).find(k => !FIELDS.includes(k)); if (no !== undefined) bad(`${at}에 '${say(no)}' 항목은 없습니다. 쓸 수 있는 것: ${[...FIELDS, 'grain'].join(', ')}`);
    for (const [k, [lo, hi]] of Object.entries(NUMS)) if (m[k] !== undefined && !(typeof m[k] === 'number' && m[k] >= lo && m[k] <= hi)) bad(`${at}.${k}: ${lo}~${hi}의 수입니다`); const hue = (v, k) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : bad(`${at}.${k}: "#rrggbb"입니다`)); for (const k of COLORS) if (m[k] !== undefined) hue(m[k], k); for (const k of FLAGS) if (m[k] !== undefined && typeof m[k] !== 'boolean') bad(`${at}.${k}: true나 false입니다`);
    const P = Object.fromEntries(PICS.filter(k => m[k] !== undefined).map(k => [k, place(m[k], `${at}.${k}`)])), lively = m.anim === undefined ? null : readLive(m.anim, at), slides = !!lively && lively.keys.some(k => ['offset', 'repeat', 'turn'].some(q => hasOwn(k, q))), S = (p, im = p.im) => slot(p, im, slides);
    const first = m.color ?? (m.image !== undefined ? '#ffffff' : '#cccccc'), a = m.alpha ?? 1, o = { name, pbrMetallicRoughness: { baseColorFactor: [...rgb(first), a], metallicFactor: m.metal ?? (P.metal_image ? 1 : 0), roughnessFactor: m.rough ?? (P.rough_image ? 1 : .7) } }, X = {}, B = o.pbrMetallicRoughness, ext = (k, v) => { X[k] = v; used.add(k); };
    if (P.image) B.baseColorTexture = S(P.image); if (m.cut !== undefined && (m.blend || a < 1)) bad(`${at}: cut(구멍)과 blend, alpha(반투명)는 함께 쓸 수 없습니다`); if (m.cut !== undefined && !P.image) bad(`${at}: cut은 image와 함께 씁니다. 그 그림의 투명한 곳을 잘라 냅니다`); if (m.cut !== undefined) { o.alphaMode = 'MASK'; o.alphaCutoff = m.cut; } else if (a < 1 || m.blend || lively?.keys.some(k => k.alpha < 1)) o.alphaMode = 'BLEND'; if (m.double) o.doubleSided = true;
    const { rough_image: R, metal_image: M, ao_image: O } = P; if (R && M && where(R) !== where(M)) bad(`${at}: rough_image와 metal_image는 uv, repeat, offset, turn, wrap, filter가 같아야 합니다`); const both = R || M, one = O && both && where(O) === where(both); if (both) B.metallicRoughnessTexture = S(both, packed([one ? O.im : null, R?.im, M?.im])); if (O) { o.occlusionTexture = S(O, one ? packed([O.im, R?.im, M?.im]) : O.im); if (m.ao !== undefined) o.occlusionTexture.strength = m.ao; } else if (m.ao !== undefined) bad(`${at}: ao는 ao_image와 함께 씁니다`);
    if (P.normal_image && (P.bump_image || m.relief !== undefined)) bad(`${at}: normal_image는 relief, bump_image와 함께 쓸 수 없습니다. 하나만 적으세요`); if (m.normal !== undefined && !P.normal_image) bad(`${at}: normal은 normal_image의 세기입니다. 다른 요철의 세기는 relief에 적으세요`); if (P.normal_image) o.normalTexture = { ...S(P.normal_image), scale: m.normal ?? 1 };
    else if (P.bump_image || m.relief !== undefined) { const from = P.bump_image || P.image || bad(`${at}: relief는 image나 bump_image가 있어야 합니다. 그 밝기를 높이로 봅니다`), k = m.relief ?? .5; if (k) o.normalTexture = { ...S(from, bumped(from.im, k < 0 ? -1 : 1)), scale: abs(k) }; }
    const animated = lively?.keys.some(k => hasOwn(k, 'glow') || hasOwn(k, 'glow_color')), g = m.glow ?? (P.glow_image || m.glow_color ? 1 : 0); if (g || animated) { o.emissiveFactor = rgb(m.glow_color ?? (P.glow_image ? '#ffffff' : first)); if (P.glow_image) o.emissiveTexture = S(P.glow_image); if (g !== 1 || animated) { if (g > 1 || animated) ext('KHR_materials_emissive_strength', { emissiveStrength: g }); else o.emissiveFactor = o.emissiveFactor.map(v => v * g); } }
    for (const [k, [e, F, lone, base]] of Object.entries(GROUPS)) {
      if (m[k] === undefined) continue; const v = isObj(m[k]) ? m[k] : { [lone]: m[k] }, x = { ...base }, odd = Object.keys(v).find(q => !hasOwn(F, q)); if (odd !== undefined) bad(`${at}.${k}에 '${say(odd)}' 항목은 없습니다. 쓸 수 있는 것: ${Object.keys(F).join(', ')}`);
      for (const [q, w] of Object.entries(v)) { const [to, lo, hi, by = 1] = F[q], why = `${at}.${k}.${q}`; if (lo === 'color') x[to] = rgb(hue(w, `${k}.${q}`)); else if (typeof lo === 'string') x[to] = S(place(w, why)); else x[to] = typeof w === 'number' && w >= lo && w <= hi ? w * by : bad(`${why}: ${lo}~${hi}의 수입니다`); } ext(`KHR_materials_${e}`, x);
    }
    const V = X.KHR_materials_volume, T = X.KHR_materials_transmission, D = X.KHR_materials_diffuse_transmission, Q = X.KHR_materials_iridescence; if (V?.attenuationColor && V.attenuationDistance === undefined && V.thicknessFactor > 0) V.attenuationDistance = V.thicknessFactor; /* 거리가 없으면 색이 보이지 않는다 */ if (V && !T && !D) bad(`${at}: volume은 transmission과 함께 씁니다`); if (V && !V.thicknessFactor && !V.thicknessTexture && (V.attenuationColor || V.attenuationDistance !== undefined)) bad(`${at}: volume의 color와 distance에는 thickness도 적습니다`); /* 두께가 없으면 색이 보이지 않는다 */ if (V?.thicknessTexture && !V.thicknessFactor) bad(`${at}: volume의 image에는 thickness도 적습니다`); if (V && m.double) bad(`${at}: volume은 속이 찬 모양에 쓰므로 double과 함께 쓸 수 없습니다`); if (m.dispersion !== undefined && !(V?.thicknessFactor > 0)) bad(`${at}: dispersion은 두께가 있는 volume과 함께 씁니다`);
    if (Q && (Q.iridescenceThicknessMinimum ?? 100) > (Q.iridescenceThicknessMaximum ?? 400)) bad(`${at}: iridescence의 min은 max보다 클 수 없습니다`); if (m.ior !== undefined) ext('KHR_materials_ior', { ior: m.ior }); if (m.dispersion !== undefined) ext('KHR_materials_dispersion', { dispersion: m.dispersion }); if (D) notes.add('diffuse_transmission은 비슷한 모습으로 대신한다. 뒤에서 받은 빛이 비쳐 보인다');
    if (m.unlit) { const x = Object.keys(X).find(k => k !== 'KHR_materials_unlit') || (o.normalTexture || o.emissiveFactor || both || O || m.rough !== undefined || m.metal !== undefined ? 'relief, glow, rough_image' : ''); if (x) bad(`${at}: unlit은 빛을 받지 않으므로 color, image, alpha, cut, double하고만 씁니다`); ext('KHR_materials_unlit', {}); }
    if (Object.keys(X).length) o.extensions = X; const maps = []; (function count(v) { for (const [k, x] of Object.entries(v)) if (isObj(x)) { if (/Texture$/.test(k)) maps.push(k); else count(x); } })(o); if (maps.length + (both ? 1 : 0) + 3 + (T ? 1 : 0) > 16) notes.add(`${at}: 그림이 많아 어떤 기기에서는 덜 중요한 것이 꺼진다. 그림을 12장까지로 줄이면 모두 보인다`);
    const base = { color: rgb(first), alpha: a, glow: g, glow_color: o.emissiveFactor, metal: B.metallicFactor, rough: B.roughnessFactor, clearcoat: X.KHR_materials_clearcoat?.clearcoatFactor, transmission: T?.transmissionFactor, iridescence: Q?.iridescenceFactor }, spots = []; (function walk(v, path) { for (const [k, x] of Object.entries(v)) if (isObj(x)) { if (/Texture$/.test(k)) spots.push([`${path}/${k}`, x]); else walk(x, `${path}/${k}`); } })(o, '');
    const reel = spots.flatMap(([path, x]) => { const frames = reels.get(x.extensions?.KHR_texture_transform); return frames ? [{ path: `${path}/extensions/KHR_texture_transform/offset`, frames }] : []; }); if (slides && reel.length) bad(`${at}: frames가 있는 재질의 anim에는 offset, repeat, turn을 쓸 수 없습니다`);
    if (lively) { for (const k of ['clearcoat', 'transmission', 'iridescence']) if (lively.keys.some(q => hasOwn(q, k)) && base[k] === undefined) bad(`${at}: anim으로 움직이는 값은 재질에도 적어야 합니다: ${k}`); if (slides && !spots.length) bad(`${at}: offset, repeat, turn은 그림이 있는 재질에만 씁니다`); lively.tracks = tracks(lively, base, spots, { P: Object.values(P)[0] }); }
    const lookOf = () => {
      const E = k => X[`KHR_materials_${k}`], c = E('clearcoat'), h = E('sheen'), i = E('iridescence'), avg = (v, q) => (isObj(v) && v.image ? mean(find(isObj(v.image) ? v.image.image : v.image)) : q ?? 1), strong = E('emissive_strength')?.emissiveStrength ?? 1, bump = o.normalTexture && (P.normal_image ? reader(P.normal_image) : reader(P.bump_image || P.image, bumped((P.bump_image || P.image).im, (m.relief ?? .5) < 0 ? -1 : 1)));
      return { c: [1, 3, 5].map(i => parseInt(first.slice(i, i + 2), 16)), im: P.image && reader(P.image), alpha: a, cut: m.cut, blend: o.alphaMode === 'BLEND', both: !!m.double, bright: !!m.unlit, bump, lift: o.normalTexture?.scale ?? 0, glowing: P.glow_image && o.emissiveFactor ? reader(P.glow_image) : null,
        gloss: m.unlit ? null : glossOf({ metal: B.metallicFactor * (M ? mean(M.im) : 1), rough: B.roughnessFactor * (R ? mean(R.im) : 1), ior: m.ior, coat: (c?.clearcoatFactor ?? 0) * avg(m.clearcoat), coatRough: c?.clearcoatRoughnessFactor ?? 0, sheen: h?.sheenColorFactor, sheenRough: h?.sheenRoughnessFactor ?? 0, trans: (T?.transmissionFactor ?? 0) * avg(m.transmission), tint: V?.attenuationColor, thick: V?.thicknessFactor ?? 0, far: V?.attenuationDistance, irid: (i?.iridescenceFactor ?? 0) * avg(m.iridescence), film: i?.iridescenceIor, nm: i?.iridescenceThicknessMaximum, through: D?.diffuseTransmissionFactor ?? 0, throughColor: D?.diffuseTransmissionColorFactor, glow: o.emissiveFactor?.map(v => v * strong) }) };
    };
    if (m.tile !== undefined && !spots.some(([, x]) => x.texCoord !== 1)) notes.add(`${at}.tile은 쓰이지 않았다. tile은 uv가 "tile"인 그림에만 듣는다`);
    return { o, need: { tan: !!o.normalTexture || !!X.KHR_materials_clearcoat?.clearcoatNormalTexture || !!X.KHR_materials_anisotropy, fit: spots.some(([, x]) => x.texCoord === 1), grain: !!X.KHR_materials_anisotropy && !o.normalTexture && !X.KHR_materials_clearcoat?.clearcoatNormalTexture && !X.KHR_materials_anisotropy.anisotropyTexture /* 그림이 없으면 결이 모양의 세로축을 따라 감긴다 */ }, run: P.image || maps.length ? run ?? 'side' : null, tile: m.tile ?? 1, live: lively, reels: reel.filter(r => r.frames[2]), shown: lookOf() };
  }

  // ---------- 움직이는 재질 ----------
  const MOVES = { color: 'color', glow_color: 'color', alpha: [0, 1], glow: [0, 20], metal: [0, 1], rough: [0, 1], clearcoat: [0, 1], transmission: [0, 1], iridescence: [0, 1], turn: [-3600, 3600], offset: 2, repeat: 2 };
  const PATH = { metal: '/pbrMetallicRoughness/metallicFactor', rough: '/pbrMetallicRoughness/roughnessFactor', glow: '/extensions/KHR_materials_emissive_strength/emissiveStrength', glow_color: '/emissiveFactor', clearcoat: '/extensions/KHR_materials_clearcoat/clearcoatFactor', transmission: '/extensions/KHR_materials_transmission/transmissionFactor', iridescence: '/extensions/KHR_materials_iridescence/iridescenceFactor' };
  function readLive(a, at) {
    const { keys, time, ease } = readKeys(a, `${at}.anim`, Object.keys(MOVES), bad); for (const k of keys) for (const [q, v] of Object.entries(k)) { if (q === 't') continue; const s = MOVES[q], why = `${at}.anim.${q}`; if (s === 'color') { if (!(typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v))) bad(`${why}: "#rrggbb"입니다`); } else if (s === 2) { if (!(Array.isArray(v) && v.length === 2 && v.every(x => abs(x) <= 1000))) bad(`${why}: [가로, 세로]입니다`); } else if (!(typeof v === 'number' && v >= s[0] && v <= s[1])) bad(`${why}: ${s[0]}~${s[1]}의 수입니다`); }
    return { keys, ease, A: { time } };
  }
  function tracks({ keys }, base, spots, { P }) { // → [{ path, type, n, values: 자세마다의 값 }]. 적지 않은 값은 앞 자세를 이어 간다
    const run = (k, first, f = v => v) => { let was = first; return keys.map(q => (was = hasOwn(q, k) ? f(q[k]) : was)); }, uses = k => keys.some(q => hasOwn(q, k)), out = [], add = (path, values, type) => out.push({ path, type, n: { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[type], values });
    if (uses('color') || uses('alpha')) { const c = run('color', base.color, rgb), a = run('alpha', base.alpha); add('/pbrMetallicRoughness/baseColorFactor', c.map((v, i) => [...v, a[i]]), 'VEC4'); } if (uses('glow_color')) add(PATH.glow_color, run('glow_color', base.glow_color, rgb), 'VEC3'); for (const k of ['metal', 'rough', 'glow', 'clearcoat', 'transmission', 'iridescence']) if (uses(k)) add(PATH[k], run(k, base[k]).map(v => [v]), 'SCALAR');
    for (const [k, to, type, f, first] of [['offset', 'offset', 'VEC2', v => v, P?.offset], ['repeat', 'scale', 'VEC2', v => v, P?.repeat], ['turn', 'rotation', 'SCALAR', v => [v * PI / 180], [(P?.turn ?? 0) * PI / 180]]]) if (uses(k)) for (const [path] of spots) add(`${path}/extensions/KHR_texture_transform/${to}`, run(k, first, f), type); return out;
  }
  return { of(name) { if (!seen.has(name)) seen.set(name, build(name)); return seen.get(name); }, pics, textures, samplers, used, notes };
}

// 시각이 적힌 자세들 { keys: [{ t, … }], ease }. 0에서 시작해 0.05초 이상씩 커지고 60초까지다
export function readKeys(a, at, allow, bad) {
  if (!isObj(a) || !Array.isArray(a.keys) || a.keys.length < 2 || a.keys.length > 64) bad(`${at}: { keys:[{ t, … }] }이고 자세를 2~64개 적습니다`); const no = Object.keys(a).find(k => !['keys', 'ease'].includes(k)); if (no !== undefined) bad(`${at}에 '${no.slice(0, 30)}' 항목은 없습니다. 쓸 수 있는 것: keys, ease`); if (a.ease !== undefined && !['smooth', 'linear'].includes(a.ease)) bad(`${at}.ease: smooth, linear 가운데 하나입니다`);
  const keys = a.keys.map((k, i) => { if (!isObj(k) || !Number.isFinite(k.t)) bad(`${at}.keys[${i}]: t(초)가 필요합니다`); const x = Object.keys(k).find(q => q !== 't' && !allow.includes(q)); if (x !== undefined) bad(`${at}.keys에 '${x.slice(0, 30)}' 항목은 없습니다. 쓸 수 있는 것: ${['t', ...allow].join(', ')}`); return { ...k, t: round(k.t * 20) / 20 }; });
  if (keys[0].t !== 0 || keys.some((k, i) => i && k.t <= keys[i - 1].t) || keys.at(-1).t > 60) bad(`${at}: t는 0에서 시작해 0.05초 이상씩 커지고 60초까지입니다`); return { keys, time: keys.at(-1).t, ease: a.ease ?? 'smooth' };
}
// 자세들을 정한 길이까지 되풀이해 적는다. smooth는 기울기가 0인 CUBICSPLINE이다(자세마다 천천히 멈춘다)
export function lay({ keys, ease, A }, values, whole) {
  const T = [], V = []; for (let c = 0; c < round(whole / A.time); c++) keys.forEach((k, j) => { if (c && !j) { if (values[0].every((v, i) => abs(v - values.at(-1)[i]) < 1e-6)) return; } T.push(c * A.time + k.t + (c && !j ? .001 : 0)); if (ease === 'smooth') { const z = values[j].map(() => 0); V.push(...z, ...values[j], ...z); } else V.push(...values[j]); }); return { T, V, interpolation: ease === 'smooth' ? 'CUBICSPLINE' : 'LINEAR' };
}
