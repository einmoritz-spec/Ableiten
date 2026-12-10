// Verschiebbares, drehbares Lineal für das untere Feld (Bildschirmkoordinaten)

const SNAP_DEG = 15;

export class Ruler {
  constructor() {
    this.on = false;
    this.fx = 0.5;      // Mittelpunkt relativ zur Zeichenfläche
    this.fy = 0.6;
    this.angle = -Math.PI / 12;
    this.thick = 56;
    this.rotating = false;
  }

  frame(w, h) {
    const len = Math.max(220, Math.min(w * 0.62, 720));
    return { cx: this.fx * w, cy: this.fy * h, len, t: this.thick, c: Math.cos(this.angle), s: Math.sin(this.angle) };
  }

  local(f, x, y) {
    const dx = x - f.cx, dy = y - f.cy;
    return { u: dx * f.c + dy * f.s, v: -dx * f.s + dy * f.c };
  }

  screen(f, u, v) {
    return { x: f.cx + u * f.c - v * f.s, y: f.cy + u * f.s + v * f.c };
  }

  knob(f) { return { u: f.len / 2 - 28, v: 0 }; }

  // 'knob' | 'body' | { edge: ±1 } | null
  hit(f, x, y) {
    if (!this.on) return null;
    const { u, v } = this.local(f, x, y);
    const k = this.knob(f);
    if (Math.hypot(u - k.u, v - k.v) < 22) return 'knob';
    if (Math.abs(u) <= f.len / 2 && Math.abs(v) <= f.t / 2) return 'body';
    if (Math.abs(u) <= f.len / 2 + 12 && Math.abs(v) > f.t / 2 && Math.abs(v) < f.t / 2 + 26) return { edge: Math.sign(v) };
    return null;
  }

  // Punkt auf die Kante legen (etwas außerhalb, damit der Strich sichtbar bleibt)
  project(f, x, y, side) {
    const { u } = this.local(f, x, y);
    const uc = Math.max(-f.len / 2, Math.min(f.len / 2, u));
    return this.screen(f, uc, side * (f.t / 2 + 2));
  }

  rotateTo(f, x, y) {
    let a = Math.atan2(y - f.cy, x - f.cx);
    const deg = (a * 180) / Math.PI;
    const near = Math.round(deg / SNAP_DEG) * SNAP_DEG;
    if (Math.abs(deg - near) < 2.5) a = (near * Math.PI) / 180;
    this.angle = a;
  }

  rotateBy(rad) {
    const deg = Math.round(((this.angle + rad) * 180) / Math.PI);
    this.angle = (deg * Math.PI) / 180;
  }

  degrees() {
    const d = Math.round((-this.angle * 180) / Math.PI);
    return ((d % 180) + 180) % 180;
  }

  draw(ctx, f) {
    if (!this.on) return;
    ctx.save();
    ctx.translate(f.cx, f.cy);
    ctx.rotate(this.angle);
    const L = f.len, T = f.t;

    // Körper
    ctx.shadowColor = 'rgba(15,23,42,.14)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 3;
    ctx.beginPath();
    ctx.roundRect(-L / 2, -T / 2, L, T, 9);
    ctx.fillStyle = 'rgba(248,250,252,.72)';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(100,116,139,.5)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Skala an beiden Kanten
    ctx.strokeStyle = 'rgba(71,85,105,.55)';
    ctx.beginPath();
    let i = 0;
    for (let u = -L / 2 + 12; u <= L / 2 - 12; u += 8, i++) {
      const len = i % 10 === 0 ? 12 : i % 5 === 0 ? 9 : 5;
      ctx.moveTo(u, -T / 2); ctx.lineTo(u, -T / 2 + len);
      ctx.moveTo(u, T / 2); ctx.lineTo(u, T / 2 - len);
    }
    ctx.stroke();

    // Winkel
    ctx.fillStyle = this.rotating ? '#2563eb' : 'rgba(71,85,105,.85)';
    ctx.font = '600 12px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${this.degrees()}°`, 0, 0);

    // Drehknopf
    const k = this.knob(f);
    ctx.beginPath();
    ctx.arc(k.u, 0, 15, 0, Math.PI * 2);
    ctx.fillStyle = this.rotating ? '#2563eb' : '#fff';
    ctx.fill();
    ctx.strokeStyle = this.rotating ? '#2563eb' : 'rgba(100,116,139,.5)';
    ctx.stroke();
    ctx.strokeStyle = this.rotating ? '#fff' : '#475569';
    ctx.lineWidth = 1.7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(k.u, 0, 7, -Math.PI * 0.85, Math.PI * 0.55);
    ctx.stroke();
    const ax = k.u + 7 * Math.cos(Math.PI * 0.55), ay = 7 * Math.sin(Math.PI * 0.55);
    ctx.beginPath();
    ctx.moveTo(ax - 3.5, ay - 1); ctx.lineTo(ax, ay); ctx.lineTo(ax + 0.5, ay - 3.8);
    ctx.stroke();
    ctx.restore();
  }
}
