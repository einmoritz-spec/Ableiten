// Numerische Ableitungen und Merkmale (Extrem- und Wendestellen)

export function derivative(f) {
  return (x) => {
    const h = 1e-5 * Math.max(1, Math.abs(x));
    return (f(x + h) - f(x - h)) / (2 * h);
  };
}

export function secondDerivative(f) {
  return (x) => {
    const h = 1e-3 * Math.max(1, Math.abs(x));
    return (f(x + h) - 2 * f(x) + f(x - h)) / (h * h);
  };
}

export function findRoots(fn, a, b, samples = 600) {
  const roots = [];
  const step = (b - a) / samples;
  let px = a, py = fn(a);
  let nearZero = 0;
  let ppy = NaN;
  for (let i = 1; i <= samples; i++) {
    const cx = a + i * step, cy = fn(cx);
    if (Number.isFinite(py) && Number.isFinite(cy)) {
      // Berührstelle (doppelte Nullstelle, z. B. Sattelpunkt)
      if (Math.abs(py) < 1e-4 && Math.abs(py) <= Math.abs(ppy) && Math.abs(py) <= Math.abs(cy) && py * cy > 0 && py * ppy > 0) roots.push(px);
      if (Math.abs(cy) < 1e-9) { roots.push(cx); nearZero++; }
      else if (py * cy < 0) {
        let lo = px, hi = cx, flo = py;
        for (let k = 0; k < 40; k++) {
          const mid = (lo + hi) / 2, fm = fn(mid);
          if (!Number.isFinite(fm)) break;
          if (flo * fm <= 0) hi = mid; else { lo = mid; flo = fm; }
        }
        const r = (lo + hi) / 2;
        // Sprungstellen (z. B. tan) aussortieren
        if (Math.abs(fn(r)) < 0.5) roots.push(r);
      }
    }
    ppy = py; px = cx; py = cy;
  }
  roots.sort((p, q) => p - q);
  if (nearZero > samples * 0.3) return []; // Funktion praktisch konstant 0
  const unique = [];
  for (const r of roots) if (!unique.length || Math.abs(r - unique[unique.length - 1]) > 0.02) unique.push(r);
  return unique;
}

export function analyze(f, xMin, xMax) {
  const fp = derivative(f);
  const fpp = secondDerivative(f);
  const span = xMax - xMin;
  const d = Math.max(0.01, span * 0.003);

  const extrema = [];
  for (const x of findRoots(fp, xMin, xMax)) {
    const l = fp(x - d), r = fp(x + d);
    const y = f(x);
    if (!Number.isFinite(y)) continue;
    if (l > 1e-7 && r < -1e-7) extrema.push({ x, y, type: 'HP' });
    else if (l < -1e-7 && r > 1e-7) extrema.push({ x, y, type: 'TP' });
    else if (Math.abs(l) > 1e-7 && Math.abs(r) > 1e-7) extrema.push({ x, y, type: 'SP' });
  }

  const inflections = [];
  for (const x of findRoots(fpp, xMin, xMax)) {
    const l = fpp(x - d * 2), r = fpp(x + d * 2);
    if (Math.abs(l) > 1e-3 && Math.abs(r) > 1e-3 && l * r < 0) {
      const y = f(x);
      if (Number.isFinite(y)) inflections.push({ x, y, slope: fp(x) });
    }
  }

  return { extrema, inflections };
}
