// model_make의 미리보기에서 반사, 코팅, 천, 유리, 무지갯빛, 발광을 어림한다. 게임의 재질과 똑같지는 않고, 무엇으로 만든 것인지 알아볼 만큼이다.
// 세계의 server/gloss.js와 같은 식이다. 고치면 두 곳을 함께 고친다(그쪽 시험이 견준다)
const { min, max, abs, cos, sqrt, hypot, PI } = Math, clamp = (v, a = 0, b = 1) => min(b, max(a, v)), ease = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const GROUND = [185, 177, 154], EDGE = [223, 233, 234], SKY = [111, 163, 207], WAVE = [650, 532, 450], sky = (y, j) => (y < -.02 ? GROUND[j] : EDGE[j] + (SKY[j] - EDGE[j]) * min(1, max(0, y) * 1.4)); // 비치는 하늘과 땅. 올리기 미리보기(reflect.js의 skyFor)와 같은 색
export const show = v => 255 * clamp(v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055); // 빛의 세기(linear) → 화면의 값

// 재질의 값 → 칠할 때 쓰는 값. 평범한 재질이면 null이고, 그때는 부르는 쪽이 하던 대로 칠한다. 색은 모두 linear 0~1
export function glossOf({ metal = 0, rough = 1, ior = 1.5, coat = 0, coatRough = 0, sheen = null, sheenRough = 0, trans = 0, tint = null, thick = 0, far = Infinity, irid = 0, film = 1.3, nm = 400, through = 0, throughColor = [1, 1, 1], glow = null }) {
  const smooth = r => 1 - ease(.35, .85, r), k = smooth(rough), clear = trans * (1 - metal), lit = glow && max(...glow) > .001; if (!(metal * k > .02 || coat > 0 || (sheen && max(...sheen) > 0) || clear > .01 || irid > 0 || through > 0 || lit)) return null;
  return { metal, rough, k, f0: ((ior - 1) / (ior + 1)) ** 2, coat, ck: smooth(coatRough), coatRough, sheen: sheen && max(...sheen) > 0 ? sheen.map(show) : null, soft: .6 + 1.4 * (1 - sheenRough), clear, tint: [0, 1, 2].map(j => (tint && thick > 0 && far < Infinity ? max(tint[j], 1e-4) ** (thick / far / 2.2) : 1)), irid, film, nm, through, throughColor: throughColor.map(v => show(v) / 255), glow: lit ? glow.map(v => show(min(v, 1)) + 60 * clamp((v - 1) / 3)) : null };
}
const spark = (r, nh) => { const a = max(.04, r) ** 2; return max(0, nh) ** clamp(2 / (a * a) - 2, 2, 3000) * (1 - .8 * clamp(r)); }; // 해의 반짝임
// s: glossOf의 답, base: 화면의 색 0~255, L: 부르는 쪽이 셈한 밝기, n v sun: 법선, 눈 쪽, 해 쪽(길이 1). out[0~2]는 색, out[3~5]는 뒤의 색을 비치게 하는 비율
export function gloss(s, base, L, n, v, sun, out) {
  const nv = clamp(abs(n[0] * v[0] + n[1] * v[1] + n[2] * v[2])), edge = (1 - nv) ** 5, F = s.f0 + (1 - s.f0) * edge, up = 2 * nv * n[1] - v[1], ns = n[0] * sun[0] + n[1] * sun[1] + n[2] * sun[2], hx = v[0] + sun[0], hy = v[1] + sun[1], hz = v[2] + sun[2], nh = ns > 0 ? (n[0] * hx + n[1] * hy + n[2] * hz) / (hypot(hx, hy, hz) || 1) : 0;
  const H = spark(s.rough, nh), C = s.coat * s.ck * (.04 + .96 * edge), Hc = s.coat ? s.coat * spark(s.coatRough, nh) : 0, mirror = s.metal * s.k, thin = s.irid ? 4 * PI * s.film * s.nm * sqrt(1 - (1 - nv * nv) / (s.film * s.film)) : 0, haze = s.clear * ease(.1, .7, s.rough) * .3, rim = s.sheen ? (1 - nv) ** s.soft * .9 * L : 0, back = s.through * 255 * (.45 + .5 * max(0, -ns));
  for (let j = 0; j < 3; j++) {
    const b = base[j], E = sky(up, j); let c = b * L * (1 - mirror) * (1 - s.clear) * (1 - s.through) + E * (mirror * b / 255 + (1 - s.metal) * s.k * F) + 255 * H * (s.metal * b / 255 + (1 - s.metal) * .35 * s.k) + b * L * haze;
    if (s.irid) { const w = s.irid * min(.8, s.metal * s.k * .7 + (1 - s.metal) * s.k * (F + .08)); c = c * (1 - w * (1 - .5 * s.clear)) + E * (.5 + .5 * cos(thin / WAVE[j])) * w; } if (s.coat) c = c * (1 - C) + E * C + 255 * Hc * .6; if (rim) c += s.sheen[j] * rim; if (back) c += s.throughColor[j] * back; if (s.glow) c += s.glow[j];
    out[j] = min(255, c); out[3 + j] = s.clear * (1 - F) * (1 - haze) * s.tint[j] * b / 255;
  }
  return out;
}
