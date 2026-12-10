// Sicherer Ausdrucksparser (rekursiver Abstieg, kein eval)

const FUNCTIONS = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan,
  exp: Math.exp, ln: Math.log, log: Math.log10,
  sqrt: Math.sqrt, abs: Math.abs,
};
const CONSTANTS = { pi: Math.PI, e: Math.E };
const NAMES = [...Object.keys(FUNCTIONS), ...Object.keys(CONSTANTS), 'x']
  .sort((a, b) => b.length - a.length);

const SUPERSCRIPTS = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' };

function normalize(raw) {
  return String(raw)
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (m) => '^' + [...m].map((c) => SUPERSCRIPTS[c]).join(''))
    .replace(/,/g, '.')
    .replace(/[·×]/g, '*')
    .replace(/[−–]/g, '-')
    .replace(/π/g, 'pi')
    .trim();
}

function splitIdentifier(id) {
  const parts = [];
  let rest = id.toLowerCase();
  while (rest.length) {
    const name = NAMES.find((n) => rest.startsWith(n));
    if (!name) throw new Error(`Unbekannt: „${id}“`);
    parts.push(name);
    rest = rest.slice(name.length);
  }
  return parts;
}

export function tokenizeRaw(raw) {
  const expr = normalize(raw);
  if (!expr) throw new Error('Bitte eine Funktion eingeben.');
  const tokens = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (/[0-9.]/.test(ch)) {
      let s = '';
      while (i < expr.length && /[0-9.]/.test(expr[i])) s += expr[i++];
      if ((s.match(/\./g) || []).length > 1 || s === '.') throw new Error(`Ungültige Zahl „${s}“`);
      tokens.push({ type: 'NUM', value: parseFloat(s), text: s });
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      let id = '';
      while (i < expr.length && /[a-zA-Z]/.test(expr[i])) id += expr[i++];
      for (const name of splitIdentifier(id)) {
        if (name === 'x') tokens.push({ type: 'VAR', text: 'x' });
        else if (name in FUNCTIONS) tokens.push({ type: 'FUNC', value: name, text: name });
        else tokens.push({ type: 'NUM', value: CONSTANTS[name], text: name, constant: true });
      }
      continue;
    }
    if ('+-*/^()'.includes(ch)) { tokens.push({ type: 'OP', value: ch, text: ch }); i++; continue; }
    throw new Error(`Ungültiges Zeichen „${ch}“`);
  }
  return tokens;
}

function withImplicitMultiplication(tokens) {
  const out = [];
  tokens.forEach((cur, j) => {
    out.push(cur);
    const next = tokens[j + 1];
    if (!next) return;
    const endsFactor = cur.type === 'NUM' || cur.type === 'VAR' || (cur.type === 'OP' && cur.value === ')');
    const startsFactor = next.type === 'VAR' || next.type === 'FUNC' || next.type === 'NUM' || (next.type === 'OP' && next.value === '(');
    if (endsFactor && startsFactor) out.push({ type: 'OP', value: '*' });
  });
  return out;
}

export function compile(raw) {
  const tokens = withImplicitMultiplication(tokenizeRaw(raw));
  let pos = 0;
  const peek = () => tokens[pos];
  const isOp = (v) => peek() && peek().type === 'OP' && peek().value === v;

  function expression() {
    let node = term();
    while (isOp('+') || isOp('-')) {
      const op = tokens[pos++].value;
      const l = node, r = term();
      node = op === '+' ? (x) => l(x) + r(x) : (x) => l(x) - r(x);
    }
    return node;
  }
  function term() {
    let node = unary();
    while (isOp('*') || isOp('/')) {
      const op = tokens[pos++].value;
      const l = node, r = unary();
      node = op === '*' ? (x) => l(x) * r(x) : (x) => l(x) / r(x);
    }
    return node;
  }
  function unary() {
    if (isOp('-')) { pos++; const o = unary(); return (x) => -o(x); }
    if (isOp('+')) { pos++; return unary(); }
    return power();
  }
  function power() {
    const base = primary();
    if (isOp('^')) { pos++; const ex = unary(); return (x) => Math.pow(base(x), ex(x)); }
    return base;
  }
  function primary() {
    const t = peek();
    if (!t) throw new Error('Die Funktion ist unvollständig.');
    if (t.type === 'NUM') { pos++; const v = t.value; return () => v; }
    if (t.type === 'VAR') { pos++; return (x) => x; }
    if (t.type === 'FUNC') {
      pos++;
      const fn = FUNCTIONS[t.value];
      if (!isOp('(')) throw new Error(`Nach „${t.value}“ fehlt „(“`);
      pos++;
      const arg = expression();
      if (!isOp(')')) throw new Error(`„)“ fehlt bei ${t.value}(…)`);
      pos++;
      return (x) => fn(arg(x));
    }
    if (isOp('(')) {
      pos++;
      const inner = expression();
      if (!isOp(')')) throw new Error('Schließende Klammer fehlt.');
      pos++;
      return inner;
    }
    throw new Error(`Unerwartet: „${t.value ?? t.text}“`);
  }

  const fn = expression();
  if (pos < tokens.length) throw new Error(`Unerwartet: „${tokens[pos].value ?? tokens[pos].text}“`);
  return fn;
}

// ---------- Schöne Darstellung als HTML ----------
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const num = (t) => (t.constant ? (t.text === 'pi' ? 'π' : '<i>e</i>') : esc(t.text.replace('.', ',')));

function prettyTokens(t) {
  let out = '';
  for (let i = 0; i < t.length; i++) {
    const tok = t[i], prev = t[i - 1];
    if (tok.type === 'NUM') {
      const slash = t[i + 1], den = t[i + 2];
      if (!tok.constant && slash?.value === '/' && den?.type === 'NUM' && !den.constant && t[i + 3]?.value !== '^') {
        out += `<span class="frac"><span>${num(tok)}</span><span>${num(den)}</span></span>`;
        i += 2;
      } else out += num(tok);
    } else if (tok.type === 'VAR') out += '<i>x</i>';
    else if (tok.type === 'FUNC') out += `<span class="fn">${tok.value}</span>`;
    else if (tok.value === '^') {
      const n = t[i + 1];
      if (n?.value === '(') {
        let depth = 0, j = i + 1;
        for (; j < t.length; j++) {
          if (t[j].value === '(') depth++;
          if (t[j].value === ')' && --depth === 0) break;
        }
        out += `<sup>${prettyTokens(t.slice(i + 2, j))}</sup>`;
        i = j;
      } else if (n?.value === '-' && t[i + 2]) {
        out += `<sup>−${prettyTokens([t[i + 2]])}</sup>`;
        i += 2;
      } else if (n) {
        out += `<sup>${prettyTokens([n])}</sup>`;
        i += 1;
      }
    } else if (tok.value === '+' || tok.value === '-') {
      const binary = prev && (prev.type === 'NUM' || prev.type === 'VAR' || prev.value === ')');
      const sym = tok.value === '+' ? '+' : '−';
      out += binary ? ` ${sym} ` : sym;
    } else if (tok.value === '*') out += '·';
    else if (tok.value === '/') out += ' : ';
    else out += tok.value;
  }
  return out;
}

export function prettyHTML(raw) {
  try { return prettyTokens(tokenizeRaw(raw)); } catch { return esc(String(raw)); }
}
