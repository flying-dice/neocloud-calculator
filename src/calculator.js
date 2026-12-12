// The keypad session (private to this page, design 001): a port of the prototype's CalcState.
// Pure state and mapping; the view module owns requests, the input queue and the page.

export class CalculationError extends Error {
  constructor(body) { super(body.error); this.code = body.code; this.data = body.data; }
}

/** The backend, relative to the page so @revision previews call their own API. */
export async function calculate(expression) {
  const response = await fetch(new URL('api/calculate', document.baseURI), {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ expression }),
  });
  const body = await response.json().catch(() => ({}));
  if (response.status === 422 && body.code) throw new CalculationError(body);
  if (!response.ok) throw new Error(body.error || response.statusText);
  return body;
}

const MAX_DIGITS = 12;
const OPS = { '+': '+', '−': '-', '×': '*', '÷': '/' };
const isLow = op => op === '+' || op === '−';

/** The same 12-significant-digit format the backend uses; only for computed entries. */
export function format(v) {
  if (v === 0) return '0';
  let s = v.toPrecision(12);
  if (s.includes('e')) { const [m, e] = s.split('e'); s = m.replace(/\.?0+$/, '') + 'e' + e.replace('+', ''); }
  else if (s.includes('.')) s = s.replace(/\.?0+$/, '');
  return s;
}

export const fresh = () => ({ terms: [], entry: '', computed: null, phase: 'entering', value: 0, display: '0', message: '', finished: '' });

const entryNumber = s => (s.entry === '' || s.entry === '-' ? null : (s.computed ?? Number(s.entry)));
export const isEntryClear = s => s.phase === 'entering' && s.entry !== '';
const textOf = terms => terms.map(t => (t.op ? t.op : t.text)).join(' ');
// what the backend reads: full-precision numbers, ASCII operators
const expressionOf = terms => terms.map(t => (t.op ? OPS[t.op] : `(${String(t.n)})`)).join(' ');

/** The result line. */
export function shown(s) {
  if (s.phase === 'error') return s.message;
  if (s.phase === 'result') return s.display;
  if (s.entry !== '') return s.entry;
  for (let i = s.terms.length - 1; i >= 0; i--) if (!s.terms[i].op) return s.terms[i].text;
  return '0';
}

/** The working above it: the finished expression without `=`, as the approved card draws it. */
export function caption(s) {
  if (s.phase === 'result' || s.phase === 'error') return s.finished;
  return textOf(s.terms);
}

/** The operator waiting for its right-hand number, drawn selected. */
export function pendingOp(s) {
  const last = s.terms[s.terms.length - 1];
  return s.phase === 'entering' && s.entry === '' && last && last.op ? last.op : null;
}

const moveResultIntoEntry = s => ({ ...fresh(), entry: s.display, computed: s.value });

/** Each key's action: takes the session and returns the next one (some ask the backend). */
export const actions = {
  digit(s, d) {
    if (s.phase !== 'entering') s = fresh();
    if (s.computed !== null) { s.entry = ''; s.computed = null; }
    if (s.entry.replace(/\D/g, '').length >= MAX_DIGITS) return s;
    s.entry = s.entry === '0' || s.entry === '' ? d : s.entry === '-0' ? '-' + d : s.entry + d;
    return s;
  },
  dot(s) {
    if (s.phase !== 'entering') s = fresh();
    if (s.computed !== null) { s.entry = ''; s.computed = null; }
    if (s.entry.includes('.')) return s;
    s.entry = s.entry === '' ? '0.' : s.entry === '-' ? '-0.' : s.entry + '.';
    return s;
  },
  op(s, o) {
    if (s.phase === 'error') return s;
    if (s.phase === 'result') return { ...fresh(), terms: [{ n: s.value, text: s.display }, { op: o }] };
    const n = entryNumber(s), last = s.terms[s.terms.length - 1];
    if (n !== null) { s.terms.push({ n, text: s.entry }, { op: o }); s.entry = ''; s.computed = null; }
    else if (last && last.op) last.op = o;
    else if (s.terms.length === 0 && s.entry === '' && o === '−') s.entry = '-';
    else if (s.terms.length === 0) { s.terms = [{ n: 0, text: '0' }, { op: o }]; s.entry = ''; }
    return s;
  },
  async equals(s) {
    if (s.phase !== 'entering') return s;
    const t = [...s.terms];
    const n = entryNumber(s);
    if (n !== null) t.push({ n, text: s.entry });
    if (t.length && t[t.length - 1].op) t.pop();
    if (!t.length) return s;
    const finished = textOf(t);
    try {
      const answer = await calculate(expressionOf(t));
      return { ...fresh(), phase: 'result', value: answer.result, display: answer.display, finished };
    } catch (e) {
      if (!(e instanceof CalculationError)) throw e;   // the press failed: keep the last value (story 006)
      return { ...fresh(), phase: 'error', message: e.message, finished };
    }
  },
  clear(s) {
    if (isEntryClear(s)) { s.entry = ''; s.computed = null; return s; }
    return fresh();
  },
  allClear: () => fresh(),
  backspace(s) {
    if (s.phase !== 'entering' || s.entry === '') return s;
    if (s.computed !== null) { s.entry = ''; s.computed = null; return s; }
    s.entry = s.entry.slice(0, -1);
    if (s.entry === '-') s.entry = '';
    return s;
  },
  toggleSign(s) {
    if (s.phase === 'result') s = moveResultIntoEntry(s);
    const n = entryNumber(s);
    if (s.phase !== 'entering' || n === null || n === 0) return s;
    if (s.computed !== null) { s.computed = -n; s.entry = format(-n); }
    else s.entry = s.entry.startsWith('-') ? s.entry.slice(1) : '-' + s.entry;
    return s;
  },
  async percent(s) {
    if (s.phase === 'result') s = moveResultIntoEntry(s);
    const n = entryNumber(s);
    if (s.phase !== 'entering' || n === null) return s;
    let p = n / 100;
    const last = s.terms[s.terms.length - 1];
    if (s.terms.length >= 2 && last.op && isLow(last.op)) {
      // after + or −, a percentage of the number on the left (design 001, option 7): the backend evaluates it
      try { p = (await calculate(expressionOf(s.terms.slice(0, -1)))).result * n / 100; }
      catch (e) { if (!(e instanceof CalculationError)) throw e; }
    }
    s.computed = p; s.entry = format(p);
    return s;
  },
};

export const KEYMAP = {
  '+': ['op', '+'], '-': ['op', '−'], '−': ['op', '−'], '*': ['op', '×'], x: ['op', '×'], X: ['op', '×'],
  '×': ['op', '×'], '/': ['op', '÷'], '÷': ['op', '÷'], '.': ['dot'], ',': ['dot'], '%': ['percent'], '=': ['equals'],
  Enter: ['equals'], Backspace: ['backspace'], Delete: ['backspace'], Escape: ['allClear'],
};

/** The 4 × 5 keypad in reading order: action, role, glyph, accessible name. */
export const KEYS = [
  ['clear', 'function', 'AC', 'All clear'], ['toggleSign', 'function', '±', 'Plus or minus'],
  ['percent', 'function', '%', 'Percent'], ['op', 'op', '÷', 'Divide'],
  ['digit', 'digit', '7'], ['digit', 'digit', '8'], ['digit', 'digit', '9'], ['op', 'op', '×', 'Multiply'],
  ['digit', 'digit', '4'], ['digit', 'digit', '5'], ['digit', 'digit', '6'], ['op', 'op', '−', 'Minus'],
  ['digit', 'digit', '1'], ['digit', 'digit', '2'], ['digit', 'digit', '3'], ['op', 'op', '+', 'Plus'],
  ['digit', 'digit', '0'], ['dot', 'digit', '.', 'Decimal point'], ['backspace', 'function', '', 'Backspace'], ['equals', 'op', '=', 'Equals'],
].map(([action, role, label, name]) => {
  const arg = action === 'op' || action === 'digit' ? label : null;
  const suffix = action === 'op' ? '-' + name.toLowerCase() : action === 'digit' ? '-' + label : '';
  return { action, role, label, name: name || label, arg, testid: 'calculator-key-' + action + suffix };
});
