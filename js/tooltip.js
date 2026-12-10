// Gestaltete Hinweise beim Überfahren der Knöpfe

const ACCENT = { red: '#fb7185', green: '#4ade80', violet: '#a78bfa', teal: '#2dd4bf', blue: '#60a5fa' };

const TIPS = {
  fn: { title: 'Funktion ändern', desc: 'Eigenen Term eingeben, Vorlage wählen oder Zufallsarten festlegen.', keys: ['F'] },
  random: { title: 'Neue Zufallsfunktion', desc: 'Erzeugt eine neue Funktion aus den gewählten Arten. Die Zeichnung wird geleert.', keys: ['R'], accent: 'blue' },
  share: { title: 'Link teilen', desc: 'Kopiert einen Link, der genau diese Funktion öffnet.' },
  fullscreen: { title: 'Vollbild', desc: 'Blendet Browserleisten aus – mehr Platz zum Zeichnen.' },
  solution: (ctx) => ({
    title: ctx.solutionOn() ? 'Lösung verbergen' : 'Lösung zeigen',
    desc: 'Blendet die echte Ableitung <b>f′(x)</b> unten als grüne Kurve ein.',
    keys: ['L'], accent: 'teal',
  }),
  zoomIn: { title: 'Hineinzoomen', desc: 'Beide Graphen gemeinsam vergrößern. Geht auch mit dem Mausrad.', keys: ['+'] },
  zoomOut: { title: 'Herauszoomen', desc: 'Größeren Ausschnitt zeigen.', keys: ['−'] },
  zoomReset: { title: 'Ausschnitt zurücksetzen', desc: 'Zurück zum Standardbereich −5 bis 5.', keys: ['0'] },

  pen: { title: 'Stift', desc: 'Skizziere <b>f′(x)</b> frei im unteren Feld.', keys: ['1'] },
  zero: { title: 'Nullstelle setzen', desc: 'Setzt ein <b>✕</b> auf die x-Achse – dort, wo f einen Hoch- oder Tiefpunkt hat.', keys: ['2'], accent: 'red' },
  dot: { title: 'Hilfspunkt', desc: 'Markiert einen Punkt, z. B. eine abgelesene Steigung (x₀ | m).', keys: ['3'], accent: 'violet' },
  eraser: { title: 'Radierer', desc: 'Über Striche, ✕ oder Punkte wischen, um sie zu entfernen.', keys: ['4'] },

  extrema: { title: 'Extrempunkte', desc: 'Hoch- und Tiefpunkte von f werden zu <b>Nullstellen</b> von f′.', accent: 'red', toggle: true },
  monotony: { title: 'Monotonie', desc: 'f steigt → f′ ist <b>positiv</b>. f fällt → f′ ist <b>negativ</b>.', accent: 'green', toggle: true },
  inflection: { title: 'Wendepunkte', desc: 'Wendepunkte von f werden zu <b>Extrempunkten</b> von f′.', accent: 'violet', toggle: true },
  tangent: { title: 'Tangente', desc: 'Im oberen Feld ziehen – die Steigung <b>m</b> an der Stelle x₀ wird angezeigt.', keys: ['T'], accent: 'violet', toggle: true },
  slopeDot: (ctx) => ({
    title: 'Steigung übertragen',
    desc: ctx.tangentOn()
      ? 'Zeigt den Punkt <b>(x₀ | m)</b> live im unteren Feld – so entsteht f′ Punkt für Punkt.'
      : 'Zuerst die Tangente einschalten.',
    accent: 'violet', toggle: true,
  }),

  undo: { title: 'Rückgängig', desc: 'Nimmt den letzten Strich, ✕ oder Punkt zurück.', keys: ['Strg', 'Z'] },
  clear: { title: 'Zeichnung löschen', desc: 'Entfernt alles, was du unten gezeichnet hast.', keys: ['Entf'], accent: 'red' },
  check: { title: 'Prüfen', desc: 'Vergleicht deine Skizze mit <b>f′(x)</b>: Treffer, Abdeckung und Nullstellen.', keys: ['P'], accent: 'teal' },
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
    const dot = s.accent ? `<span class="tip-accent" style="background:${ACCENT[s.accent]}"></span>` : '';
    let state = '';
    if (s.toggle) {
      const on = t.classList.contains('active');
      state = `<div class="tip-state${on ? ' on' : ''}">${on ? 'Eingeblendet' : 'Ausgeblendet'}</div>`;
    }
    return `<div class="tip-head">${dot}<span class="tip-title">${s.title}</span>${keys ? `<span class="tip-keys">${keys}</span>` : ''}</div>`
      + `<div class="tip-desc">${s.desc}</div>${state}`;
  }

  function place(t) {
    const r = t.getBoundingClientRect();
    const w = el.offsetWidth, h = el.offsetHeight;
    const gap = 10, pad = 8;
    const vw = innerWidth, vh = innerHeight;
    // Zoom-Knöpfe am rechten Rand: links daneben
    if (t.closest('.zoom')) {
      el.dataset.side = 'left';
      const top = Math.max(pad, Math.min(vh - h - pad, r.top + r.height / 2 - h / 2));
      el.style.left = `${r.left - gap - w}px`;
      el.style.top = `${top}px`;
      el.style.setProperty('--ay', `${r.top + r.height / 2 - top}px`);
      el.style.setProperty('--from', '0px');
      return;
    }
    const below = r.bottom + gap + h < vh - pad;
    el.dataset.side = below ? 'below' : 'above';
    const left = Math.max(pad, Math.min(vw - w - pad, r.left + r.width / 2 - w / 2));
    el.style.left = `${left}px`;
    el.style.top = `${below ? r.bottom + gap : r.top - gap - h}px`;
    el.style.setProperty('--ax', `${Math.max(14, Math.min(w - 14, r.left + r.width / 2 - left))}px`);
    el.style.setProperty('--from', below ? '-4px' : '4px');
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
    timer = setTimeout(() => show(t), visible ? 40 : 380);
  });
  document.addEventListener('click', () => { if (target && visible) show(target); });
  document.addEventListener('scroll', hide, true);
  window.addEventListener('blur', hide);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
}
