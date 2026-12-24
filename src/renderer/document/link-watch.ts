/**
 * Reports the link the reader points at, or has reached with the keyboard: its href as the document has
 * it, or null once it is left. A change is reported on the next frame, so moving from one link to the
 * next never shows a gap. `recheck` drops a link that new content took away.
 */
export function watchLinks(root: Node, report: (href: string | null) => void): { recheck: () => void; dispose: () => void } {
  let hovered: Element | null = null;
  let focused: Element | null = null;
  let reported: string | null = null;
  let frame: number | null = null;

  const linkOf = (event: Event) => (event.target instanceof Element ? event.target.closest('a[href]') : null);
  const settle = () => {
    frame = null;
    if (!hovered?.isConnected) hovered = null;
    if (!focused?.isConnected) focused = null;
    const href = (hovered ?? focused)?.getAttribute('href') ?? null;
    if (href === reported) return;
    reported = href;
    report(href);
  };
  const changed = () => {
    frame ??= requestAnimationFrame(settle);
  };
  const onOver = (event: Event) => {
    hovered = linkOf(event);
    changed();
  };
  const onOut = () => {
    hovered = null;
    changed();
  };
  const onFocus = (event: Event) => {
    // A click focuses a link too, but then the pointer says when it is left.
    const link = linkOf(event);
    focused = link?.matches(':focus-visible') ? link : null;
    changed();
  };
  const onBlur = () => {
    focused = null;
    changed();
  };
  root.addEventListener('pointerover', onOver);
  root.addEventListener('pointerout', onOut);
  root.addEventListener('focusin', onFocus);
  root.addEventListener('focusout', onBlur);
  return {
    recheck: changed,
    dispose: () => {
      root.removeEventListener('pointerover', onOver);
      root.removeEventListener('pointerout', onOut);
      root.removeEventListener('focusin', onFocus);
      root.removeEventListener('focusout', onBlur);
      if (frame !== null) cancelAnimationFrame(frame);
    },
  };
}
