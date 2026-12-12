<script>
  import { onMount } from 'svelte';
  import { UIButtonConfiguration } from '../node_modules/uikit-lit/dist/components/atoms/button.js';
  import { KEYS, isEntryClear, pendingOp, shown } from './calculator.js';
  import { press, start, view } from './calculator.svelte.js';

  onMount(start);

  // The approved card's keys (design 003): slate digits, lighter corrections and amber operators, digits and corrections
  // in a 1 pt edge; a pending operator turns white with an amber ring. Corners are continuous (view.keyRadius).
  const LOOK = {
    digit: { fill: '#303b4d', glyph: '#ffffff', edge: '#898f9a', width: 1 },
    function: { fill: '#455266', glyph: '#ffffff', edge: '#898f9a', width: 1 },
    op: { fill: '#ffb548', glyph: '#1c2430', edge: null, width: 0 },
    pending: { fill: '#ffffff', glyph: '#8c5100', edge: '#ffb548', width: 3 },
  };

  function configuration(look) {
    const key = UIButtonConfiguration.filled();
    key.cornerStyle = 'fixed';
    key.baseBackgroundColor = look.fill;
    key.baseForegroundColor = look.glyph;
    key.contentInsets = { top: 0, leading: 0, bottom: 0, trailing: 0 };
    key.background = { cornerRadius: view.keyRadius, strokeColor: look.edge, strokeWidth: look.width };
    return key;
  }

  const session = $derived(view.session);
  const pending = $derived(pendingOp(session));
  const entryClear = $derived(isEntryClear(session));
  const failed = $derived(session.phase === 'error');
  const lookOf = key => LOOK[key.action === 'op' && key.arg === pending ? 'pending' : key.role];
  const labelOf = key => (key.action === 'clear' ? (entryClear ? 'C' : 'AC') : key.label);
  const nameOf = key => (key.action === 'clear' ? (entryClear ? 'Clear entry' : 'All clear') : key.name);
  // A key acts on the Kit's primary action, and on the non-pointer click assistive technologies send.
  const activates = key => element => {
    const act = () => press(key.action, key.arg);
    const assisted = event => { if (event.detail === 0) act(); };
    element.addEventListener('primaryActionTriggered', act);
    element.addEventListener('click', assisted);
    return () => { element.removeEventListener('primaryActionTriggered', act); element.removeEventListener('click', assisted); };
  };
  // The card's glyphs: a word (AC) smaller than a single glyph, the operators heavier than the digits.
  const glyphFont = key => `system:${Math.round(key.action === 'clear' ? view.glyph * 0.62 : view.glyph)}:${key.role === 'op' ? 'semibold' : 'regular'}`;
</script>

<ui-window draws-system-chrome="false" user-interface-style="dark" tint-color="#ffb548" background-color="#1c2430">
  <main class="calc" data-testid="calculator">
    <div class="stage">
      <h1 class="calc-title"><ui-label font="system:22:semibold" text-color="white">Calculator</ui-label></h1>
      <div class="display" data-testid="calculator-display">
        <ui-label class="caption" role="status" aria-label={'Calculation ' + view.captionText} data-testid="calculator-caption"
          font="system:20" text-color="var(--fleet-label-secondary)" text-alignment="right" line-break-mode="byClipping"
          >{view.captionText}</ui-label>
        <ui-label class="result" role="status" aria-live="polite" aria-label="Result" data-testid="calculator-result"
          font={`system:${view.resultSize}:${failed ? 'regular' : 'light'}`} text-color={failed ? 'var(--fleet-red)' : 'white'}
          text-alignment="right" line-break-mode="byClipping">{shown(session)}</ui-label>
      </div>
      <div class="keys" role="group" aria-label="Keypad" data-testid="calculator-keypad">
        {#each KEYS as key (key.testid)}
          <ui-button data-testid={key.testid} data-action={key.action} aria-label={nameOf(key)}
            aria-pressed={key.action === 'op' ? String(key.arg === pending) : undefined}
            configuration={configuration(lookOf(key))}
            image={key.action === 'backspace' ? 'clear' : undefined}
            symbol-point-size={key.action === 'backspace' ? Math.round(view.glyph * 0.77) : undefined}
            {@attach activates(key)}>
            {#if key.label}<ui-label font={glyphFont(key)} text-color={lookOf(key).glyph}>{labelOf(key)}</ui-label>{/if}
          </ui-button>
        {/each}
      </div>
    </div>
    {#if view.networkError}
      <p class="ui-toast ui-toast--top" role="alert" data-testid="calculator-network-error">Couldn’t calculate. Check the connection and try again.</p>
    {/if}
  </main>
</ui-window>
