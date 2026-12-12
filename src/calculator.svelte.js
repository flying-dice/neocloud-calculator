import { tick } from 'svelte';
import { actions, caption, fresh, KEYMAP } from './calculator.js';

/** What the page draws: the session, the fitted type sizes and the failure notice. */
export const view = $state({
  session: fresh(),
  captionText: '',
  glyph: 34,
  keyRadius: 26,
  resultSize: 84,
  networkError: false,
});

// ---- input: one queue, so rapid presses take effect in the order entered (NFR reliability) ----
let queue = Promise.resolve();
let networkErrorTimer;
function showNetworkError() {
  view.networkError = true;
  clearTimeout(networkErrorTimer);
  networkErrorTimer = setTimeout(() => { view.networkError = false; }, 3000);
}

export function press(name, arg) {
  queue = queue.then(async () => {
    const before = $state.snapshot(view.session);
    try {
      view.session = await actions[name](structuredClone(before), arg);
    } catch (e) {
      view.session = before;   // keep the last successful value; the next press continues from it
      console.warn('A key press could not be completed', e);
      showNetworkError();
    }
    await fit();
  }).catch(e => console.error('The keypad could not be redrawn', e));   // a bug: never stall the queue
  return queue;
}

function onKeydown(event) {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (/^[0-9]$/.test(event.key)) { event.preventDefault(); press('digit', event.key); return; }
  const action = KEYMAP[event.key];
  if (action) {
    event.preventDefault();
    // Enter evaluates the expression even when a keypad control has focus.
    if (event.key === 'Enter') event.stopPropagation();
    press(...action);
  }
}

const byTestId = id => document.querySelector(`[data-testid="${id}"]`);
/** A Kit label's drawn line, to see whether its text overflows. */
const line = label => label?.shadowRoot?.querySelector('[part="text"]');

// Sizes from the space (design 001, options 10 and 11, at the approved card's sizes): a key glyph 42 % of a key's
// smaller side (24–34 px; the card draws 34 on both devices), continuous key corners of 26 px (the card's, on 81 and
// 104 px keys) or 32 % of a smaller key, the result 64 % of the display's height (at most 84 px), shrunk to fit its
// width down to 25 % (decision 003).
export async function fit() {
  await tick();
  const key = byTestId('calculator-key-digit-7')?.getBoundingClientRect();
  const display = byTestId('calculator-display');
  const result = byTestId('calculator-result');
  const working = byTestId('calculator-caption');
  if (!key || !display || !result || !working) return;
  const side = Math.min(key.width, key.height);
  view.glyph = Math.round(Math.min(34, Math.max(24, side * 0.42)));
  view.keyRadius = Math.round(Math.min(26, side * 0.32));
  let full = Math.round(Math.min(84, display.clientHeight * 0.64));
  view.resultSize = full;
  await tick();
  await result.updateComplete;
  // in a short window, shrink the result to the height the working leaves, so the output never reaches the title
  const room = display.clientHeight - working.getBoundingClientRect().height - parseFloat(getComputedStyle(display).rowGap || '0');
  const tall = result.getBoundingClientRect().height;
  if (tall > room && room > 0) {
    full = Math.max(1, Math.floor(full * room / tall));
    view.resultSize = full;
    await tick();
    await result.updateComplete;
  }
  const text = line(result);
  const ratio = text ? text.clientWidth / text.scrollWidth : 1;
  if (ratio < 1) {
    view.resultSize = Math.max(Math.round(full * 0.25), Math.floor(full * ratio * 0.98));
    await tick();
    await result.updateComplete;
  }
  // keep the end of a long caption visible: cut the oldest terms behind an ellipsis
  const whole = caption(view.session);
  const parts = whole.split(' ');
  view.captionText = whole;
  await tick();
  const drawn = line(working);
  while (drawn && drawn.scrollWidth > drawn.clientWidth && parts.length > 1) {
    parts.shift();
    view.captionText = '… ' + parts.join(' ');
    await tick();
  }
}

export function start() {
  document.addEventListener('keydown', onKeydown, { capture: true });
  const observer = new ResizeObserver(() => fit());
  observer.observe(document.body);
  window.calculatorPress = press;   // for the verification script
  fit();
  return () => {
    document.removeEventListener('keydown', onKeydown, { capture: true });
    observer.disconnect();
  };
}
