// Schrittweise Anleitung: Wie kommt man von f zu f′?

const num = (n) => {
  const r = Math.abs(n) < 0.005 ? 0 : +n.toFixed(2);
  return String(r).replace('.', ',').replace('-', '−');
};
const X = (x) => `<b>x = ${num(x)}</b>`;
const MORE = '<li class="more">… und so weiter im Wechsel</li>';
const cap = (rows) => (rows.length > 6 ? rows.slice(0, 5).join('') + MORE : rows.join(''));
const list = (items, max = 5) => {
  const shown = items.slice(0, max);
  const tail = items.length > max ? ' und weitere' : '';
  if (shown.length <= 1) return shown.join('') + tail;
  return shown.slice(0, -1).join(', ') + ' und ' + shown[shown.length - 1] + tail;
};

// Steigungen an „schönen“ Stellen zum Ablesen
export function slopePoints(fp, features, view) {
  const avoid = features.extrema.map((e) => e.x);
  const collect = (step) => {
    const pts = [];
    for (let x = Math.ceil((view.xMin + 0.3) / step) * step; x <= view.xMax - 0.3; x += step) {
      if (avoid.some((a) => Math.abs(a - x) < 0.25)) continue;
      const m = fp(x);
      if (!Number.isFinite(m) || m < view.yMin + 0.2 || m > view.yMax - 0.2) continue;
      pts.push({ x, m });
    }
    return pts;
  };
  const span = view.xMax - view.xMin;
  let pts = collect(span > 14 ? 2 : 1);
  if (pts.length < 4) pts = collect(span > 14 ? 1 : 0.5);   // steile Funktionen: auch halbe Stellen
  // gleichmäßig auf höchstens 6 Punkte ausdünnen
  if (pts.length > 6) {
    const k = (pts.length - 1) / 5;
    return Array.from({ length: 6 }, (_, i) => pts[Math.round(i * k)]);
  }
  return pts;
}

export function buildSteps({ f, fp, features, view, segments }) {
  const ext = features.extrema.filter((e) => e.type !== 'SP');
  const saddles = features.extrema.filter((e) => e.type === 'SP');
  const infl = features.inflections;
  const samples = [-3, -1, 0, 1, 3].map(fp).filter(Number.isFinite);
  const constant = samples.length > 2 && Math.max(...samples) - Math.min(...samples) < 1e-4;
  const steps = [];

  // 1. Waagerechte Tangenten
  {
    let html;
    if (constant) {
      html = `<p>f ist eine <b>Gerade</b>. Sie hat keine Hoch- oder Tiefpunkte, die Steigung ist überall gleich.</p>
        <p class="go">f′ hat deshalb keine Nullstellen${Math.abs(samples[0]) < 1e-4 ? '' : ' – die Kurve schneidet die x-Achse nie'}.</p>`;
    } else if (!ext.length && !saddles.length) {
      html = `<p>Suche die Hoch- und Tiefpunkte von f – dort ist die Tangente waagerecht, die Steigung also <b>0</b>.</p>
        <p>f hat im Ausschnitt <b>keine</b> Hoch- oder Tiefpunkte.</p>
        <p class="go">f′ hat deshalb keine Nullstellen: Die Kurve von f′ schneidet die x-Achse nicht.</p>`;
    } else {
      const names = ext.map((e) => `einen ${e.type === 'HP' ? 'Hochpunkt' : 'Tiefpunkt'} bei ${X(e.x)}`);
      html = `<p>Suche die Hoch- und Tiefpunkte von f. Dort ist die Tangente <b>waagerecht</b>, die Steigung also <b>0</b>.</p>`;
      if (ext.length) html += `<p>f hat ${list(names)}.</p>`;
      if (saddles.length) html += `<p>Bei ${list(saddles.map((s) => X(s.x)))} hat f einen <b>Sattelpunkt</b>: Die Tangente ist waagerecht, aber f läuft in dieselbe Richtung weiter. f′ <b>berührt</b> dort die x-Achse nur.</p>`;
      html += `<p class="go">Setze unten bei ${ext.length + saddles.length > 1 ? 'diesen x-Werten' : 'diesem x-Wert'} ein <span class="mk-x">✕</span> auf die x-Achse – das sind die Nullstellen von f′.</p>`;
    }
    steps.push({ title: 'Waagerechte Tangenten finden', html, show: { extrema: true } });
  }

  // 2. Monotonie
  {
    let html;
    if (segments.length <= 1) {
      const rising = segments[0]?.rising ?? fp(0) > 0;
      html = `<p>Schau, ob f von links nach rechts <b>steigt</b> oder <b>fällt</b>.</p>
        <p>f ${rising ? 'steigt' : 'fällt'} im ganzen Ausschnitt.</p>
        <p class="go">f′ liegt deshalb komplett <b>${rising ? 'über' : 'unter'}</b> der x-Achse${saddles.length ? ` – nur beim Sattelpunkt (${list(saddles.map((q) => 'x = ' + num(q.x)))}) berührt f′ die Achse` : ''}.</p>`;
    } else {
      const rows = segments.map((s, i) => {
        const where = i === 0 ? `links von ${num(s.b)}` : i === segments.length - 1 ? `rechts von ${num(s.a)}` : `zwischen ${num(s.a)} und ${num(s.b)}`;
        return `<li class="${s.rising ? 'up' : 'down'}"><span>${where}</span><span>f ${s.rising ? 'steigt' : 'fällt'} → f′ <b>${s.rising ? 'oben (+)' : 'unten (−)'}</b></span></li>`;
      });
      html = `<p>Schau zwischen den ✕, ob f von links nach rechts <b>steigt</b> oder <b>fällt</b>.</p>
        <ul class="rows">${cap(rows)}</ul>
        <p class="go">Wo f steigt, ist die Steigung positiv – f′ liegt <b>über</b> der x-Achse. Wo f fällt, liegt f′ <b>darunter</b>.</p>`;
    }
    steps.push({ title: 'Steigt oder fällt f?', html, show: { extrema: true, monotony: true } });
  }

  // 3. Wendepunkte
  {
    let html;
    if (constant) {
      const m = samples[0];
      html = `<p>Eine Gerade hat keine Wendepunkte – sie ist überall gleich steil.</p>
        <p>Die Steigung ist überall <b>m = ${num(m)}</b>.</p>
        <p class="go">f′ ist deshalb eine <b>waagerechte Gerade</b> bei y = ${num(m)}.</p>`;
    } else if (!infl.length) {
      html = `<p>Suche die Stellen, an denen f am <b>steilsten</b> ist – das sind die Wendepunkte.</p>
        <p>f hat im Ausschnitt <b>keine</b> Wendepunkte.</p>
        <p class="go">f′ hat deshalb keine Hoch- oder Tiefpunkte.${ext.length === 1 ? ' Bei einer Parabel ist f′ eine <b>schräge Gerade</b>.' : ''}</p>`;
    } else {
      const items = infl.map((p) => {
        const d = 0.05;
        const isMax = fp(p.x) > fp(p.x - d) && fp(p.x) > fp(p.x + d);
        return `<li class="${isMax ? 'up' : 'down'}"><span>${X(p.x)}</span><span>f′ hat einen <b>${isMax ? 'Hochpunkt' : 'Tiefpunkt'}</b> bei (${num(p.x)} | ${num(p.slope)})</span></li>`;
      });
      html = `<p>An den <b>Wendepunkten</b> ist f am steilsten (oder am wenigsten steil). Dort hat f′ einen Hoch- oder Tiefpunkt.</p>
        <ul class="rows">${cap(items)}</ul>
        <p class="go">Lies dort mit dem Steigungsdreieck die Steigung m ab und setze unten einen Punkt bei (x | m).</p>`;
    }
    steps.push({ title: constant ? 'Wie steil ist f?' : 'Wo ist f am steilsten?', html, show: { extrema: true, monotony: true, inflection: true } });
  }

  // 4. Weitere Steigungen ablesen
  {
    const pts = slopePoints(fp, features, view);
    const chips = pts.map((p) => `<span class="chip-val">x = ${num(p.x)} <i>→</i> m = ${num(p.m)}</span>`).join('');
    const html = `<p>Lege an weiteren Stellen die <b>Tangente</b> an (oben ziehen) und lies die Steigung <b>m</b> ab: 1 nach rechts – wie viel nach oben oder unten?</p>
      <p>Jede Steigung wird unten zu einem Punkt <b>(x | m)</b>:</p>
      <div class="chip-vals">${chips || '<span class="muted">Keine weiteren Punkte im Ausschnitt.</span>'}</div>`;
    steps.push({ title: 'Steigungen ablesen', html, show: { extrema: true, monotony: true, inflection: true, slopes: true } });
  }

  // 5. Verbinden
  {
    const html = `<p>Verbinde die <span class="mk-x">✕</span> und Punkte zu einer <b>glatten Kurve</b> – ohne Knicke.</p>
      <p>Kontrolle:</p>
      <ul class="checks">
        <li>Wo f steigt, liegt f′ <b>oben</b>, wo f fällt, <b>unten</b>.</li>
        <li>Je steiler f, desto weiter ist f′ von der x-Achse entfernt.</li>
        ${ext.length ? '<li>An Hoch- und Tiefpunkten von f ist f′ genau <b>0</b>.</li>' : ''}
      </ul>
      <p class="go">Die grüne Kurve ist die Lösung f′(x).</p>`;
    steps.push({ title: 'Zur Kurve verbinden', html, show: { extrema: true, monotony: true, inflection: true, slopes: true, curve: true } });
  }

  return steps;
}
