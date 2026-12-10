import { compile, prettyHTML } from './parser.js';
import { derivative, analyze } from './analysis.js';
import { randomFunction, CATEGORIES, LEVELS } from './random.js';
import { Plane, COLORS } from './graph.js';
import { icon, hydrateIcons } from './icons.js';
import { initTooltips } from './tooltip.js';
import { Ruler } from './ruler.js';
import { buildSteps, slopePoints } from './guide.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const STORE = 'ableiten:v1';
const DEFAULT_EXPR = '1/4x^3 - 3/8x^2 - 3/2x + 2';
const MIN_ZOOM = 0.2, MAX_ZOOM = 8;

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
  cam: { cx: 0, cy: 0, zoom: 1 },      // Mittelpunkt und Zoom; beide Achsen gleich skaliert
  view: { xMin: -5, xMax: 5, yMin: -4.2, yMax: 4.2 },
  features: { extrema: [], inflections: [] },
  tool: 'pen',
  strokes: [], zeros: [], dots: [], history: [],
  help: { extrema: false, monotony: false, inflection: false, tangent: true, slopeDot: false, ...(saved.help || {}) },
  tangentX: 0.5,
  solution: false,
  categories: saved.categories?.length ? saved.categories : ['quadratic', 'cubic', 'quartic'],
  penSeen: false,
  // Lösungsweg
  guide: -1, steps: [], revealed: new Set(), solved: new Set(), signs: {}, curveOk: false,
  // Serie
  streak: saved.streak || 0, scoredExpr: null, peeked: false,
};

function persist() {
  try {
    localStorage.setItem(STORE, JSON.stringify({ expr: state.expr, help: state.help, categories: state.categories, streak: state.streak }));
  } catch { /* privater Modus */ }
}

const top = new Plane($('#cvTop'), state.view);
const bottom = new Plane($('#cvBottom'), state.view);
const ruler = new Ruler();

// ---------- Ausschnitt (gleiche Einheiten auf beiden Achsen) ----------
function paneSize() {
  const r = top.canvas.getBoundingClientRect();
  return { w: Math.max(1, r.width), h: Math.max(1, r.height) };
}
// Standard: mindestens x von −5 bis 5 und y von −4,2 bis 4,2 sichtbar
const baseUnit = (w, h) => Math.min(w / 10, h / 8.4);
const unit = () => { const { w, h } = paneSize(); return baseUnit(w, h) * state.cam.zoom; };

function syncView() {
  const { w, h } = paneSize();
  const u = baseUnit(w, h) * state.cam.zoom;
  const v = state.view;
  const nv = {
    xMin: state.cam.cx - w / 2 / u, xMax: state.cam.cx + w / 2 / u,
    yMin: state.cam.cy - h / 2 / u, yMax: state.cam.cy + h / 2 / u,
  };
  const changed = Math.abs(nv.xMin - v.xMin) + Math.abs(nv.xMax - v.xMax) + Math.abs(nv.yMin - v.yMin) + Math.abs(nv.yMax - v.yMax) > 1e-9;
  if (changed) Object.assign(v, nv);
  return changed;
}

function analyzeNow() {
  if (!state.f) return;
  state.features = analyze(state.f, state.view.xMin, state.view.xMax);
  if (state.guide >= 0) { buildGuide(); evaluateStep(); renderGuide(); }
}

// Zoomen um einen Punkt (Bildschirmkoordinaten der Ebene)
function zoomAt(factor, plane, q) {
  const { w, h } = paneSize();
  q ??= { x: w / 2, y: h / 2 };
  const anchor = plane.toMath(q.x, q.y);
  const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, state.cam.zoom / factor));
  const u = baseUnit(w, h) * zoom;
  state.cam = { zoom, cx: anchor.x - (q.x - w / 2) / u, cy: anchor.y + (q.y - h / 2) / u };
  requestRender();
}
const zoom = (factor) => zoomAt(factor, top);
function panBy(dx, dy) {
  const u = unit();
  state.cam.cx -= dx / u;
  state.cam.cy += dy / u;
  requestRender();
}
function resetView() {
  state.cam = { cx: 0, cy: 0, zoom: 1 };
  requestRender();
}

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
  const changed = expr.trim() !== state.expr;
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
  if (changed || resetDrawing) { state.peeked = false; state.scoredExpr = null; }
  hideToast();
  syncView();
  analyzeNow();
  updateUrl();
  persist();
  requestRender();
  return true;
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

// Was der Lösungsweg gerade einblendet
function guideShow() {
  if (state.guide < 0) return {};
  const cur = state.steps[state.guide];
  if (!cur) return {};
  if (state.revealed.has(state.guide)) return cur.show;
  return state.steps[state.guide - 1]?.show || {};
}

function render() {
  if (syncView()) {
    analyzeNow();
    state.tangentX = Math.max(state.view.xMin, Math.min(state.view.xMax, state.tangentX));
  }
  const { f, fp, features } = state;
  const g = guideShow();
  const help = {
    ...state.help,
    extrema: state.help.extrema || !!g.extrema,
    monotony: state.help.monotony || !!g.monotony,
    inflection: state.help.inflection || !!g.inflection,
  };
  const slopes = g.slopes && f ? slopePoints(fp, features, state.view, 4) : [];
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
    else $('#tangentBadge').hidden = true;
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
  const n = Math.hypot(1, m), L = 26;
  const X = top.px(x), Y = top.py(y);
  const { ctx } = top;
  ctx.save();
  ctx.strokeStyle = COLORS.dot; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.moveTo(X - L / n, Y + (m * L) / n);
  ctx.lineTo(X + L / n, Y - (m * L) / n);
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
  const u = top.w / (state.view.xMax - state.view.xMin);
  top.dashedV(x0, top.py(y0), top.h, COLORS.tangent, 0.4);

  // Tangente mit fester Bildschirmlänge
  const len = Math.min(170, top.w * 0.22);
  const n = Math.hypot(1, m);
  const X = top.px(x0), Y = top.py(y0);
  ctx.save();
  ctx.strokeStyle = COLORS.tangent; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(X - len / n, Y + (m * len) / n);
  ctx.lineTo(X + len / n, Y - (m * len) / n);
  ctx.stroke();

  // Steigungsdreieck (1 nach rechts, m nach oben/unten)
  if (Math.abs(m) * u < top.h * 0.8 && u > 18) {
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

// ---------- Eingaben ----------
function localPx(plane, e) {
  const r = plane.canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}
const toMath = (q) => bottom.toMath(q.x, q.y);

// --- Zwei-Finger-Zoom / Verschieben und Verschieben mit Maus ---
const touches = new Map();             // pointerId → { x, y, plane }
let gesture = null;                    // laufende Zwei-Finger-Geste
let panDrag = null;                    // Verschieben mit Maus (Mittelklick oder Leertaste)
let spaceDown = false;
const lockedPlanes = new Set();        // nach einer Geste: restliche Finger ignorieren

function touchesOn(plane) { return [...touches.values()].filter((t) => t.plane === plane); }

function startGesture(plane) {
  const [a, b] = touchesOn(plane);
  const r = plane.canvas.getBoundingClientRect();
  const mid = { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top };
  gesture = { plane, dist0: Math.hypot(a.x - b.x, a.y - b.y) || 1, zoom0: state.cam.zoom, anchor: plane.toMath(mid.x, mid.y) };
  lockedPlanes.add(plane);
}

function updateGesture() {
  const { plane } = gesture;
  const [a, b] = touchesOn(plane);
  if (!a || !b) return;
  const r = plane.canvas.getBoundingClientRect();
  const { w, h } = paneSize();
  const mid = { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top };
  const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, gesture.zoom0 * (Math.hypot(a.x - b.x, a.y - b.y) / gesture.dist0)));
  const u = baseUnit(w, h) * zoom;
  state.cam = { zoom, cx: gesture.anchor.x - (mid.x - w / 2) / u, cy: gesture.anchor.y + (mid.y - h / 2) / u };
  requestRender();
}

function installNavigation(plane, cancelSingle) {
  plane.canvas.addEventListener('pointerdown', (e) => {
    // Maus: verschieben mit Mittelklick oder Leertaste
    if (e.pointerType === 'mouse' && (e.button === 1 || (e.button === 0 && spaceDown))) {
      e.preventDefault();
      panDrag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      plane.canvas.setPointerCapture(e.pointerId);
      plane.canvas.style.cursor = 'grabbing';
      e.stopImmediatePropagation();
      return;
    }
    if (e.pointerType !== 'touch') return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY, plane });
    const n = touchesOn(plane).length;
    if (n === 2) { cancelSingle(); startGesture(plane); }
    if (n >= 2 || lockedPlanes.has(plane)) e.stopImmediatePropagation();
  });
  plane.canvas.addEventListener('pointermove', (e) => {
    if (panDrag && e.pointerId === panDrag.id) {
      panBy(e.clientX - panDrag.x, e.clientY - panDrag.y);
      panDrag.x = e.clientX; panDrag.y = e.clientY;
      e.stopImmediatePropagation();
      return;
    }
    const t = touches.get(e.pointerId);
    if (!t) return;
    t.x = e.clientX; t.y = e.clientY;
    if (gesture?.plane === plane) { updateGesture(); e.stopImmediatePropagation(); }
    else if (lockedPlanes.has(plane)) e.stopImmediatePropagation();
  });
  const end = (e) => {
    if (panDrag && e.pointerId === panDrag.id) {
      panDrag = null;
      plane.canvas.style.cursor = '';
      e.stopImmediatePropagation();
      return;
    }
    if (!touches.has(e.pointerId)) return;
    touches.delete(e.pointerId);
    const n = touchesOn(plane).length;
    if (gesture?.plane === plane && n < 2) gesture = null;
    if (lockedPlanes.has(plane)) {
      if (n === 0) lockedPlanes.delete(plane);
      e.stopImmediatePropagation();
    }
  };
  plane.canvas.addEventListener('pointerup', end);
  plane.canvas.addEventListener('pointercancel', end);
}

// --- Oben: Tangentenpunkt verschieben ---
let dragTangent = false;
installNavigation(top, () => { dragTangent = false; });

top.canvas.addEventListener('pointerdown', (e) => {
  if (e.button > 0) return;
  if (!state.help.tangent) {
    // ohne Tangente: oben ziehen = verschieben
    panDrag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    top.canvas.setPointerCapture(e.pointerId);
    return;
  }
  dragTangent = true;
  top.canvas.setPointerCapture(e.pointerId);
  state.tangentX = Math.max(state.view.xMin, Math.min(state.view.xMax, localPoint(top, e).x));
  requestRender();
});
top.canvas.addEventListener('pointermove', (e) => {
  if (panDrag && e.pointerId === panDrag.id) {
    panBy(e.clientX - panDrag.x, e.clientY - panDrag.y);
    panDrag.x = e.clientX; panDrag.y = e.clientY;
    return;
  }
  if (!dragTangent) return;
  state.tangentX = Math.max(state.view.xMin, Math.min(state.view.xMax, localPoint(top, e).x));
  requestRender();
});
const stopTop = (e) => { dragTangent = false; if (panDrag && e.pointerId === panDrag.id) panDrag = null; };
top.canvas.addEventListener('pointerup', stopTop);
top.canvas.addEventListener('pointercancel', stopTop);

function localPoint(plane, e) {
  const q = localPx(plane, e);
  return plane.toMath(q.x, q.y);
}

// --- Unten: zeichnen ---
let stroke = null, activePointer = null;
let mode = null;     // 'pen' | 'straight' | 'erase' | 'move' | 'rotate'
let rulerSide = 0, rulerGrab = null, lineStart = null;

function cancelDrawing() {
  if (stroke && (mode === 'pen' || mode === 'straight')) {
    const i = state.strokes.indexOf(stroke);
    if (i >= 0) state.strokes.splice(i, 1);
    state.history = state.history.filter((h) => h.ref !== stroke);
  }
  ruler.rotating = false;
  mode = null; stroke = null; activePointer = null; lineStart = null;
  requestRender();
}
installNavigation(bottom, cancelDrawing);

function eraseAt(q) {
  const R = 16;
  const near = (x, y) => Math.abs(bottom.px(x) - q.x) < R && Math.abs(bottom.py(y) - q.y) < R;
  const before = state.strokes.length + state.zeros.length + state.dots.length;
  state.strokes = state.strokes.filter((s) => !s.some((p) => near(p.x, p.y)));
  state.zeros = state.zeros.filter((z) => !near(z.x, 0));
  state.dots = state.dots.filter((d) => !near(d.x, d.y));
  if (state.strokes.length + state.zeros.length + state.dots.length !== before) {
    state.history = state.history.filter((h) => (h.type === 'stroke' ? state.strokes.includes(h.ref) : h.type === 'zero' ? state.zeros.includes(h.ref) : state.dots.includes(h.ref)));
    drawingChanged();
  }
}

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
    drawingChanged();
  } else if (state.tool === 'dot') {
    const d = snapPoint(q);
    state.dots.push(d);
    state.history.push({ type: 'dot', ref: d });
    drawingChanged();
  } else if (state.tool === 'eraser') {
    mode = 'erase';
    eraseAt(q);
  }
  if (stroke) {
    state.strokes.push(stroke);
    state.history.push({ type: 'stroke', ref: stroke });
  }
  requestRender();
});

bottom.canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== activePointer) {
    if (activePointer === null && e.pointerType === 'mouse' && !panDrag) {
      const q = localPx(bottom, e);
      const hit = ruler.hit(ruler.frame(bottom.w, bottom.h), q.x, q.y);
      bottom.canvas.style.cursor = spaceDown ? 'grab' : hit === 'knob' ? 'alias' : hit === 'body' ? 'grab' : '';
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
    for (const ev of events) {
      const c = localPx(bottom, ev);
      const last = stroke[stroke.length - 1];
      if (Math.hypot(c.x - bottom.px(last.x), c.y - bottom.py(last.y)) > 1.5) stroke.push(toMath(c));
    }
  } else if (mode === 'erase') {
    eraseAt(q);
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
  const drew = mode === 'pen' || mode === 'straight';
  ruler.rotating = false;
  mode = null; stroke = null; activePointer = null; lineStart = null;
  if (drew) drawingChanged();
  requestRender();
};
bottom.canvas.addEventListener('pointerup', endDraw);
bottom.canvas.addEventListener('pointercancel', endDraw);

// Mausrad: über dem Lineal drehen, sonst zoomen (beide Ebenen gemeinsam)
for (const plane of [top, bottom]) {
  plane.canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const q = localPx(plane, e);
    if (plane === bottom && ruler.hit(ruler.frame(bottom.w, bottom.h), q.x, q.y)) {
      ruler.rotateBy((Math.sign(e.deltaY) * Math.PI) / 180);
      requestRender();
      return;
    }
    // Touchpad: zwei Finger schieben = verschieben, Strg (Pinch) = zoomen
    if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 0.5 && e.deltaMode === 0 && Math.abs(e.deltaX) > 0) {
      panBy(-e.deltaX, -e.deltaY);
      return;
    }
    const k = e.ctrlKey ? Math.exp(e.deltaY * 0.01) : e.deltaY > 0 ? 1.12 : 1 / 1.12;
    zoomAt(k, plane, q);
  }, { passive: false });
}

// ---------- Prüfen ----------
// Abstand senkrecht zur echten Kurve (in Einheiten) – fair auch an steilen Stellen
function curveDistance(p) {
  const t = state.fp(p.x);
  if (!Number.isFinite(t)) return null;
  const h = 1e-3;
  const s = (state.fp(p.x + h) - state.fp(p.x - h)) / (2 * h);
  return { d: Math.abs(p.y - t) / Math.sqrt(1 + (Number.isFinite(s) ? s * s : 0)), above: p.y > t };
}

function evaluateDrawing() {
  const { xMin, xMax, yMin, yMax } = state.view;
  const TOL = 0.35;
  const all = [];
  for (const s of state.strokes) {
    s.ok = s.map((p) => {
      const r = curveDistance(p);
      if (!r || p.x < xMin || p.x > xMax) return true;
      all.push({ x: p.x, ok: r.d <= TOL, above: r.above });
      return r.d <= TOL;
    });
  }
  if (all.length < 8) return null;
  const hits = all.filter((p) => p.ok).length;
  const rate = Math.round((hits / all.length) * 100);

  // Abdeckung: im Kernbereich (Mitte ± 5 Einheiten), dort wo f′ sichtbar ist
  const half = Math.min((xMax - xMin) / 2, 5 / Math.max(1, state.cam.zoom));
  const a = Math.max(xMin, state.cam.cx - half), b = Math.min(xMax, state.cam.cx + half);
  const B = 40, bins = new Array(B).fill(false);
  for (const p of all) {
    const k = Math.floor(((p.x - a) / (b - a)) * B);
    if (k >= 0 && k < B) bins[k] = true;
  }
  let needed = 0, covered = 0;
  for (let i = 0; i < B; i++) {
    const t = state.fp(a + ((i + 0.5) / B) * (b - a));
    if (Number.isFinite(t) && t >= yMin && t <= yMax) { needed++; if (bins[i]) covered++; }
  }
  const cov = needed ? Math.round((covered / needed) * 100) : 100;

  // längster Abschnitt, der daneben liegt
  all.sort((a, b) => a.x - b.x);
  let best = null, run = null;
  for (const p of all) {
    if (!p.ok && run && run.above === p.above) { run.b = p.x; run.n++; }
    else if (!p.ok) run = { a: p.x, b: p.x, above: p.above, n: 1 };
    else run = null;
    if (run && (!best || run.b - run.a > best.b - best.a)) best = { ...run };
  }
  const r2 = (v) => String(Math.round(v * 2) / 2).replace('.', ',').replace('-', '−');
  let hint = '';
  if (best && best.n >= 3) {
    hint = Math.abs(best.b - best.a) < 0.5
      ? `Bei x ≈ ${r2(best.a)} liegt deine Kurve zu ${best.above ? 'hoch' : 'tief'}.`
      : `Zwischen x ≈ ${r2(best.a)} und ${r2(best.b)} liegt deine Kurve zu ${best.above ? 'hoch' : 'tief'}.`;
  } else if (cov < 80) hint = 'Zeichne f′ weiter nach links und rechts.';

  return { rate, cov, score: Math.min(rate, cov), hint };
}

function check() {
  const r = evaluateDrawing();
  if (!r) { showToast('Zeichne zuerst f′(x) ins untere Feld.', 'warn'); return; }
  const tone = r.score >= 80 ? 'good' : r.score >= 50 ? 'mid' : 'bad';
  let extra = '';
  // Serie: zählt nur, wenn vorher keine Lösung angesehen wurde
  if (!state.peeked && state.scoredExpr !== state.expr) {
    state.scoredExpr = state.expr;
    if (r.score >= 80) { state.streak++; extra = `<div class="hint good">Serie: ${state.streak} in Folge richtig</div>`; }
    else if (state.streak) { state.streak = 0; extra = '<div class="hint">Serie beendet – neue Funktion, neuer Versuch.</div>'; }
    syncStreak();
    persist();
  }
  showToast(`<span><b>${r.rate} %</b> passt</span><span class="sep"></span><span><b>${r.cov} %</b> abgedeckt</span>`
    + (r.hint ? `<div class="hint">${r.hint}</div>` : '') + extra, tone);
  setSolution(true);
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

function syncStreak() {
  const el = $('#streak');
  el.hidden = state.streak < 1;
  $('#streakNum').textContent = state.streak;
}

// ---------- Bedienelemente ----------
function setSolution(on) {
  state.solution = on;
  if (on) state.peeked = true;
  syncSolutionBtn();
  requestRender();
}

function syncSolutionBtn() {
  const on = state.solution || state.guide >= 0;
  const b = $('#btnSolution');
  b.classList.toggle('on', on);
  b.querySelector('.ic').outerHTML = icon(on ? 'eyeOff' : 'eye');
}

// ---------- Lösungsweg zum Mitmachen ----------
function buildGuide() {
  state.steps = buildSteps({ fp: state.fp, features: state.features, view: state.view, segments: monotonySegments() });
}

function openGuide() {
  if (!state.f) return;
  hideToast();
  state.peeked = true;
  state.revealed = new Set();
  state.solved = new Set();
  state.signs = {};
  state.curveOk = false;
  buildGuide();
  $('#guide').hidden = false;
  $('#guide').classList.remove('min');
  setStep(0);
  syncSolutionBtn();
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
  // Weitergehen deckt den bisherigen Schritt auf
  if (state.guide >= 0 && i > state.guide) for (let k = 0; k < i; k++) state.revealed.add(k);
  state.guide = Math.max(0, Math.min(state.steps.length - 1, i));
  const step = state.steps[state.guide];
  if (step.type === 'info') state.revealed.add(state.guide);
  if (step.tool && step.type !== 'info') setTool(step.tool);
  if (step.tangent && !state.help.tangent) { state.help.tangent = true; syncHelp(); }
  evaluateStep();
  renderGuide();
  requestRender();
}

// Prüft die aktuelle Aufgabe anhand der Zeichnung
function evaluateStep() {
  const i = state.guide, step = state.steps[i];
  if (!step) return null;
  const R = 15;
  let res = { done: false, text: '' };
  if (step.type === 'info') res = { done: true };
  else if (step.type === 'zeros') {
    const near = (z, t) => Math.abs(bottom.px(z.x) - bottom.px(t.x)) < R;
    const found = step.targets.filter((t) => state.zeros.some((z) => near(z, t))).length;
    const extra = state.zeros.filter((z) => !step.targets.some((t) => near(z, t))).length;
    const n = step.targets.length;
    res.done = found === n && extra === 0;
    res.text = res.done ? `Richtig – ${n === 1 ? 'die Nullstelle stimmt' : `alle ${n} Nullstellen stimmen`}.`
      : !state.zeros.length ? `Noch kein ✕ gesetzt (${n} gesucht).`
      : `${found} von ${n} gefunden${extra ? ` · ${extra === 1 ? 'ein ✕ liegt' : `${extra} ✕ liegen`} daneben` : ''}.`;
  } else if (step.type === 'points') {
    const u = bottom.w / (state.view.xMax - state.view.xMin);
    const yTol = (t) => Math.max(14, u * (0.3 + 0.08 * Math.abs(t.y)));
    const near = (d, t) => (t.x === null || Math.abs(bottom.px(d.x) - bottom.px(t.x)) < 18) && Math.abs(bottom.py(d.y) - bottom.py(t.y)) < yTol(t);
    const found = step.targets.filter((t) => state.dots.some((d) => near(d, t))).length;
    const n = step.targets.length;
    res.done = found === n;
    res.text = res.done ? `Richtig – ${n === 1 ? 'der Punkt passt' : `alle ${n} Punkte passen`}.`
      : !state.dots.length ? `Noch kein Punkt gesetzt (${n} gesucht).`
      : `${found} von ${n} Punkten passen.`;
  } else if (step.type === 'signs') {
    const ok = step.rows.every((r, k) => state.signs[k] === r.answer);
    res.done = ok;
  } else if (step.type === 'curve') {
    res.done = state.curveOk;
  }
  if (res.done && !state.solved.has(i)) {
    state.solved.add(i);
    state.revealed.add(i);
  }
  step.status = res;
  return res;
}

function drawingChanged() {
  if (state.guide >= 0) {
    const before = state.solved.has(state.guide);
    evaluateStep();
    renderGuide();
    if (!before && state.solved.has(state.guide)) requestRender();
  }
}

function renderGuide() {
  const i = state.guide, n = state.steps.length, step = state.steps[i];
  if (!step) return;
  const done = state.solved.has(i), shown = state.revealed.has(i);
  $('#guideCount').textContent = `Schritt ${i + 1} von ${n}`;
  $('#guideBar').innerHTML = state.steps.map((_, k) =>
    `<button class="${state.solved.has(k) ? 'ok' : k < i ? 'done' : k === i ? 'cur' : ''}${k === i ? ' here' : ''}" data-step="${k}" aria-label="Schritt ${k + 1}"></button>`).join('');
  $('#guideTitle').textContent = step.title;

  let html = step.type === 'info' ? '' : step.task;
  if (step.type === 'signs') {
    html += '<div class="signs">' + step.rows.map((r, k) => {
      const a = state.signs[k];
      const cls = (v) => (a === v ? (v === r.answer ? 'pick right' : 'pick wrong') : shown && v === r.answer ? 'right ghost' : '');
      return `<div class="sign-row"><span>${r.label}</span>
        <div class="sign-btns">
          <button class="${cls('up')}" data-sign="${k}" data-v="up">f′ oben <b>+</b></button>
          <button class="${cls('down')}" data-sign="${k}" data-v="down">f′ unten <b>−</b></button>
        </div></div>`;
    }).join('') + '</div>';
  }
  if (step.type === 'curve' && !done) {
    html += `<button id="guideCheck" class="guide-check">${icon('check')}<span>Meine Kurve prüfen</span></button>`;
  }
  const st = step.status || {};
  if (step.type !== 'info' && step.type !== 'signs' && st.text) {
    html += `<div class="status ${done ? 'ok' : ''}">${done ? icon('check') : ''}<span>${st.text}</span></div>`;
  }
  if (step.type === 'signs' && done) html += `<div class="status ok">${icon('check')}<span>Richtig.</span></div>`;
  if (shown) html += `<div class="solution">${step.solution}</div>`;
  else html += '<button id="guideReveal" class="guide-reveal">Lösung zu diesem Schritt zeigen</button>';
  $('#guideBody').innerHTML = html;

  $('#guidePrev').disabled = i === 0;
  const next = $('#guideNext');
  next.textContent = i === n - 1 ? 'Fertig' : 'Weiter';
  next.classList.toggle('finish', i === n - 1);
}

function revealStep() {
  state.revealed.add(state.guide);
  renderGuide();
  requestRender();
}

function guideCheckCurve() {
  const r = evaluateDrawing();
  if (!r) { showToast('Zeichne zuerst die Kurve ins untere Feld.', 'warn'); return; }
  const tone = r.score >= 75 ? 'good' : r.score >= 50 ? 'mid' : 'bad';
  showToast(`<span><b>${r.rate} %</b> passt</span><span class="sep"></span><span><b>${r.cov} %</b> abgedeckt</span>`
    + (r.hint ? `<div class="hint">${r.hint}</div>` : ''), tone);
  const step = state.steps[state.guide];
  if (r.score >= 75) { state.curveOk = true; evaluateStep(); }
  else step.status = { text: r.hint || 'Noch nicht ganz – die roten Stellen passen nicht.' };
  renderGuide();
  requestRender();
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
  drawingChanged();
  requestRender();
}

function clearDrawing() {
  state.strokes = []; state.zeros = []; state.dots = []; state.history = [];
  hideToast();
  drawingChanged();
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
  $('#levelChips').innerHTML = Object.entries(LEVELS).map(([id, l]) =>
    `<button class="level" data-level="${id}"><span>${l.label}</span><small>${l.hint}</small></button>`).join('');
  $('#catChips').innerHTML = CATEGORIES.map((c) =>
    `<button class="chip" data-cat="${c.id}">${c.label}</button>`).join('');
  syncChips();
}
function syncChips() {
  $$('[data-cat]').forEach((b) => b.classList.toggle('active', state.categories.includes(b.dataset.cat)));
  const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
  $$('[data-level]').forEach((b) => b.classList.toggle('active', same(LEVELS[b.dataset.level].cats, state.categories)));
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
  $('#guideMin').addEventListener('click', () => $('#guide').classList.toggle('min'));
  $('#guidePrev').addEventListener('click', () => setStep(state.guide - 1));
  $('#guideNext').addEventListener('click', () => {
    if (state.guide >= state.steps.length - 1) closeGuide(true);
    else setStep(state.guide + 1);
  });
  $('#guideBar').addEventListener('click', (e) => {
    const b = e.target.closest('[data-step]');
    if (b) setStep(+b.dataset.step);
  });
  $('#guideBody').addEventListener('click', (e) => {
    if (e.target.closest('#guideReveal')) { revealStep(); return; }
    if (e.target.closest('#guideCheck')) { guideCheckCurve(); return; }
    const s = e.target.closest('[data-sign]');
    if (s) {
      state.signs[+s.dataset.sign] = s.dataset.v;
      evaluateStep();
      renderGuide();
      requestRender();
    }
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
  $('#levelChips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-level]');
    if (!b) return;
    state.categories = [...LEVELS[b.dataset.level].cats];
    syncChips();
    persist();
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
  $('#btnCheck').addEventListener('click', () => (state.guide >= 0 && state.steps[state.guide]?.type === 'curve' ? guideCheckCurve() : check()));
  $('#toastClose').addEventListener('click', hideToast);
  $('#btnZoomIn').addEventListener('click', () => zoom(0.8));
  $('#btnZoomOut').addEventListener('click', () => zoom(1.25));
  $('#btnZoomReset').addEventListener('click', resetView);

  document.addEventListener('keydown', (e) => {
    const typing = e.target.closest('input, textarea');
    if (e.key === ' ' && !typing) { spaceDown = true; e.preventDefault(); return; }
    if (e.key === 'Escape') { openPopover(false); hideToast(); closeGuide(false); if (typing) e.target.blur(); return; }
    if (typing) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const map = {
      r: newRandom,
      l: toggleGuide,
      ArrowRight: () => state.guide >= 0 && $('#guideNext').click(),
      ArrowLeft: () => state.guide >= 0 && setStep(state.guide - 1),
      p: () => $('#btnCheck').click(),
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
  document.addEventListener('keyup', (e) => { if (e.key === ' ') spaceDown = false; });
  window.addEventListener('blur', () => { spaceDown = false; });

  new ResizeObserver(requestRender).observe($('#workspace'));
}

// ---------- Start ----------
hydrateIcons();
initTooltips({ solutionOn: () => state.solution || state.guide >= 0, tangentOn: () => state.help.tangent });
buildPopover();
bind();
setTool('pen');
syncHelp();
syncStreak();
const fromUrl = new URLSearchParams(location.search).get('f');
if (!(fromUrl && setFunction(fromUrl))) setFunction(saved.expr || DEFAULT_EXPR);
document.fonts?.ready.then(requestRender);

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
