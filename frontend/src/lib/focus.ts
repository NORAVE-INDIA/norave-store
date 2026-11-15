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
