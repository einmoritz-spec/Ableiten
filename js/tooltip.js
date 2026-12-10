// Gestaltete Hinweise beim Überfahren der Knöpfe

const TIPS = {
  fn: { title: 'Funktion ändern', keys: ['F'] },
  random: { title: 'Neue Zufallsfunktion', keys: ['R'] },
  share: { title: 'Link teilen' },
  streak: { title: 'Richtig in Folge (ohne Lösung anzusehen)' },
  fullscreen: { title: 'Vollbild' },
  solution: (ctx) => ({ title: ctx.solutionOn() ? 'Lösung schließen' : 'Lösungsweg Schritt für Schritt', keys: ['L'] }),
  zoomIn: { title: 'Hineinzoomen', keys: ['+'] },
  zoomOut: { title: 'Herauszoomen', keys: ['−'] },
  zoomReset: { title: 'Ausschnitt zurücksetzen', keys: ['0'] },
  pen: { title: 'Stift', keys: ['1'] },
  line: { title: 'Strecke – rastet am Raster ein', keys: ['2'] },
  zero: { title: 'Nullstelle setzen', keys: ['3'] },
  dot: { title: 'Hilfspunkt', keys: ['4'] },
  eraser: { title: 'Radierer', keys: ['5'] },
  ruler: { title: 'Lineal – Stift an der Kante entlang', keys: ['6'] },
  extrema: { title: 'Extrempunkte → Nullstellen von f′' },
  monotony: { title: 'Steigt / fällt → f′ positiv / negativ' },
  inflection: { title: 'Wendepunkte → Extrema von f′' },
  tangent: { title: 'Tangente – oben ziehen', keys: ['T'] },
  slopeDot: { title: 'Steigung unten als Punkt' },
  undo: { title: 'Rückgängig', keys: ['Strg', 'Z'] },
  clear: { title: 'Zeichnung löschen', keys: ['Entf'] },
  check: { title: 'Mit f′(x) vergleichen', keys: ['P'] },
};

export function initTooltips(ctx) {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;

  const el = document.createElement('div');
  el.className = 'tip';
  el.setAttribute('role', 'tooltip');
  document.body.append(el);

  let target = null, timer = 0, visible = false;

  function content(t) {
    const spec = TIPS[t.dataset.tip];
    if (!spec) return null;
    const s = typeof spec === 'function' ? spec(ctx) : spec;
    const keys = (s.keys || []).map((k) => `<kbd>${k}</kbd>`).join('');
    return `<span>${s.title}</span>${keys}`;
  }

  function place(t) {
    const r = t.getBoundingClientRect();
    const w = el.offsetWidth, h = el.offsetHeight;
    const gap = 6, pad = 6;
    const vw = innerWidth, vh = innerHeight;
    // Zoom-Knöpfe am rechten Rand: links daneben
    if (t.closest('.zoom')) {
      const top = Math.max(pad, Math.min(vh - h - pad, r.top + r.height / 2 - h / 2));
      el.style.left = `${r.left - gap - w}px`;
      el.style.top = `${top}px`;
      return;
    }
    const below = r.bottom + gap + h < vh - pad;
    const left = Math.max(pad, Math.min(vw - w - pad, r.left + r.width / 2 - w / 2));
    el.style.left = `${left}px`;
    el.style.top = `${below ? r.bottom + gap : r.top - gap - h}px`;
  }

  function show(t) {
    const html = content(t);
    if (!html) return;
    el.innerHTML = html;
    el.classList.remove('show');
    place(t);
    requestAnimationFrame(() => el.classList.add('show'));
    visible = true;
  }

  function hide() {
    clearTimeout(timer);
    target = null;
    visible = false;
    el.classList.remove('show');
  }

  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    const t = e.target.closest('[data-tip]');
    if (t === target) return;
    clearTimeout(timer);
    if (!t || t.getAttribute('aria-expanded') === 'true') { hide(); return; }
    target = t;
    // Schnell wechseln, wenn schon ein Hinweis offen ist
    timer = setTimeout(() => show(t), visible ? 0 : 450);
  });
  document.addEventListener('click', () => { if (target && visible) show(target); });
  document.addEventListener('scroll', hide, true);
  window.addEventListener('blur', hide);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
}
