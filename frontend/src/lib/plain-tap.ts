/** A plain tap that opens the link on this page: not a new tab, a held key or another button. */
export const isPlainTap = (e: React.MouseEvent) => !e.defaultPrevented && e.button === 0 && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);
