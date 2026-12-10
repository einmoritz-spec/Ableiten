import { compile, prettyHTML } from './parser.js';
import { derivative, analyze } from './analysis.js';
import { randomFunction, CATEGORIES } from './random.js';
import { Plane, COLORS } from './graph.js';
import { icon, hydrateIcons } from './icons.js';
import { initTooltips } from './tooltip.js';
import { Ruler } from './ruler.js';
import { buildSteps, slopePoints } from './guide.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const STORE = 'ableiten:v1';

const DEFAULT_VIEW = { xMin: -5, xMax: 5, yMin: -4.5, yMax: 4.5 };
const DEFAULT_EXPR = '1/4x^3 - 3/8x^2 - 3/2x + 2';

const PRESETS = [
  { label: 'Gerade', expr: '1/2x + 1' },
  { label: 'Parabel', expr: 'x^2 - 2' },
  { label: 'Parabel ↓', expr: '-1/2x^2 + 3' },
  { label: 'Grad 3', expr: DEFAULT_EXPR },
  { label: 'Sattelpunkt', expr: '1/4x^3 + 1' },
  { label: 'Grad 4 · W', expr: '0.1x^4 - x^2 + 1' },
  { label: 'Sinus', expr: '2sin(x)' },
  { label: 'Glocke', expr: '3e^(-0.5x^2) - 1' },
];

// ---------- Zustand ----------
const saved = (() => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } })();

const state = {
  expr: DEFAULT_EXPR,
  f: null, fp: null,
  view: { ...DEFAULT_VIEW },
  features: { extrema: [], inflections: [] },
  tool: 'pen',
  strokes: [], zeros: [], dots: [], history: [],
  help: { extrema: false, monotony: false, inflection: false, tangent: true, slopeDot: false, ...(saved.help || {}) },
  tangentX: 0.5,
  solution: false,
  categories: saved.categories?.length ? saved.categories : ['quadratic', 'cubic', 'quartic'],
  penSeen: false,
  guide: -1,
  steps: [],
};

function persist() {
  try {
    localStorage.setItem(STORE, JSON.stringify({ expr: state.expr, help: state.help, categories: state.categories }));
  } catch { /* privater Modus */ }
}

const top = new Plane($('#cvTop'), state.view);
const bottom = new Plane($('#cvBottom'), state.view);
const ruler = new Ruler();

// ---------- Funktion setzen ----------
function setFunction(expr, { resetDrawing = true } = {}) {
  let f;
  try {
    f = compile(expr);
    f(0.123);
  } catch (err) {
    $('#fnError').textContent = err.message;
    $('#fnError').hidden = false;
    return false;
  }
  $('#fnError').hidden = true;
  state.expr = expr.trim();
  state.f = f;
  state.fp = derivative(f);
  $('#fnText').innerHTML = prettyHTML(state.expr);
  $('#fnInput').value = state.expr;
  if (resetDrawing) {
    state.strokes = []; state.zeros = []; state.dots = []; state.history = [];
    closeGuide(false);
    setSolution(false);
  }
  hideToast();
  reanalyze();
  updateUrl();
  persist();
  return true;
}

function reanalyze() {
  if (!state.f) return;
  state.features = analyze(state.f, state.view.xMin, state.view.xMax);
  if (state.guide >= 0) { buildGuide(); renderGuide(); }
  requestRender();
}

function updateUrl() {
  const url = new URL(location.href);
  url.searchParams.set('f', state.expr);
  history.replaceState(null, '', url);
}

// ---------- Rendern ----------
let frame = 0;
function requestRender() {
  if (!frame) frame = requestAnimationFrame(() => { frame = 0; render(); });
}

function monotonySegments() {
  const { xMin, xMax } = state.view;
  const bounds = [xMin, ...state.features.extrema.filter((e) => e.type !== 'SP').map((e) => e.x), xMax];
  const segs = [];
  for (let i = 0; i < bounds.length - 1; i++) {
    const a = bounds[i], b = bounds[i + 1];
    const m = state.fp((a + b) / 2);
    if (Number.isFinite(m)) segs.push({ a, b, rising: m > 0 });
  }
  return segs;
}

function render() {
  const { f, fp, features } = state;
  const g = (state.guide >= 0 && state.steps[state.guide]?.show) || {};
  const help = {
    ...state.help,
    extrema: state.help.extrema || !!g.extrema,
    monotony: state.help.monotony || !!g.monotony,
    inflection: state.help.inflection || !!g.inflection,
  };
  const slopes = g.slopes && f ? slopePoints(fp, features, state.view) : [];
  const fmt = (n) => (Math.abs(n) < 0.005 ? 0 : n).toFixed(2).replace('.', ',').replace('-', '−');

  // Oben: f(x)
  top.begin();
  top.grid();
  if (f) {
    if (help.monotony) top.zones(monotonySegments(), false);
    if (help.extrema) for (const e of features.extrema) top.dashedV(e.x, top.py(e.y), top.h, COLORS.zero);
    if (help.inflection) for (const p of features.inflections) top.dashedV(p.x, top.py(p.y), top.h, COLORS.dot);
    top.curve(f, COLORS.f, 2.8);
    if (help.extrema) for (const e of features.extrema) {
      top.point(e.x, e.y, COLORS.zero, 5);
      const up = e.type === 'HP';
      top.label(e.type, e.x, e.y, '#be123c', { base: up ? 'bottom' : 'top', dy: up ? -9 : 9 });
    }
    if (help.inflection) for (const p of features.inflections) {
      top.point(p.x, p.y, COLORS.dot, 5);
      top.label('WP', p.x, p.y, '#6d28d9', { align: 'left', base: 'middle', dx: 9, dy: -9 });
    }
    for (const s of slopes) miniTangent(s.x, s.m);
    if (help.tangent) drawTangent(fmt);
  }

  // Unten: f′(x)
  bottom.begin();
  bottom.grid();
  if (f) {
    if (help.monotony) bottom.zones(monotonySegments(), true);
    if (help.extrema) for (const e of features.extrema) {
      bottom.dashedV(e.x, 0, bottom.py(0), COLORS.zero);
      bottom.cross(e.x, 0, COLORS.zero);
    }
    if (help.inflection) for (const p of features.inflections) {
      bottom.dashedV(p.x, 0, bottom.py(p.slope), COLORS.dot);
      bottom.point(p.x, p.slope, COLORS.dot);
      bottom.label(`m = ${fmt(p.slope)}`, p.x, p.slope, '#6d28d9', { align: 'left', base: 'middle', dx: 10, size: 11 });
    }
    if (help.tangent) {
      const m = fp(state.tangentX);
      if (Number.isFinite(m)) {
        bottom.dashedV(state.tangentX, 0, help.slopeDot ? bottom.py(m) : bottom.py(0), COLORS.tangent, 0.45);
        if (help.slopeDot) bottom.point(state.tangentX, m, COLORS.tangent);
      }
    }
    for (const s of slopes) {
      bottom.dashedV(s.x, 0, bottom.py(s.m), COLORS.dot, 0.35);
      bottom.point(s.x, s.m, COLORS.dot, 4.5);
    }
    if (state.solution || g.curve) bottom.curve(fp, COLORS.fp, 3.2, 0.9);
    bottom.strokes(state.strokes);
    for (const z of state.zeros) bottom.cross(z.x, 0);
    for (const d of state.dots) bottom.point(d.x, d.y, COLORS.dot);
    ruler.draw(bottom.ctx, ruler.frame(bottom.w, bottom.h));
  }
}

function miniTangent(x, m) {
  const y = state.f(x);
  if (!Number.isFinite(y)) return;
  const ux = top.w / (state.view.xMax - state.view.xMin), uy = top.h / (state.view.yMax - state.view.yMin);
  const n = Math.hypot(ux, m * uy), L = 26;
  const X = top.px(x), Y = top.py(y);
  const { ctx } = top;
  ctx.save();
  ctx.strokeStyle = COLORS.dot; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.moveTo(X - (ux / n) * L, Y + ((m * uy) / n) * L);
  ctx.lineTo(X + (ux / n) * L, Y - ((m * uy) / n) * L);
  ctx.stroke();
  ctx.restore();
  top.dashedV(x, Y, top.h, COLORS.dot, 0.3);
  top.point(x, y, COLORS.dot, 3.5);
}

function drawTangent(fmt) {
  const { f, fp } = state;
  const x0 = state.tangentX, y0 = f(x0), m = fp(x0);
  const badge = $('#tangentBadge');
  if (!Number.isFinite(y0) || !Number.isFinite(m)) { badge.hidden = true; return; }
  badge.hidden = false;
  $('#tX').textContent = fmt(x0);
  $('#tM').textContent = fmt(m);

  const { ctx } = top;
  top.dashedV(x0, top.py(y0), top.h, COLORS.tangent, 0.4);

  // Tangente mit fester Bildschirmlänge
  const unitX = top.w / (state.view.xMax - state.view.xMin);
  const unitY = top.h / (state.view.yMax - state.view.yMin);
  const len = Math.min(170, top.w * 0.22);
  const dirX = unitX, dirY = -m * unitY;
  const n = Math.hypot(dirX, dirY);
  const X = top.px(x0), Y = top.py(y0);
  ctx.save();
  ctx.strokeStyle = COLORS.tangent; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(X - (dirX / n) * len, Y - (dirY / n) * len);
  ctx.lineTo(X + (dirX / n) * len, Y + (dirY / n) * len);
  ctx.stroke();

  // Steigungsdreieck
  if (Math.abs(m) * unitY < top.h * 0.8) {
    ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]); ctx.globalAlpha = 0.8;
    ctx.beginPath();
    ctx.moveTo(X, Y);
    ctx.lineTo(top.px(x0 + 1), Y);
    ctx.lineTo(top.px(x0 + 1), top.py(y0 + m));
    ctx.stroke();
    ctx.restore();
    top.label('1', x0 + 0.5, y0, '#6d28d9', { base: m >= 0 ? 'top' : 'bottom', dy: m >= 0 ? 4 : -4 });
    top.label(fmt(m), x0 + 1, y0 + m / 2, '#6d28d9', { align: 'left', base: 'middle', dx: 6 });
  } else ctx.restore();
  top.point(x0, y0, COLORS.tangent, 6);
}

// ---------- Zeichnen & Interaktion ----------
function clampX(x) { return Math.max(state.view.xMin, Math.min(state.view.xMax, x)); }

function localPoint(plane, e) {
  const r = plane.canvas.getBoundingClientRect();
  return plane.toMath(e.clientX - r.left, e.clientY - r.top);
}

// Oben: Tangentenpunkt verschieben
let dragTangent = false;
top.canvas.addEventListener('pointerdown', (e) => {
  if (!state.help.tangent || e.button > 0) return;
  dragTangent = true;
  top.canvas.setPointerCapture(e.pointerId);
  state.tangentX = clampX(localPoint(top, e).x);
  requestRender();
});
top.canvas.addEventListener('pointermove', (e) => {
  if (!dragTangent) return;
  state.tangentX = clampX(localPoint(top, e).x);
  requestRender();
});
const stopTangent = () => { dragTangent = false; };
top.canvas.addEventListener('pointerup', stopTangent);
top.canvas.addEventListener('pointercancel', stopTangent);

// Unten: zeichnen
let stroke = null, activePointer = null;

function eraseAt(p) {
  const tx = (state.view.xMax - state.view.xMin) * 0.025;
  const ty = (state.view.yMax - state.view.yMin) * 0.04;
  const near = (q) => Math.abs(q.x - p.x) < tx && Math.abs(q.y - p.y) < ty;
  const before = state.strokes.length + state.zeros.length + state.dots.length;
  state.strokes = state.strokes.filter((s) => !s.some(near));
  state.zeros = state.zeros.filter((z) => !near({ x: z.x, y: 0 }));
  state.dots = state.dots.filter((d) => !near(d));
  if (state.strokes.length + state.zeros.length + state.dots.length !== before) {
    state.history = state.history.filter((h) => (h.type === 'stroke' ? state.strokes.includes(h.ref) : h.type === 'zero' ? state.zeros.includes(h.ref) : state.dots.includes(h.ref)));
    requestRender();
  }
}

function localPx(plane, e) {
  const r = plane.canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}
const toMath = (q) => bottom.toMath(q.x, q.y);

// Strecke: Endpunkte am Raster (½-Schritte), an Punkten und waagerecht einrasten
function snapPoint(q, start) {
  const R = 9;
  for (const d of state.dots) {
    if (Math.hypot(bottom.px(d.x) - q.x, bottom.py(d.y) - q.y) < R + 3) return { x: d.x, y: d.y };
  }
  const m = toMath(q);
  const gx = Math.round(m.x * 2) / 2, gy = Math.round(m.y * 2) / 2;
  if (Math.abs(bottom.px(gx) - q.x) < R) m.x = gx;
  if (Math.abs(bottom.py(gy) - q.y) < R) m.y = gy;
  if (start && Math.abs(bottom.py(start.y) - bottom.py(m.y)) < 8) m.y = start.y;
  return m;
}

// Gerade Striche dicht mit Punkten füllen (für Glättung und Prüfen)
function densify(a, b) {
  const n = Math.max(2, Math.ceil(Math.hypot(bottom.px(b.x) - bottom.px(a.x), bottom.py(b.y) - bottom.py(a.y)) / 4));
  return Array.from({ length: n + 1 }, (_, k) => ({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n }));
}

let mode = null;     // 'pen' | 'straight' | 'erase' | 'move' | 'rotate'
let rulerSide = 0, rulerGrab = null, lineStart = null;

bottom.canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'pen') state.penSeen = true;
  if (activePointer !== null || e.button > 0) return;
  const q = localPx(bottom, e);
  const f = ruler.frame(bottom.w, bottom.h);
  const hit = ruler.hit(f, q.x, q.y);
  const onRuler = hit === 'knob' || hit === 'body';
  // Handballen ignorieren – das Lineal darf aber mit dem Finger bewegt werden
  if (state.penSeen && e.pointerType === 'touch' && !onRuler) return;

  activePointer = e.pointerId;
  bottom.canvas.setPointerCapture(e.pointerId);
  hideToast();

  if (hit === 'knob') { mode = 'rotate'; ruler.rotating = true; requestRender(); return; }
  if (hit === 'body') { mode = 'move'; rulerGrab = { x: q.x - f.cx, y: q.y - f.cy }; bottom.canvas.style.cursor = 'grabbing'; return; }

  const p = toMath(q);
  if (state.tool === 'pen' && hit?.edge) {
    mode = 'straight';
    rulerSide = hit.edge;
    const a = toMath(ruler.project(f, q.x, q.y, rulerSide));
    stroke = [a, a];
    lineStart = a;
  } else if (state.tool === 'pen') {
    mode = 'pen';
    stroke = [p];
  } else if (state.tool === 'line') {
    mode = 'straight';
    rulerSide = 0;
    lineStart = snapPoint(q);
    stroke = [lineStart, lineStart];
  } else if (state.tool === 'zero') {
    const z = { x: p.x };
    state.zeros.push(z);
    state.history.push({ type: 'zero', ref: z });
  } else if (state.tool === 'dot') {
    const d = snapPoint(q);
    state.dots.push(d);
    state.history.push({ type: 'dot', ref: d });
  } else if (state.tool === 'eraser') {
    mode = 'erase';
    eraseAt(p);
  }
  if (stroke) {
    state.strokes.push(stroke);
    state.history.push({ type: 'stroke', ref: stroke });
  }
  requestRender();
});

bottom.canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== activePointer) {
    // Mauszeiger passend zum Lineal
    if (activePointer === null && e.pointerType === 'mouse') {
      const q = localPx(bottom, e);
      const hit = ruler.hit(ruler.frame(bottom.w, bottom.h), q.x, q.y);
      bottom.canvas.style.cursor = hit === 'knob' ? 'alias' : hit === 'body' ? 'grab' : '';
    }
    return;
  }
  const f = ruler.frame(bottom.w, bottom.h);
  const q = localPx(bottom, e);
  if (mode === 'move') {
    ruler.fx = Math.max(0, Math.min(1, (q.x - rulerGrab.x) / bottom.w));
    ruler.fy = Math.max(0, Math.min(1, (q.y - rulerGrab.y) / bottom.h));
  } else if (mode === 'rotate') {
    ruler.rotateTo(f, q.x, q.y);
  } else if (mode === 'straight') {
    stroke[1] = rulerSide ? toMath(ruler.project(f, q.x, q.y, rulerSide)) : snapPoint(q, lineStart);
  } else if (mode === 'pen') {
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    const minD = (state.view.xMax - state.view.xMin) / 600;
    for (const ev of events) {
      const p = toMath(localPx(bottom, ev));
      const last = stroke[stroke.length - 1];
      if (Math.hypot(p.x - last.x, p.y - last.y) > minD) stroke.push(p);
    }
  } else if (mode === 'erase') {
    eraseAt(toMath(q));
  } else return;
  requestRender();
});

const endDraw = (e) => {
  if (e.pointerId !== activePointer) return;
  if (mode === 'straight' && stroke) {
    const [a, b] = stroke;
    const len = Math.hypot(bottom.px(b.x) - bottom.px(a.x), bottom.py(b.y) - bottom.py(a.y));
    if (len < 3) undo();
    else stroke.splice(0, 2, ...densify(a, b));
  }
  if (mode === 'move') bottom.canvas.style.cursor = '';
  ruler.rotating = false;
  mode = null; stroke = null; activePointer = null; lineStart = null;
  requestRender();
};
bottom.canvas.addEventListener('pointerup', endDraw);
bottom.canvas.addEventListener('pointercancel', endDraw);

// Mausrad: über dem Lineal drehen, sonst zoomen (beide Ebenen gemeinsam)
for (const plane of [top, bottom]) {
  plane.canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (plane === bottom) {
      const q = localPx(bottom, e);
      if (ruler.hit(ruler.frame(bottom.w, bottom.h), q.x, q.y)) {
        ruler.rotateBy((Math.sign(e.deltaY) * Math.PI) / 180);
        requestRender();
        return;
      }
    }
    const p = localPoint(plane, e);
    zoom(e.deltaY > 0 ? 1.12 : 1 / 1.12, p.x, p.y);
  }, { passive: false });
}

function zoom(factor, cx, cy) {
  const v = state.view;
  cx ??= (v.xMin + v.xMax) / 2;
  cy ??= (v.yMin + v.yMax) / 2;
  const w = (v.xMax - v.xMin) * factor, h = (v.yMax - v.yMin) * factor;
  if (w < 1 || w > 80) return;
  const rx = (cx - v.xMin) / (v.xMax - v.xMin), ry = (cy - v.yMin) / (v.yMax - v.yMin);
  v.xMin = cx - rx * w; v.xMax = v.xMin + w;
  v.yMin = cy - ry * h; v.yMax = v.yMin + h;
  state.tangentX = clampX(state.tangentX);
  reanalyze();
}
function resetView() {
  Object.assign(state.view, DEFAULT_VIEW);
  reanalyze();
}

// ---------- Prüfen ----------
function check() {
  const pts = state.strokes.flat();
  if (pts.length < 8) {
    showToast('Zeichne zuerst f′(x) ins untere Feld.', 'warn');
    return;
  }
  setSolution(true);
  const { xMin, xMax, yMin, yMax } = state.view;
  const tol = (yMax - yMin) * 0.08;
  let hits = 0, valid = 0, err = 0;
  const bins = new Array(40).fill(false);
  for (const p of pts) {
    if (p.x < xMin || p.x > xMax) continue;
    const t = state.fp(p.x);
    if (!Number.isFinite(t)) continue;
    const d = Math.abs(p.y - t);
    valid++; err += d;
    if (d <= tol) hits++;
    // Abdeckung nur zählen, wo die echte Ableitung sichtbar ist oder getroffen wurde
    bins[Math.min(39, Math.floor(((p.x - xMin) / (xMax - xMin)) * 40))] = true;
  }
  let needed = 0, covered = 0;
  for (let i = 0; i < 40; i++) {
    const t = state.fp(xMin + ((i + 0.5) / 40) * (xMax - xMin));
    if (Number.isFinite(t) && t >= yMin && t <= yMax) { needed++; if (bins[i]) covered++; }
  }
  const rate = valid ? Math.round((hits / valid) * 100) : 0;
  const cov = needed ? Math.round((covered / needed) * 100) : 100;

  const targets = state.features.extrema.map((e) => e.x);
  const zTol = (xMax - xMin) * 0.03;
  const okZeros = targets.filter((x) => state.zeros.some((z) => Math.abs(z.x - x) < zTol)).length;

  const parts = [`<b>${rate} %</b> getroffen`, `<b>${cov} %</b> abgedeckt`];
  if (state.zeros.length || targets.length) parts.push(`Nullstellen <b>${okZeros}/${targets.length}</b>`);
  const score = Math.min(rate, cov);
  showToast(parts.join('<span class="sep"></span>'), score >= 80 ? 'good' : score >= 50 ? 'mid' : 'bad');
}

let toastTimer = 0;
function showToast(html, tone) {
  const t = $('#toast');
  t.className = `toast ${tone}`;
  $('#toastText').innerHTML = html;
  t.hidden = false;
  clearTimeout(toastTimer);
}
function hideToast() { $('#toast').hidden = true; }

// ---------- Bedienelemente ----------
function setSolution(on) {
  state.solution = on;
  syncSolutionBtn();
  requestRender();
}

function syncSolutionBtn() {
  const on = state.solution || state.guide >= 0;
  const b = $('#btnSolution');
  b.classList.toggle('on', on);
  b.querySelector('.ic').outerHTML = icon(on ? 'eyeOff' : 'eye');
}

// ---------- Lösungsweg ----------
function buildGuide() {
  state.steps = buildSteps({ f: state.f, fp: state.fp, features: state.features, view: state.view, segments: monotonySegments() });
}

function openGuide() {
  if (!state.f) return;
  hideToast();
  buildGuide();
  state.guide = 0;
  $('#guide').hidden = false;
  renderGuide();
  syncSolutionBtn();
  requestRender();
}

function closeGuide(keepCurve = false) {
  if (state.guide < 0) return;
  state.guide = -1;
  $('#guide').hidden = true;
  state.solution = keepCurve;
  syncSolutionBtn();
  requestRender();
}

function setStep(i) {
  state.guide = Math.max(0, Math.min(state.steps.length - 1, i));
  renderGuide();
  requestRender();
}

function renderGuide() {
  const i = state.guide, n = state.steps.length, step = state.steps[i];
  if (!step) return;
  $('#guideCount').textContent = `Schritt ${i + 1} von ${n}`;
  $('#guideBar').innerHTML = state.steps.map((_, k) =>
    `<button class="${k < i ? 'done' : k === i ? 'cur' : ''}" data-step="${k}" aria-label="Schritt ${k + 1}"></button>`).join('');
  $('#guideTitle').textContent = step.title;
  $('#guideBody').innerHTML = step.html;
  $('#guidePrev').disabled = i === 0;
  const next = $('#guideNext');
  next.textContent = i === n - 1 ? 'Fertig' : 'Weiter';
  next.classList.toggle('finish', i === n - 1);
}

function toggleGuide() {
  if (state.guide >= 0 || state.solution) { closeGuide(false); setSolution(false); }
  else openGuide();
}

function toggleRuler() {
  ruler.on = !ruler.on;
  $('#btnRuler').classList.toggle('active', ruler.on);
  requestRender();
}

function setTool(tool) {
  state.tool = tool;
  $$('[data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === tool));
  bottom.canvas.dataset.tool = tool;
}

function syncHelp() {
  $$('[data-help]').forEach((b) => {
    b.classList.toggle('active', !!state.help[b.dataset.help]);
    b.setAttribute('aria-pressed', !!state.help[b.dataset.help]);
  });
  $('[data-help="slopeDot"]').disabled = !state.help.tangent;
  if (!state.help.tangent) $('#tangentBadge').hidden = true;
  top.canvas.classList.toggle('grab', state.help.tangent);
  persist();
  requestRender();
}

function undo() {
  const last = state.history.pop();
  if (!last) return;
  const list = { stroke: state.strokes, zero: state.zeros, dot: state.dots }[last.type];
  const i = list.indexOf(last.ref);
  if (i >= 0) list.splice(i, 1);
  hideToast();
  requestRender();
}

function clearDrawing() {
  state.strokes = []; state.zeros = []; state.dots = []; state.history = [];
  hideToast();
  requestRender();
}

function newRandom() {
  setFunction(randomFunction(state.categories, state.expr));
  pulse($('#fnPill'));
}

function pulse(el) {
  el.classList.remove('pulse');
  void el.offsetWidth;
  el.classList.add('pulse');
}

// Popover für Funktion
const pop = $('#fnPopover');
function openPopover(open = pop.hidden) {
  pop.hidden = !open;
  $('#fnPill').setAttribute('aria-expanded', open);
  if (open) {
    $('#fnInput').value = state.expr;
    $('#fnError').hidden = true;
    if (matchMedia('(hover: hover)').matches) setTimeout(() => $('#fnInput').select(), 0);
  }
}

function buildPopover() {
  $('#presetGrid').innerHTML = PRESETS.map((p, i) =>
    `<button class="preset" data-preset="${i}"><span class="preset-name">${p.label}</span><span class="preset-expr">${prettyHTML(p.expr)}</span></button>`).join('');
  $('#catChips').innerHTML = CATEGORIES.map((c) =>
    `<button class="chip" data-cat="${c.id}">${c.label}</button>`).join('');
  syncChips();
}
function syncChips() {
  $$('[data-cat]').forEach((b) => b.classList.toggle('active', state.categories.includes(b.dataset.cat)));
}

async function share() {
  updateUrl();
  const url = location.href;
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      await navigator.share({ title: 'Grafisches Ableiten', url });
      return;
    }
    await navigator.clipboard.writeText(url);
    flash('Link kopiert');
  } catch { /* abgebrochen */ }
}

function flash(text) {
  const el = $('#flash');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(flash.t);
  flash.t = setTimeout(() => el.classList.remove('show'), 1600);
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.documentElement.requestFullscreen?.().catch(() => {});
}
document.addEventListener('fullscreenchange', () => {
  const b = $('#btnFullscreen');
  b.querySelector('.ic').outerHTML = icon(document.fullscreenElement ? 'minimize' : 'maximize');
});

// ---------- Ereignisse ----------
function bind() {
  $('#btnRandom').addEventListener('click', newRandom);
  $('#fnPill').addEventListener('click', () => openPopover());
  $('#btnSolution').addEventListener('click', toggleGuide);
  $('#guideClose').addEventListener('click', () => closeGuide(false));
  $('#guidePrev').addEventListener('click', () => setStep(state.guide - 1));
  $('#guideNext').addEventListener('click', () => {
    if (state.guide >= state.steps.length - 1) closeGuide(true);
    else setStep(state.guide + 1);
  });
  $('#guideBar').addEventListener('click', (e) => {
    const b = e.target.closest('[data-step]');
    if (b) setStep(+b.dataset.step);
  });
  $('#btnShare').addEventListener('click', share);
  $('#btnFullscreen').addEventListener('click', toggleFullscreen);
  if (!document.documentElement.requestFullscreen) $('#btnFullscreen').hidden = true;

  $('#fnForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (setFunction($('#fnInput').value)) openPopover(false);
  });
  $('#presetGrid').addEventListener('click', (e) => {
    const b = e.target.closest('[data-preset]');
    if (!b) return;
    setFunction(PRESETS[+b.dataset.preset].expr);
    openPopover(false);
  });
  $('#catChips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    const id = b.dataset.cat;
    const has = state.categories.includes(id);
    if (has && state.categories.length === 1) return;
    state.categories = has ? state.categories.filter((c) => c !== id) : [...state.categories, id];
    syncChips();
    persist();
  });
  $('#btnPopRandom').addEventListener('click', () => { newRandom(); openPopover(false); });

  document.addEventListener('pointerdown', (e) => {
    if (!pop.hidden && !pop.contains(e.target) && !e.target.closest('#fnPill')) openPopover(false);
  });

  $$('[data-tool]').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
  $$('[data-help]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.help;
    state.help[k] = !state.help[k];
    syncHelp();
  }));
  $('#btnRuler').addEventListener('click', toggleRuler);
  $('#btnUndo').addEventListener('click', undo);
  $('#btnClear').addEventListener('click', clearDrawing);
  $('#btnCheck').addEventListener('click', check);
  $('#toastClose').addEventListener('click', hideToast);
  $('#btnZoomIn').addEventListener('click', () => zoom(0.8));
  $('#btnZoomOut').addEventListener('click', () => zoom(1.25));
  $('#btnZoomReset').addEventListener('click', resetView);

  document.addEventListener('keydown', (e) => {
    const typing = e.target.closest('input, textarea');
    if (e.key === 'Escape') { openPopover(false); hideToast(); closeGuide(false); if (typing) e.target.blur(); return; }
    if (typing) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const map = {
      r: newRandom,
      l: toggleGuide,
      ArrowRight: () => state.guide >= 0 && $('#guideNext').click(),
      ArrowLeft: () => state.guide >= 0 && setStep(state.guide - 1),
      p: check,
      f: () => openPopover(),
      t: () => { state.help.tangent = !state.help.tangent; syncHelp(); },
      1: () => setTool('pen'), 2: () => setTool('line'), 3: () => setTool('zero'), 4: () => setTool('dot'), 5: () => setTool('eraser'),
      6: toggleRuler,
      '+': () => zoom(0.8), '-': () => zoom(1.25), 0: resetView,
      Delete: clearDrawing,
    };
    const fn = map[e.key] || map[e.key.toLowerCase()];
    if (fn) { e.preventDefault(); fn(); }
  });

  new ResizeObserver(requestRender).observe($('#workspace'));
}

// ---------- Start ----------
hydrateIcons();
initTooltips({ solutionOn: () => state.solution || state.guide >= 0, tangentOn: () => state.help.tangent });
buildPopover();
bind();
setTool('pen');
syncHelp();
const fromUrl = new URLSearchParams(location.search).get('f');
if (!(fromUrl && setFunction(fromUrl))) setFunction(saved.expr || DEFAULT_EXPR);
document.fonts?.ready.then(requestRender);

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
