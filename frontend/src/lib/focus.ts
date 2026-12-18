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

type ArrowKey = { key: string; altKey: boolean; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; currentTarget: HTMLElement; preventDefault: () => void };

/**
 * Arrow keys inside a radio group move to the next or previous choice, wrapping round. With choose, the arrow also
 * chooses it, the usual radio group. Without, it only moves the focus, for choices that are saved the moment they are
 * chosen (the pictures), so passing over one never saves it; Enter or Space chooses. A key held with Cmd, Alt, Ctrl or
 * Shift is left to the browser (Cmd or Alt with an arrow goes Back).
 */
export function arrowsMoveFocus(e: ArrowKey, choose = false) {
  if (e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return;
  const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
  if (!step) return;
  const radios = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]:not(:disabled)')];
  const at = radios.indexOf(document.activeElement as HTMLElement);
  if (at < 0) return;
  e.preventDefault();
  const to = radios[(at + step + radios.length) % radios.length];
  to?.focus();
  if (choose && to?.getAttribute("aria-checked") !== "true") to?.click();
}
