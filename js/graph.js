// Zeichnen auf den Koordinatensystemen

export const COLORS = {
  f: '#2563eb',
  fp: '#0d9488',
  ink: '#1e293b',
  zero: '#e11d48',
  dot: '#7c3aed',
  tangent: '#7c3aed',
  rise: '#16a34a',
  fall: '#ea580c',
  grid: '#eef1f5',
  gridMajor: '#e2e7ee',
  axis: '#334155',
  label: '#64748b',
};

export class Plane {
  constructor(canvas, view) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.view = view;
    this.w = 1; this.h = 1;
  }

  begin() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const W = Math.max(1, Math.round(r.width * dpr));
    const H = Math.max(1, Math.round(r.height * dpr));
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
    this.w = r.width; this.h = r.height;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.clearRect(0, 0, this.w, this.h);
  }

  px(x) { const v = this.view; return ((x - v.xMin) / (v.xMax - v.xMin)) * this.w; }
  py(y) { const v = this.view; return ((v.yMax - y) / (v.yMax - v.yMin)) * this.h; }
  toMath(px, py) {
    const v = this.view;
    return { x: v.xMin + (px / this.w) * (v.xMax - v.xMin), y: v.yMax - (py / this.h) * (v.yMax - v.yMin) };
  }

  static niceStep(pxPerUnit, minPx) {
    const raw = minPx / pxPerUnit;
    const p = 10 ** Math.floor(Math.log10(raw));
    for (const m of [1, 2, 5, 10]) if (m * p >= raw) return m * p;
    return 10 * p;
  }

  grid() {
    const { ctx, view: v, w, h } = this;
    // gleiche Schrittweite auf beiden Achsen (Einheiten sind gleich groß)
    const ppu = Math.min(w / (v.xMax - v.xMin), h / (v.yMax - v.yMin));
    const sx = ppu >= 22 && ppu <= 160 ? 1 : Plane.niceStep(ppu, 24), sy = sx;
    const fine = (s) => s / (s >= 1 && Number.isInteger(s) && s % 2 === 0 ? 2 : s === 1 ? 2 : 5);

    // feines Raster
    ctx.lineWidth = 1;
    ctx.strokeStyle = COLORS.grid;
    ctx.beginPath();
    const fx = fine(sx), fy = fine(sy);
    for (let x = Math.ceil(v.xMin / fx) * fx; x <= v.xMax; x += fx) { const p = Math.round(this.px(x)) + 0.5; ctx.moveTo(p, 0); ctx.lineTo(p, h); }
    for (let y = Math.ceil(v.yMin / fy) * fy; y <= v.yMax; y += fy) { const p = Math.round(this.py(y)) + 0.5; ctx.moveTo(0, p); ctx.lineTo(w, p); }
    ctx.stroke();

    ctx.strokeStyle = COLORS.gridMajor;
    ctx.beginPath();
    for (let x = Math.ceil(v.xMin / sx) * sx; x <= v.xMax; x += sx) { const p = Math.round(this.px(x)) + 0.5; ctx.moveTo(p, 0); ctx.lineTo(p, h); }
    for (let y = Math.ceil(v.yMin / sy) * sy; y <= v.yMax; y += sy) { const p = Math.round(this.py(y)) + 0.5; ctx.moveTo(0, p); ctx.lineTo(w, p); }
    ctx.stroke();

    // Achsen
    const ox = this.px(0), oy = this.py(0);
    ctx.strokeStyle = COLORS.axis;
    ctx.fillStyle = COLORS.axis;
    ctx.lineWidth = 1.4;
    if (oy >= 0 && oy <= h) {
      const y = Math.round(oy) + 0.5;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w - 3, y); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(w - 1, y); ctx.lineTo(w - 9, y - 4); ctx.lineTo(w - 9, y + 4); ctx.closePath(); ctx.fill();
    }
    if (ox >= 0 && ox <= w) {
      const x = Math.round(ox) + 0.5;
      ctx.beginPath(); ctx.moveTo(x, h); ctx.lineTo(x, 3); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, 1); ctx.lineTo(x - 4, 9); ctx.lineTo(x + 4, 9); ctx.closePath(); ctx.fill();
    }

    // Beschriftung
    const fmt = (n) => String(+n.toFixed(6)).replace('.', ',').replace('-', '−');
    ctx.font = '500 11px Inter, system-ui, sans-serif';
    ctx.fillStyle = COLORS.label;
    const ay = Math.min(Math.max(oy, 4), h - 18);
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (let x = Math.ceil(v.xMin / sx) * sx; x <= v.xMax; x += sx) {
      if (Math.abs(x) < 1e-9) continue;
      const p = this.px(x);
      if (p > 14 && p < w - 18) ctx.fillText(fmt(x), p, ay + 5);
    }
    const ax = Math.min(Math.max(ox, 26), w - 6);
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let y = Math.ceil(v.yMin / sy) * sy; y <= v.yMax; y += sy) {
      if (Math.abs(y) < 1e-9) continue;
      const p = this.py(y);
      if (p > 30 && p < h - 12) ctx.fillText(fmt(y), ax - 6, p);
    }
    ctx.font = 'italic 600 12px Inter, system-ui, sans-serif';
    ctx.fillStyle = COLORS.axis;
    ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
    ctx.fillText('x', w - 6, ay - 5);
  }

  curve(fn, color, width = 2.6, alpha = 1) {
    const { ctx, view: v, w, h } = this;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color; ctx.lineWidth = width;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const steps = Math.max(400, Math.round(w * 1.5));
    ctx.beginPath();
    let pen = false, prev = null;
    for (let i = 0; i <= steps; i++) {
      const x = v.xMin + (i / steps) * (v.xMax - v.xMin);
      const y = fn(x);
      if (!Number.isFinite(y) || Math.abs(y) > 1e5) { pen = false; prev = null; continue; }
      const X = this.px(x), Y = this.py(y);
      if (prev !== null && Math.abs(Y - prev) > h * 1.5) pen = false;
      const Yc = Math.max(-h, Math.min(2 * h, Y));
      pen ? ctx.lineTo(X, Yc) : ctx.moveTo(X, Yc);
      pen = true; prev = Y;
    }
    ctx.stroke();
    ctx.restore();
  }

  dashedV(x, y1, y2, color, alpha = 0.55) {
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color; ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 5]);
    const X = Math.round(this.px(x)) + 0.5;
    ctx.beginPath(); ctx.moveTo(X, y1); ctx.lineTo(X, y2); ctx.stroke();
    ctx.restore();
  }

  point(x, y, color, r = 5.5) {
    const { ctx } = this;
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(this.px(x), this.py(y), r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
  }

  cross(x, y, color = COLORS.zero, s = 6.5) {
    const { ctx } = this;
    const X = this.px(x), Y = this.py(y);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 5.5;
    ctx.beginPath(); ctx.moveTo(X - s, Y - s); ctx.lineTo(X + s, Y + s); ctx.moveTo(X + s, Y - s); ctx.lineTo(X - s, Y + s); ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.restore();
  }

  label(text, x, y, color, { align = 'center', base = 'bottom', dx = 0, dy = 0, size = 11 } = {}) {
    const { ctx } = this;
    ctx.save();
    ctx.font = `700 ${size}px Inter, system-ui, sans-serif`;
    ctx.textAlign = align; ctx.textBaseline = base;
    const X = this.px(x) + dx, Y = this.py(y) + dy;
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineJoin = 'round';
    ctx.strokeText(text, X, Y);
    ctx.fillStyle = color; ctx.fillText(text, X, Y);
    ctx.restore();
  }

  zones(segments, isDerivative) {
    const { ctx, h } = this;
    const oy = Math.max(0, Math.min(h, this.py(0)));
    for (const s of segments) {
      const x1 = this.px(s.a), x2 = this.px(s.b);
      if (x2 - x1 < 2) continue;
      ctx.save();
      ctx.fillStyle = s.rising ? 'rgba(22,163,74,.08)' : 'rgba(234,88,12,.08)';
      if (isDerivative) {
        if (s.rising) ctx.fillRect(x1, 0, x2 - x1, oy);
        else ctx.fillRect(x1, oy, x2 - x1, h - oy);
      } else ctx.fillRect(x1, 0, x2 - x1, h);
      const cx = (x1 + x2) / 2;
      const cy = isDerivative ? (s.rising ? Math.max(20, oy * 0.5) : Math.min(h - 20, oy + (h - oy) * 0.5)) : h - 22;
      if (x2 - x1 > 22) {
        ctx.fillStyle = s.rising ? COLORS.rise : COLORS.fall;
        ctx.font = '800 20px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.globalAlpha = 0.85;
        ctx.fillText(s.rising ? '+' : '−', cx, cy);
      }
      ctx.restore();
    }
  }

  // Nach dem Prüfen: Abschnitte grün (passt) bzw. rot (daneben)
  checkedStroke(s, width = 3.4) {
    const { ctx } = this;
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = width;
    let i = 0;
    while (i < s.length - 1) {
      const ok = s.ok[i];
      let j = i;
      while (j < s.length - 1 && s.ok[j] === ok) j++;
      ctx.strokeStyle = ok ? '#16a34a' : '#e11d48';
      ctx.beginPath();
      ctx.moveTo(this.px(s[i].x), this.py(s[i].y));
      for (let k = i + 1; k <= j; k++) ctx.lineTo(this.px(s[k].x), this.py(s[k].y));
      ctx.stroke();
      i = j;
    }
    ctx.restore();
  }

  strokes(list, color = COLORS.ink, width = 3) {
    const { ctx } = this;
    ctx.save();
    ctx.strokeStyle = color; ctx.lineWidth = width;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const s of list) {
      if (!s.length) continue;
      if (s.ok && s.ok.length === s.length) { this.checkedStroke(s); continue; }
      ctx.beginPath();
      ctx.moveTo(this.px(s[0].x), this.py(s[0].y));
      if (s.length === 1) ctx.lineTo(this.px(s[0].x) + 0.1, this.py(s[0].y));
      for (let i = 1; i < s.length; i++) {
        // geglättet über Mittelpunkte
        const p = s[i - 1], q = s[i];
        const mx = (this.px(p.x) + this.px(q.x)) / 2, my = (this.py(p.y) + this.py(q.y)) / 2;
        ctx.quadraticCurveTo(this.px(p.x), this.py(p.y), mx, my);
      }
      const last = s[s.length - 1];
      ctx.lineTo(this.px(last.x), this.py(last.y));
      ctx.stroke();
    }
    ctx.restore();
  }
}
