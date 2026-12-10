// Lösungsweg zum Mitmachen: Von f zu f′ in fünf Schritten.
// Jeder Schritt hat eine Aufgabe (task), eine Kontrolle (type/targets) und eine Lösung (solution).

const num = (n) => {
  const r = Math.abs(n) < 0.005 ? 0 : +n.toFixed(2);
  return String(r).replace('.', ',').replace('-', '−');
};
const X = (x) => `<b>x = ${num(x)}</b>`;
const list = (items, max = 5) => {
  const shown = items.slice(0, max);
  const tail = items.length > max ? ' und weitere' : '';
  if (shown.length <= 1) return shown.join('') + tail;
  return shown.slice(0, -1).join(', ') + ' und ' + shown[shown.length - 1] + tail;
};
const MORE = '<li class="more">… und so weiter im Wechsel</li>';
const cap = (rows) => (rows.length > 6 ? rows.slice(0, 5).join('') + MORE : rows.join(''));

// höchstens n Einträge, möglichst nah an der Mitte des Ausschnitts
function central(items, n, view, key = (p) => p.x) {
  const mid = (view.xMin + view.xMax) / 2;
  return [...items].sort((a, b) => Math.abs(key(a) - mid) - Math.abs(key(b) - mid)).slice(0, n).sort((a, b) => key(a) - key(b));
}

// Steigungen an „schönen“ Stellen zum Ablesen
export function slopePoints(fp, features, view, max = 5) {
  const avoid = [...features.extrema.map((e) => e.x), ...features.inflections.map((p) => p.x)];
  const collect = (step) => {
    const pts = [];
    for (let x = Math.ceil((view.xMin + 0.3) / step) * step; x <= view.xMax - 0.3; x += step) {
      if (avoid.some((a) => Math.abs(a - x) < 0.25)) continue;
      const m = fp(x);
      if (!Number.isFinite(m) || m < view.yMin + 0.3 || m > view.yMax - 0.3) continue;
      pts.push({ x, m });
    }
    return pts;
  };
  let pts = collect(1);
  if (pts.length < 3) pts = collect(0.5); // steile Funktionen: auch halbe Stellen
  pts = central(pts, 9, view);
  if (pts.length > max) {
    const k = (pts.length - 1) / (max - 1);
    pts = Array.from({ length: max }, (_, i) => pts[Math.round(i * k)]);
  }
  return pts;
}

export function buildSteps({ fp, features, view, segments }) {
  const ext = features.extrema.filter((e) => e.type !== 'SP');
  const saddles = features.extrema.filter((e) => e.type === 'SP');
  const infl = features.inflections;
  const samples = [-3, -1, 0, 1, 3].map(fp).filter(Number.isFinite);
  const constant = samples.length > 2 && Math.max(...samples) - Math.min(...samples) < 1e-4;
  const steps = [];

  // 1. Waagerechte Tangenten → Nullstellen von f′
  {
    const targets = features.extrema.map((e) => e.x);
    let task, solution;
    if (constant) {
      task = `<p>Suche die Hoch- und Tiefpunkte von f – dort ist die Tangente waagerecht.</p>`;
      solution = `<p>f ist eine <b>Gerade</b>: keine Hoch- oder Tiefpunkte, die Steigung ist überall gleich.</p>
        <p class="go">f′ hat deshalb keine Nullstellen${Math.abs(samples[0]) < 1e-4 ? '' : ' – die Kurve schneidet die x-Achse nie'}.</p>`;
    } else if (!targets.length) {
      task = `<p>Suche die Hoch- und Tiefpunkte von f – dort ist die Tangente waagerecht, die Steigung also <b>0</b>.</p>`;
      solution = `<p>f hat im Ausschnitt <b>keine</b> Hoch- oder Tiefpunkte.</p>
        <p class="go">f′ hat deshalb keine Nullstellen: Die Kurve von f′ schneidet die x-Achse nicht.</p>`;
    } else {
      task = `<p>Suche die <b>Hoch- und Tiefpunkte</b> von f. Dort ist die Tangente waagerecht, die Steigung also <b>0</b>.</p>
        <p class="todo">Setze unten an diesen Stellen ein <span class="mk-x">✕</span> auf die x-Achse.</p>`;
      const names = ext.map((e) => `einen ${e.type === 'HP' ? 'Hochpunkt' : 'Tiefpunkt'} bei ${X(e.x)}`);
      solution = '';
      if (ext.length) solution += `<p>f hat ${list(names)}.</p>`;
      if (saddles.length) solution += `<p>Bei ${list(saddles.map((s) => X(s.x)))} hat f einen <b>Sattelpunkt</b>: Die Tangente ist waagerecht, aber f läuft in dieselbe Richtung weiter. f′ <b>berührt</b> dort die x-Achse nur.</p>`;
      solution += `<p class="go">Das sind die Nullstellen von f′.</p>`;
    }
    steps.push({
      title: 'Waagerechte Tangenten finden',
      task, solution,
      type: targets.length ? 'zeros' : 'info',
      targets: central(targets.map((x) => ({ x })), 6, view),
      tool: 'zero',
      show: { extrema: true },
    });
  }

  // 2. Monotonie → Vorzeichen von f′
  {
    const segs = segments.slice(0, 6);
    const where = (s, i) => (segments.length <= 1 ? 'im ganzen Ausschnitt'
      : i === 0 ? `links von ${num(s.b)}` : i === segments.length - 1 ? `rechts von ${num(s.a)}` : `zwischen ${num(s.a)} und ${num(s.b)}`);
    const task = `<p>Schau${segments.length > 1 ? ' zwischen den ✕' : ''}, ob f von links nach rechts <b>steigt</b> oder <b>fällt</b>. Liegt f′ dort über oder unter der x-Achse?</p>`;
    const rows = segs.map((s, i) => ({ label: where(s, i), answer: s.rising ? 'up' : 'down' }));
    let solution = `<p class="go">Wo f steigt, ist die Steigung positiv – f′ liegt <b>über</b> der x-Achse. Wo f fällt, liegt f′ <b>darunter</b>.`;
    if (saddles.length && segments.length <= 1) solution += ' Nur beim Sattelpunkt berührt f′ die Achse.';
    solution += '</p>';
    if (segments.length > 6) solution = '<p class="muted">… und so weiter im Wechsel.</p>' + solution;
    steps.push({ title: 'Steigt oder fällt f?', task, solution, type: 'signs', rows, show: { extrema: true, monotony: true } });
  }

  // 3. Wendepunkte → Extrema von f′
  {
    let task, solution, type = 'points', targets = [];
    if (constant) {
      const m = samples[0];
      task = `<p>Eine Gerade ist überall gleich steil. Lies mit dem <b>Steigungsdreieck</b> die Steigung m ab (oben die Tangente ziehen).</p>
        <p class="todo">Setze unten einen Punkt in der Höhe m – an einer beliebigen Stelle.</p>`;
      solution = `<p>Die Steigung ist überall <b>m = ${num(m)}</b>.</p>
        <p class="go">f′ ist deshalb eine <b>waagerechte Gerade</b> bei y = ${num(m)}.</p>`;
      targets = [{ x: null, y: m }];
    } else if (!infl.length) {
      type = 'info';
      task = `<p>Suche die Stellen, an denen f am <b>steilsten</b> ist – das sind die Wendepunkte.</p>`;
      solution = `<p>f hat im Ausschnitt <b>keine</b> Wendepunkte.</p>
        <p class="go">f′ hat deshalb keine Hoch- oder Tiefpunkte.${ext.length === 1 ? ' Bei einer Parabel ist f′ eine <b>schräge Gerade</b>.' : ''}</p>`;
    } else {
      targets = central(infl, 4, view).map((p) => ({ x: p.x, y: p.slope }));
      task = `<p>Suche die <b>Wendepunkte</b> von f – dort ist f am steilsten (oder am wenigsten steil). Lies dort mit dem Steigungsdreieck die Steigung m ab.</p>
        <p class="todo">Setze unten jeweils einen Punkt bei (x | m).</p>`;
      const rows = infl.map((p) => {
        const d = 0.05;
        const isMax = fp(p.x) > fp(p.x - d) && fp(p.x) > fp(p.x + d);
        return `<li class="${isMax ? 'up' : 'down'}"><span>${X(p.x)}</span><span>f′ hat einen <b>${isMax ? 'Hochpunkt' : 'Tiefpunkt'}</b> bei (${num(p.x)} | ${num(p.slope)})</span></li>`;
      });
      solution = `<ul class="rows">${cap(rows)}</ul>`;
    }
    steps.push({
      title: constant ? 'Wie steil ist f?' : 'Wo ist f am steilsten?',
      task, solution, type, targets, tool: 'dot',
      show: { extrema: true, monotony: true, inflection: true },
    });
  }

  // 4. Weitere Steigungen ablesen
  {
    const pts = slopePoints(fp, features, view, 4);
    const task = pts.length
      ? `<p>Ziehe oben die <b>Tangente</b> an diese Stellen und lies die Steigung <b>m</b> ab: 1 nach rechts – wie viel nach oben oder unten?</p>
        <p class="todo">Setze unten die Punkte (x | m) bei ${list(pts.map((p) => `x = ${num(p.x)}`), 6)}.</p>`
      : '<p>Lies an einigen Stellen mit der Tangente die Steigung ab.</p>';
    const solution = pts.length
      ? `<div class="chip-vals">${pts.map((p) => `<span class="chip-val">x = ${num(p.x)} <i>→</i> m = ${num(p.m)}</span>`).join('')}</div>`
      : '<p class="muted">Keine weiteren Punkte im Ausschnitt.</p>';
    steps.push({
      title: 'Steigungen ablesen', task, solution,
      type: pts.length ? 'points' : 'info',
      targets: pts.map((p) => ({ x: p.x, y: p.m })), tool: 'dot', tangent: true,
      show: { extrema: true, monotony: true, inflection: true, slopes: true },
    });
  }

  // 5. Verbinden
  {
    const task = `<p>Verbinde die <span class="mk-x">✕</span> und Punkte mit dem Stift zu einer <b>glatten Kurve</b> – ohne Knicke. Dann prüfen.</p>
      <ul class="checks">
        <li>Wo f steigt, liegt f′ <b>oben</b>, wo f fällt, <b>unten</b>.</li>
        <li>Je steiler f, desto weiter ist f′ von der x-Achse entfernt.</li>
        ${ext.length ? '<li>An Hoch- und Tiefpunkten von f ist f′ genau <b>0</b>.</li>' : ''}
      </ul>`;
    const solution = '<p class="go">Die grüne Kurve ist die Lösung f′(x).</p>';
    steps.push({ title: 'Zur Kurve verbinden', task, solution, type: 'curve', tool: 'pen', show: { extrema: true, monotony: true, inflection: true, slopes: true, curve: true } });
  }

  return steps;
}
