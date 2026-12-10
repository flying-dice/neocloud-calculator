import "./uikit.js";

// ---- the backend, relative to the page so @revision previews call their own API ----
class CalculationError extends Error {
  constructor(body) { super(body.error); this.code = body.code; this.data = body.data; }
}
async function calculate(expression) {
  const response = await fetch(new URL("api/calculate", document.baseURI), {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ expression }),
  });
  const body = await response.json().catch(() => ({}));
  if (response.status === 422 && body.code) throw new CalculationError(body);
  if (!response.ok) throw new Error(body.error || response.statusText);
  return body;
}

// ---- the keypad session (private to this page, design 001): a port of the prototype's CalcState ----
const MAX_DIGITS = 12;
const OPS = { "+": "+", "−": "-", "×": "*", "÷": "/" };
const isLow = (op) => op === "+" || op === "−";
function format(v) {   // the same 12-significant-digit format the backend uses; only for computed entries
  if (v === 0) return "0";
  let s = v.toPrecision(12);
  if (s.includes("e")) { const [m, e] = s.split("e"); s = m.replace(/\.?0+$/, "") + "e" + e.replace("+", ""); }
  else if (s.includes(".")) s = s.replace(/\.?0+$/, "");
  return s;
}
const fresh = () => ({ terms: [], entry: "", computed: null, phase: "entering", value: 0, display: "0", message: "", finished: "" });
let s = fresh();

const entryNumber = () => (s.entry === "" || s.entry === "-" ? null : (s.computed ?? Number(s.entry)));
const isEntryClear = () => s.phase === "entering" && s.entry !== "";
const textOf = (terms) => terms.map((t) => (t.op ? t.op : t.text)).join(" ");
// what the backend reads: full-precision numbers, ASCII operators
const expressionOf = (terms) => terms.map((t) => (t.op ? OPS[t.op] : `(${String(t.n)})`)).join(" ");
function shown() {
  if (s.phase === "error") return s.message;
  if (s.phase === "result") return s.display;
  if (s.entry !== "") return s.entry;
  for (let i = s.terms.length - 1; i >= 0; i--) if (!s.terms[i].op) return s.terms[i].text;
  return "0";
}
function caption() {
  if (s.phase === "result") return s.finished + " =";
  if (s.phase === "error") return s.finished;
  return textOf(s.terms);
}
function pendingOp() {
  const last = s.terms[s.terms.length - 1];
  return s.phase === "entering" && s.entry === "" && last && last.op ? last.op : null;
}
function moveResultIntoEntry() { s = { ...fresh(), entry: s.display, computed: s.value }; }

const actions = {
  digit(d) {
    if (s.phase !== "entering") s = fresh();
    if (s.computed !== null) { s.entry = ""; s.computed = null; }
    if (s.entry.replace(/\D/g, "").length >= MAX_DIGITS) return;
    s.entry = s.entry === "0" || s.entry === "" ? d : s.entry === "-0" ? "-" + d : s.entry + d;
  },
  dot() {
    if (s.phase !== "entering") s = fresh();
    if (s.computed !== null) { s.entry = ""; s.computed = null; }
    if (s.entry.includes(".")) return;
    s.entry = s.entry === "" ? "0." : s.entry === "-" ? "-0." : s.entry + ".";
  },
  op(o) {
    if (s.phase === "error") return;
    if (s.phase === "result") { s = { ...fresh(), terms: [{ n: s.value, text: s.display }, { op: o }] }; return; }
    const n = entryNumber(), last = s.terms[s.terms.length - 1];
    if (n !== null) { s.terms.push({ n, text: s.entry }, { op: o }); s.entry = ""; s.computed = null; }
    else if (last && last.op) last.op = o;
    else if (s.terms.length === 0 && s.entry === "" && o === "−") s.entry = "-";
    else if (s.terms.length === 0) { s.terms = [{ n: 0, text: "0" }, { op: o }]; s.entry = ""; }
  },
  async equals() {
    if (s.phase !== "entering") return;
    const t = [...s.terms];
    const n = entryNumber();
    if (n !== null) t.push({ n, text: s.entry });
    if (t.length && t[t.length - 1].op) t.pop();
    if (!t.length) return;
    const finished = textOf(t);
    try {
      const answer = await calculate(expressionOf(t));
      s = { ...fresh(), phase: "result", value: answer.result, display: answer.display, finished };
    } catch (e) {
      if (!(e instanceof CalculationError)) throw e;   // the press failed: keep the last value (story 006)
      s = { ...fresh(), phase: "error", message: e.message, finished };
    }
  },
  clear() { if (isEntryClear()) { s.entry = ""; s.computed = null; } else s = fresh(); },
  allClear() { s = fresh(); },
  backspace() {
    if (s.phase !== "entering" || s.entry === "") return;
    if (s.computed !== null) { s.entry = ""; s.computed = null; return; }
    s.entry = s.entry.slice(0, -1);
    if (s.entry === "-") s.entry = "";
  },
  toggleSign() {
    if (s.phase === "result") moveResultIntoEntry();
    const n = entryNumber();
    if (s.phase !== "entering" || n === null || n === 0) return;
    if (s.computed !== null) { s.computed = -n; s.entry = format(-n); }
    else s.entry = s.entry.startsWith("-") ? s.entry.slice(1) : "-" + s.entry;
  },
  async percent() {
    if (s.phase === "result") moveResultIntoEntry();
    const n = entryNumber();
    if (s.phase !== "entering" || n === null) return;
    let p = n / 100;
    const last = s.terms[s.terms.length - 1];
    if (s.terms.length >= 2 && last.op && isLow(last.op)) {
      // after + or −, a percentage of the number on the left (design 001, option 7): the backend evaluates it
      try { p = (await calculate(expressionOf(s.terms.slice(0, -1)))).result * n / 100; }
      catch (e) { if (!(e instanceof CalculationError)) throw e; }
    }
    s.computed = p; s.entry = format(p);
  },
};

// ---- input: one queue, so rapid presses take effect in the order entered (NFR reliability) ----
let queue = Promise.resolve();
const networkError = document.querySelector(".network-error");
let networkErrorTimer;
function showNetworkError() {
  networkError.hidden = false;
  clearTimeout(networkErrorTimer);
  networkErrorTimer = setTimeout(() => { networkError.hidden = true; }, 3000);
}
function press(name, arg) {
  queue = queue.then(async () => {
    const before = s;
    s = structuredClone(s);
    try { await actions[name](arg); }
    catch (e) {
      s = before;   // keep the last successful value; the next press continues from it
      console.warn("A key press could not be completed", e);
      showNetworkError();
    }
    render();
  }).catch((e) => console.error("The keypad could not be redrawn", e));   // a bug: never stall the queue
  return queue;
}

const KEYMAP = { "+": ["op", "+"], "-": ["op", "−"], "−": ["op", "−"], "*": ["op", "×"], x: ["op", "×"], X: ["op", "×"],
  "×": ["op", "×"], "/": ["op", "÷"], "÷": ["op", "÷"], ".": ["dot"], ",": ["dot"], "%": ["percent"], "=": ["equals"],
  Enter: ["equals"], Backspace: ["backspace"], Delete: ["backspace"], Escape: ["allClear"] };
document.addEventListener("keydown", (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (/^[0-9]$/.test(event.key)) { event.preventDefault(); press("digit", event.key); return; }
  const action = KEYMAP[event.key];
  if (action) {
    event.preventDefault();
    // Enter evaluates the expression even when a keypad control has focus.
    if (event.key === "Enter") event.stopPropagation();
    press(...action);
  }
}, { capture: true });

// ---- view ----
const KEYS = [
  ["clear", "function", "AC", "All clear"], ["toggleSign", "function", "±", "Plus or minus"],
  ["percent", "function", "%", "Percent"], ["op", "op", "÷", "Divide"],
  ["digit", "digit", "7"], ["digit", "digit", "8"], ["digit", "digit", "9"], ["op", "op", "×", "Multiply"],
  ["digit", "digit", "4"], ["digit", "digit", "5"], ["digit", "digit", "6"], ["op", "op", "−", "Minus"],
  ["digit", "digit", "1"], ["digit", "digit", "2"], ["digit", "digit", "3"], ["op", "op", "+", "Plus"],
  ["digit", "digit", "0"], ["dot", "digit", ".", "Decimal point"], ["backspace", "function", "", "Backspace"], ["equals", "op", "=", "Equals"],
];

const root = document.querySelector(".calc");
const keypad = root.querySelector(".keys");
const keys = KEYS.map(([action, role, label, name]) => {
  const key = document.createElement("ui-button");
  key.className = "key " + role;
  key.dataset.action = action;
  const arg = action === "op" || action === "digit" ? label : null;
  if (arg !== null) key.dataset.arg = arg;
  const suffix = action === "op" ? "-" + name.toLowerCase() : action === "digit" ? "-" + label : "";
  key.dataset.testid = "calculator-key-" + action + suffix;
  key.setAttribute("aria-label", name || label);
  key.setAttribute("configuration", "filled");
  key.setAttribute("corner-style", "fixed");
  key.setAttribute("content-insets", "0 0 0 0");
  key.setAttribute("base-background-color", "var(--key-fill)");
  key.setAttribute("base-foreground-color", "var(--key-glyph)");
  key.textContent = label;
  if (action === "backspace") key.setAttribute("image", "clear");
  key.addEventListener("primaryActionTriggered", () => press(action, arg));
  // Assistive technologies can activate a control with a non-pointer click.
  key.addEventListener("click", (event) => {
    if (event.detail === 0) press(action, arg);
  });
  return key;
});
keypad.append(...keys);
const backspaceKey = keypad.querySelector('[data-action="backspace"]');

function render() {
  const pending = pendingOp();
  root.querySelector(".caption-text").textContent = caption();
  root.querySelector(".caption").setAttribute("aria-label", "Calculation " + caption());
  const result = root.querySelector(".result");
  result.textContent = shown();
  result.classList.toggle("error", s.phase === "error");
  const clear = root.querySelector('[data-action="clear"]');
  clear.textContent = isEntryClear() ? "C" : "AC";
  clear.setAttribute("aria-label", isEntryClear() ? "Clear entry" : "All clear");
  root.querySelectorAll(".key.op[data-arg]").forEach((k) => {
    k.classList.toggle("pending", k.dataset.arg === pending);
    k.setAttribute("aria-pressed", String(k.dataset.arg === pending));
  });
  fit();
}

// Sizes from the space (design 001, options 10 and 11): glyph 40 % of a key's smaller side (24–44 px),
// result half the display's height (at most 120 px), shrunk to fit its width down to 25 % (decision 003).
function fit() {
  const key = root.querySelector(".key").getBoundingClientRect();
  const glyphSize = Math.min(44, Math.max(24, Math.min(key.width, key.height) * 0.4));
  root.style.setProperty("--glyph", glyphSize + "px");
  backspaceKey.setAttribute("symbol-point-size", String(glyphSize * 0.7));
  const display = root.querySelector(".display"), result = root.querySelector(".result"), line = root.querySelector(".caption");
  const full = Math.min(84, display.clientHeight * 0.64);
  result.style.fontSize = full + "px";
  const ratio = result.clientWidth / result.scrollWidth;
  if (ratio < 1) result.style.fontSize = Math.max(full * 0.25, Math.floor(full * ratio * 0.98)) + "px";
  // keep the end of a long caption visible: cut the oldest terms behind an ellipsis
  const text = root.querySelector(".caption-text"), whole = caption();
  text.textContent = whole;
  const parts = whole.split(" ");
  while (line.scrollWidth > line.clientWidth && parts.length > 1) { parts.shift(); text.textContent = "… " + parts.join(" "); }
}

render();
new ResizeObserver(fit).observe(root);
window.calculatorPress = press;   // for the verification script
