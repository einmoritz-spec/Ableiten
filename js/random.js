// Zufallsfunktionen mit „schönen“ Extremstellen und passendem Bildausschnitt

// ---------- Brüche ----------
const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
class Frac {
  constructor(n, d = 1) {
    if (d < 0) { n = -n; d = -d; }
    const g = gcd(n, d) || 1;
    this.n = n / g; this.d = d / g;
  }
  add(o) { return new Frac(this.n * o.d + o.n * this.d, this.d * o.d); }
  mul(o) { return new Frac(this.n * o.n, this.d * o.d); }
  div(k) { return new Frac(this.n, this.d * k); }
  neg() { return new Frac(-this.n, this.d); }
  get val() { return this.n / this.d; }
  get zero() { return this.n === 0; }
  abs() { return new Frac(Math.abs(this.n), this.d); }
  toString(decimal = true) {
    if (this.d === 1) return String(this.n);
    if (decimal && [2, 4, 5, 10, 20, 25].includes(this.d)) return String(+(this.n / this.d).toFixed(3));
    return `${this.n}/${this.d}`;
  }
}
const F = (n, d) => new Frac(n, d);

const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const shuffle = (arr) => arr.map((v) => [Math.random(), v]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);

// Koeffizienten (aufsteigend) → Ausdruck wie „1/4x^3 - 3/8x^2 + 2“
function polyToString(c) {
  const decimal = c.every((co) => [1, 2, 4, 5, 10].includes(co.d));
  const parts = [];
  for (let k = c.length - 1; k >= 0; k--) {
    const co = c[k];
    if (co.zero) continue;
    const neg = co.n < 0;
    const a = co.abs();
    let body;
    if (k === 0) body = a.toString(decimal);
    else {
      const coef = a.n === 1 && a.d === 1 ? '' : a.toString(decimal);
      body = coef + (k === 1 ? 'x' : `x^${k}`);
    }
    if (!parts.length) parts.push((neg ? '-' : '') + body);
    else parts.push((neg ? '- ' : '+ ') + body);
  }
  return parts.length ? parts.join(' ') : '0';
}

const evalPoly = (c, x) => c.reduce((s, co, k) => s + co.val * x ** k, 0);

// f′(x) = a · Π(x − rᵢ)  →  Koeffizienten von f (aufsteigend), Konstante 0
function integrateFromRoots(roots, a) {
  let p = [F(1)];
  for (const r of roots) {
    const next = Array.from({ length: p.length + 1 }, () => F(0));
    p.forEach((co, k) => {
      next[k + 1] = next[k + 1].add(co);
      next[k] = next[k].add(co.mul(F(-r)));
    });
    p = next;
  }
  p = p.map((co) => co.mul(a));
  return [F(0), ...p.map((co, k) => co.div(k + 1))];
}

const A_CANDIDATES = [F(3), F(2), F(3, 2), F(1), F(3, 4), F(1, 2), F(2, 5), F(3, 8), F(1, 3), F(1, 4), F(1, 5), F(1, 6), F(1, 8), F(3, 16), F(1, 12)];

function polyWithRoots(roots, margin) {
  const r0 = Math.min(...roots), r1 = Math.max(...roots);
  // Kernbereich: zwischen den Extremstellen (bzw. um die einzelne Stelle herum)
  const lo = r1 - r0 >= 1 ? r0 - 0.3 : Math.max(-4.8, r0 - margin);
  const hi = r1 - r0 >= 1 ? r1 + 0.3 : Math.min(4.8, r1 + margin);
  for (const aAbs of shuffle(A_CANDIDATES)) {
    const a = Math.random() < 0.5 ? aAbs : aAbs.neg();
    const c = integrateFromRoots(roots, a);
    if (c.some((co) => ![1, 2, 3, 4, 5, 6, 8, 10, 12, 16].includes(co.d))) continue;
    const ext = [...new Set(roots)].map((r) => evalPoly(c, r));
    if (ext.some((v, i) => i && Math.abs(v - ext[i - 1]) < 0.6)) continue;
    let fMin = Infinity, fMax = -Infinity, dMax = 0;
    for (let i = 0; i <= 120; i++) {
      const x = lo + ((hi - lo) * i) / 120;
      const y = evalPoly(c, x);
      fMin = Math.min(fMin, y); fMax = Math.max(fMax, y);
      dMax = Math.max(dMax, Math.abs(roots.reduce((s, r) => s * (x - r), a.val)));
    }
    const range = fMax - fMin;
    const minRange = roots.length === 3 ? 1.6 : roots.length === 2 ? 2.2 : 1.5;
    if (range < minRange || range > 7.5 || dMax > 4.8 || dMax < 0.8) continue;
    // Kurve vertikal mittig, Konstante auf halbe Einheiten
    let shift = Math.round(-(fMax + fMin)) / 2;
    const jitter = pick([-1, -0.5, 0, 0, 0.5, 1]);
    if (fMax + shift + jitter < 4 && fMin + shift + jitter > -4) shift += jitter;
    c[0] = F(Math.round(shift * 2), 2);
    return polyToString(c);
  }
  return null;
}

function distinctRoots(count, minGap, minSpan, maxSpan) {
  for (let t = 0; t < 200; t++) {
    const r = Array.from({ length: count }, () => rand(-3, 3)).sort((a, b) => a - b);
    const gaps = r.slice(1).map((v, i) => v - r[i]);
    const span = r[r.length - 1] - r[0];
    if (gaps.every((g) => g >= minGap) && span >= minSpan && span <= maxSpan) return r;
  }
  return null;
}

// ---------- Generatoren je Typ ----------
const GENERATORS = {
  linear() {
    const m = pick([F(1, 2), F(1), F(2), F(3, 2), F(1, 3), F(1, 4), F(3, 4)]);
    const c = [F(rand(-3, 3)), Math.random() < 0.5 ? m : m.neg()];
    return polyToString(c);
  },
  quadratic() {
    return polyWithRoots([rand(-3, 3)], 2.6);
  },
  cubic() {
    if (Math.random() < 0.15) { // Sattelpunkt
      const r = rand(-2, 2);
      return polyWithRoots([r, r], 1.6);
    }
    const r = distinctRoots(2, 2, 2, 5);
    return r && polyWithRoots(r, 1.2);
  },
  quartic() {
    if (Math.random() < 0.35) { // symmetrisches W bzw. M
      const k = rand(1, 3);
      return polyWithRoots([-k, 0, k], 1);
    }
    const r = distinctRoots(3, 1, 3, 6);
    return r && polyWithRoots(r, 1);
  },
  trig() {
    for (let t = 0; t < 50; t++) {
      const A = pick([1, 1.5, 2, 2.5, 3]);
      const b = pick([0.5, 1, 1, 2]);
      if (A * b > 3.5) continue;
      const fn = pick(['sin', 'cos']);
      const p = pick([0, 0, 1, -1]);
      const d = pick([-1, 0, 0, 0, 1]);
      const sign = Math.random() < 0.25 ? '-' : '';
      const inner = (b === 1 ? 'x' : `${b}x`) + (p ? (p > 0 ? ` + ${p}` : ` - ${-p}`) : '');
      return `${sign}${A === 1 ? '' : A}${fn}(${inner})` + (d ? (d > 0 ? ` + ${d}` : ` - ${-d}`) : '');
    }
    return '2sin(x)';
  },
  exp() {
    const kind = pick(['grow', 'bell', 'bell', 'xexp']);
    if (kind === 'grow') {
      const a = pick([0.5, 1, 2]);
      const b = pick([0.5, 1, -0.5, -1]);
      const c = pick([-2, -1, 0]);
      const sign = Math.random() < 0.3 ? '-' : '';
      return `${sign}${a === 1 ? '' : a}e^(${b === 1 ? '' : b === -1 ? '-' : b}x)` + (c ? ` - ${-c}` : '');
    }
    if (kind === 'bell') {
      const a = pick([2, 3, -2, -3]);
      const k = pick([0.5, 0.25]);
      const c = pick([0, 0, -1, 1]);
      return `${a}e^(-${k}x^2)` + (c ? (c > 0 ? ` + ${c}` : ` - ${-c}`) : '');
    }
    const a = pick([1, 2]);
    return `${a === 1 ? '' : a}x·e^(-0.5x)`;
  },
};

export const CATEGORIES = [
  { id: 'linear', label: 'Gerade' },
  { id: 'quadratic', label: 'Parabel' },
  { id: 'cubic', label: 'Grad 3' },
  { id: 'quartic', label: 'Grad 4' },
  { id: 'trig', label: 'sin / cos' },
  { id: 'exp', label: 'e-Funktion' },
];

export const LEVELS = {
  easy: { label: 'Leicht', hint: 'Gerade, Parabel', cats: ['linear', 'quadratic'] },
  medium: { label: 'Mittel', hint: 'Grad 2–3, sin', cats: ['quadratic', 'cubic', 'trig'] },
  hard: { label: 'Schwer', hint: 'Grad 3–4, e-Fkt.', cats: ['cubic', 'quartic', 'trig', 'exp'] },
};

export function randomFunction(categories, avoid) {
  const pool = categories.length ? categories : ['cubic'];
  for (let t = 0; t < 40; t++) {
    const expr = GENERATORS[pick(pool)]();
    if (expr && expr !== avoid) return expr;
  }
  return '0.25x^3 - 0.375x^2 - 1.5x + 2';
}
