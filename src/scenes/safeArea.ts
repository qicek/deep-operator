import type { Insets } from '../logic/layout';

let probe: HTMLDivElement | null = null;

/** Marginesy bezpieczne (wycięcie aparatu) w pikselach fizycznych. */
export function readSafeInsets(dpr: number): Insets {
  if (!probe) {
    probe = document.createElement('div');
    probe.style.cssText =
      'position:fixed;visibility:hidden;pointer-events:none;' +
      'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);';
    document.body.appendChild(probe);
  }
  const cs = getComputedStyle(probe);
  const px = (v: string) => (parseFloat(v) || 0) * dpr;
  return {
    top: px(cs.paddingTop),
    right: px(cs.paddingRight),
    bottom: px(cs.paddingBottom),
    left: px(cs.paddingLeft),
  };
}
