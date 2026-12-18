/**
 * True when an element got focus from the keyboard, not from a tap or click. Phones focus a link on the press
 * itself, so a tap must not count as focus or a "first tap previews" link would open on the first tap.
 */
export function keyboardFocus(el: Element): boolean {
  try {
    return el.matches(":focus-visible");
  } catch {
    return true;
  }
}

/**
 * Arrow keys inside a radio group move the focus to the next or previous choice (wrapping round), as a screen reader
 * says they will. Moving never chooses: Enter or Space does, so passing over a choice never saves it.
 */
export function arrowsMoveFocus(e: { key: string; currentTarget: HTMLElement; preventDefault: () => void }) {
  const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
  if (!step) return;
  const radios = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]:not(:disabled)')];
  const at = radios.indexOf(document.activeElement as HTMLElement);
  if (at < 0) return;
  e.preventDefault();
  radios[(at + step + radios.length) % radios.length]?.focus();
}
